'use strict'
import * as vscode from 'vscode'
import * as path from 'path'
import HTMLDocumentContentProvider, { pageFolder } from './HTMLDocumentContentProvider'
import * as Constants from './Constants'
import * as PreviewTheme from './PreviewTheme'
import { log } from './log'
import type { PreviewMode } from './PreviewPanelRegistry'

// Scripts are enabled for the preview's own runtime only; the CSP blocks the
// page's. Files load from the page's folder, the workspace and the extension.
export function previewWebviewOptions(document: vscode.TextDocument): vscode.WebviewOptions {
    const ext = vscode.extensions.getExtension(Constants.ExtensionConstants.EXTENSION_ID);
    const roots = [pageFolder(document), ...(vscode.workspace.workspaceFolders ?? []).map(f => f.uri), ext?.extensionUri];
    return { enableScripts: true, localResourceRoots: roots.filter(r => r !== undefined) };
}

export default class PreviewManager {

    private _panel: vscode.WebviewPanel;
    private _htmlProvider: HTMLDocumentContentProvider;
    private _disposables: vscode.Disposable[] = [];
    private _debounceTimer: ReturnType<typeof setTimeout> | undefined;
    // Cached instead of read on every keystroke (scheduleUpdate is the hottest
    // path in the extension); refreshed only when this specific setting changes.
    private _debounceDelay: number;
    // True once the webview's runtime (src/webview/preview.ts) is listening.
    // Until then edits aren't sent; its "ready" message triggers a catch-up.
    private _ready = false;
    // An element to scroll to once the page loads, from a link like page.html#id.
    private _fragment: string | undefined;
    private _watcher: vscode.FileSystemWatcher | undefined;
    private _loads = 0;

    constructor(panel: vscode.WebviewPanel, document: vscode.TextDocument, private _mode: PreviewMode) {
        this._panel = panel;
        this._htmlProvider = new HTMLDocumentContentProvider(document, panel.webview);
        this._debounceDelay = this.readDebounceDelay();

        this.render();

        this._disposables.push(
            panel.webview.onDidReceiveMessage((message) => {
                if (message?.type === 'ready') {
                    this._ready = true;
                    this.updatePreview();
                    if (this._fragment !== undefined) { this.scrollTo(this._fragment); }
                } else if (message?.type === 'morphFailed') {
                    log.warn(`Couldn't update ${this.name} in place, so reloaded it: ${message.error}`);
                    this.render();
                } else if (message?.type === 'reload') {
                    this.render();
                } else if (message?.type === 'open') {
                    this.openLink(message.url);
                }
            })
        );

        this._disposables.push(
            vscode.workspace.onDidChangeTextDocument((e) => {
                if (e.document === this.document) {
                    this.scheduleUpdate();
                } else if (e.document.languageId === 'css') {
                    this.fileChanged(e.document.uri, e.document.getText());
                }
            })
        );
        this.watch();

        // Like Markdown's side preview, it follows the HTML file being edited.
        if (_mode === 'side') {
            this._disposables.push(vscode.window.onDidChangeActiveTextEditor(editor => {
                if (editor?.document.languageId === 'html' && editor.viewColumn !== panel.viewColumn) { this.show(editor.document); }
            }));
        }

        this._disposables.push(
            vscode.workspace.onDidChangeConfiguration((e) => {
                if (e.affectsConfiguration(`${Constants.Configuration.SECTION}.${Constants.Configuration.DEBOUNCE_DELAY}`)) {
                    this._debounceDelay = this.readDebounceDelay();
                }
                // Theme/custom-CSS changes are a deliberate, discrete action (not
                // typing), so re-render immediately rather than debouncing -
                // otherwise an already-open preview would keep showing the old
                // theme until the next document edit.
                if (PreviewTheme.isThemeChange(e) ||
                    e.affectsConfiguration(`${Constants.Configuration.SECTION}.${Constants.Configuration.CUSTOM_CSS_ENABLED}`) ||
                    e.affectsConfiguration(`${Constants.Configuration.SECTION}.${Constants.Configuration.CUSTOM_CSS_PATH}`)) {
                    this.updatePreview();
                }
            })
        );

        panel.onDidDispose(() => this.dispose());
    }

    get document(): vscode.TextDocument { return this._htmlProvider.document; }
    private get name(): string { return vscode.workspace.asRelativePath(this.document.uri); }

    // A link to another local page shows that page here, live, and in the
    // editor beside it if the current page is open there. A custom editor is
    // tied to its file, so it opens the page in a new one instead. Any other
    // file opens the way VS Code opens it.
    private async openLink(url: string) {
        const uri = this._htmlProvider.resolveLink(url);
        if (!uri) { return; }
        const fragment = decodeURIComponent(new URL(url).hash.slice(1));
        if (uri.toString() === this.document.uri.toString()) {
            this.scrollTo(fragment);
            return;
        }
        let page: vscode.TextDocument;
        try {
            page = await vscode.workspace.openTextDocument(uri);
        } catch {
            log.warn(`Link to a missing file: ${uri}`);
            vscode.window.showWarningMessage(`Live HTML Preview: can't find ${vscode.workspace.asRelativePath(uri)}.`);
            return;
        }
        if (page.languageId !== 'html') {
            vscode.commands.executeCommand('vscode.open', uri);
        } else if (this._mode === 'custom') {
            vscode.commands.executeCommand('vscode.openWith', uri, 'liveHtmlPreview.editor');
        } else {
            const editor = vscode.window.visibleTextEditors.find(e => e.document === this.document);
            if (editor) { vscode.window.showTextDocument(page, { viewColumn: editor.viewColumn, preserveFocus: true }); }
            this.show(page, fragment);
        }
    }

    show(document: vscode.TextDocument, fragment = '') {
        if (document === this.document && !fragment) { return; }
        this._htmlProvider = new HTMLDocumentContentProvider(document, this._panel.webview);
        this._panel.webview.options = previewWebviewOptions(document);
        this._panel.title = `Preview: ${path.basename(document.fileName)}`;
        this._fragment = fragment;
        this.watch();
        this.render();
    }

    // Files the page uses: stylesheets update as they're edited, and any file
    // when it changes on disk. The runtime knows which files the page loaded,
    // so it decides what each change means.
    private watch() {
        this._watcher?.dispose();
        const site = this._htmlProvider.siteFolder;
        if (!site) { return; }
        this._watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(site, '**/*'));
        this._watcher.onDidChange(uri => this.fileChanged(uri));
        this._watcher.onDidCreate(uri => this.fileChanged(uri));
    }

    private async fileChanged(uri: vscode.Uri, css?: string) {
        if (!this._ready || uri.toString() === this.document.uri.toString()) { return; }
        if (css === undefined && uri.path.endsWith('.css')) {
            try { css = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri)); } catch { return; }
        }
        this._panel.webview.postMessage({ type: 'file', url: this._panel.webview.asWebviewUri(uri).toString(), css });
    }

    // Opens the page's file: beside a side preview, in place of any other.
    showSource() {
        const beside = vscode.window.visibleTextEditors.find(e => e.document === this.document)?.viewColumn ?? vscode.ViewColumn.One;
        vscode.window.showTextDocument(this.document, this._mode === 'side' ? beside : this._panel.viewColumn);
    }

    private scrollTo(fragment: string) {
        this._fragment = undefined;
        this._panel.webview.postMessage({ type: 'scroll', id: fragment });
    }

    private readDebounceDelay(): number {
        return vscode.workspace
            .getConfiguration(Constants.Configuration.SECTION)
            .get<number>(Constants.Configuration.DEBOUNCE_DELAY, Constants.Configuration.DEBOUNCE_DELAY_DEFAULT);
    }

    private scheduleUpdate() {
        if (this._debounceTimer) { clearTimeout(this._debounceTimer); }
        this._debounceTimer = setTimeout(() => this.updatePreview(), this._debounceDelay);
    }

    // Full page load: the first render, another page, a file the page loaded
    // changing on disk, or recovery from a failed update. VS Code ignores HTML
    // identical to what it shows, so each load is numbered.
    private render() {
        this._ready = false;
        log.info(`Loading ${this.name} (${this._mode} preview)`);
        this._panel.webview.html = `${this._htmlProvider.generateHTML()}<!-- ${++this._loads} -->`;
    }

    // Sends the new version of the page for the webview to morph in place.
    private updatePreview() {
        if (!this._ready) { return; }
        this._panel.webview.postMessage({ type: 'update', html: this._htmlProvider.generateHTML() });
    }

    dispose() {
        if (this._debounceTimer) { clearTimeout(this._debounceTimer); }
        this._watcher?.dispose();
        this._disposables.forEach(d => d.dispose());
        this._disposables = [];
    }
}
