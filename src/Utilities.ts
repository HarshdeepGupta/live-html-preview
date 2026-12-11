"use strict"
import * as vscode from 'vscode';
import * as path from 'path';
import PreviewManager, { previewWebviewOptions } from './PreviewManager'
import * as Constants from './Constants'
import PreviewPanelRegistry, { PreviewMode } from './PreviewPanelRegistry'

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

        // Reuse a preview of this file (or the one side preview, which follows
        // the file being edited) rather than opening a duplicate.
        const existing = this._registry.find(mode, document.uri) ?? this._registry.find('custom', document.uri) ??
            (mode === 'side' ? this._registry.find('side') : undefined);
        if (existing) {
            existing.panel.reveal(viewColumn);
            existing.manager.show(document);
            return;
        }

        const panel = vscode.window.createWebviewPanel(
            'liveHtmlPreview',
            `Preview: ${path.basename(document.fileName)}`,
            viewColumn,
            { ...previewWebviewOptions(document), retainContextWhenHidden: true }
        );
        this._registry.register({ panel, mode, manager: new PreviewManager(panel, document, mode) }, this._onPanelStateChange);
    }
}
