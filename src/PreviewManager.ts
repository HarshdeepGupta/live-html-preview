'use strict'
import * as vscode from 'vscode'
import HTMLDocumentContentProvider from './HTMLDocumentContentProvider'
import * as Constants from './Constants'
import * as PreviewTheme from './PreviewTheme'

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

    constructor(panel: vscode.WebviewPanel, document: vscode.TextDocument) {
        this._panel = panel;
        this._htmlProvider = new HTMLDocumentContentProvider(document, panel.webview);
        this._debounceDelay = this.readDebounceDelay();

        this.render();

        this._disposables.push(
            panel.webview.onDidReceiveMessage((message) => {
                if (message?.type === 'ready') {
                    this._ready = true;
                    this.updatePreview();
                } else if (message?.type === 'morphFailed') {
                    this.render();
                }
            })
        );

        this._disposables.push(
            vscode.workspace.onDidChangeTextDocument((e) => {
                if (e.document === document) {
                    this.scheduleUpdate();
                }
            })
        );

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

    private readDebounceDelay(): number {
        return vscode.workspace
            .getConfiguration(Constants.Configuration.SECTION)
            .get<number>(Constants.Configuration.DEBOUNCE_DELAY, Constants.Configuration.DEBOUNCE_DELAY_DEFAULT);
    }

    private scheduleUpdate() {
        if (this._debounceTimer) { clearTimeout(this._debounceTimer); }
        this._debounceTimer = setTimeout(() => this.updatePreview(), this._debounceDelay);
    }

    // Full page load. Only used for the first render (and to recover if the
    // webview ever fails to apply an update) - it resets scroll and reloads
    // every image, which is exactly what in-place updates avoid.
    private render() {
        this._ready = false;
        this._panel.webview.html = this._htmlProvider.generateHTML();
    }

    // Sends the new version of the page for the webview to morph in place.
    private updatePreview() {
        if (!this._ready) { return; }
        this._panel.webview.postMessage({ type: 'update', html: this._htmlProvider.generateHTML() });
    }

    dispose() {
        if (this._debounceTimer) { clearTimeout(this._debounceTimer); }
        this._disposables.forEach(d => d.dispose());
        this._disposables = [];
    }
}
