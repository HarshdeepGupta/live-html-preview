"use strict"
import * as vscode from 'vscode';
import * as path from 'path';
import PreviewManager from './PreviewManager'
import * as Constants from './Constants'
import PreviewPanelRegistry, { PreviewMode } from './PreviewPanelRegistry'

// Shared by every way a preview opens (side/full panels, "Reopen Editor With").
// Scripts are enabled for the extension's own preview runtime only: the CSP
// injected by HTMLDocumentContentProvider blocks every script from the page.
// Local resources allowed: the document's own directory, the extension's own
// assets (runtime script, bundled custom_style.css), and any open workspace
// folders (so workspace-relative src/href paths resolve too).
export function previewWebviewOptions(document: vscode.TextDocument): vscode.WebviewOptions {
    const roots: vscode.Uri[] = [vscode.Uri.file(path.dirname(document.fileName))];

    const ext = vscode.extensions.getExtension(Constants.ExtensionConstants.EXTENSION_ID);
    if (ext) { roots.push(ext.extensionUri); }

    (vscode.workspace.workspaceFolders ?? []).forEach(f => roots.push(f.uri));
    return { enableScripts: true, localResourceRoots: roots };
}

export default class Utilities {

    // Notified whenever the set of active preview panels may have changed
    // (registered via PreviewPanelRegistry), so the status bar can stay
    // visible/accurate while any preview is focused.
    constructor(
        private _registry: PreviewPanelRegistry = new PreviewPanelRegistry(),
        private _onPanelStateChange?: () => void
    ) {}

    // Status-bar visibility check only: synchronous, always reflects the
    // currently active editor (never a menu-supplied uri).
    checkDocumentIsHTML(showWarning: boolean): boolean {
        const editor = vscode.window.activeTextEditor;
        if (!editor) { return false; }
        const result = editor.document.languageId.toLowerCase() === "html";
        if (!result && showWarning) {
            vscode.window.showInformationMessage(Constants.ErrorMessages.NO_HTML);
        }
        return result;
    }

    // Resolves the document a command should act on: the uri VS Code passes
    // when a command is invoked from explorer/context (right-clicking a file
    // that may not be the active editor), falling back to the active editor
    // for keybindings/Command Palette/editor-title invocations. Any failure
    // to open the uri (deleted/renamed/unreadable file) is caught here so it
    // never becomes an unhandled rejection at a command call site.
    async resolveHtmlDocument(uri: vscode.Uri | undefined, showWarning: boolean): Promise<vscode.TextDocument | undefined> {
        let document: vscode.TextDocument | undefined;
        try {
            document = uri ? await vscode.workspace.openTextDocument(uri) : vscode.window.activeTextEditor?.document;
        } catch {
            if (showWarning) {
                vscode.window.showErrorMessage(`Live HTML Preview: couldn't open ${uri?.fsPath ?? "the file"}.`);
            }
            return undefined;
        }
        if (!document || document.languageId.toLowerCase() !== "html") {
            if (showWarning) { vscode.window.showInformationMessage(Constants.ErrorMessages.NO_HTML); }
            return undefined;
        }
        return document;
    }

    async init(viewColumn: vscode.ViewColumn, mode: PreviewMode, uri?: vscode.Uri) {
        const document = await this.resolveHtmlDocument(uri, true);
        if (!document) { return; }

        // Reveal an existing panel for this exact mode, or a custom-editor
        // preview (which already shows this document live), instead of
        // opening a redundant duplicate.
        const existing = this._registry.get(document.uri, mode) ?? this._registry.get(document.uri, 'custom');
        if (existing) {
            existing.reveal(viewColumn);
            return;
        }

        const panel = vscode.window.createWebviewPanel(
            'liveHtmlPreview',
            `Preview: ${path.basename(document.fileName)}`,
            viewColumn,
            { ...previewWebviewOptions(document), retainContextWhenHidden: true }
        );

        this._registry.register(document.uri, mode, panel, this._onPanelStateChange);
        new PreviewManager(panel, document);
    }
}
