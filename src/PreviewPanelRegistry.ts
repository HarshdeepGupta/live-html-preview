'use strict'
import * as vscode from 'vscode'
import type PreviewManager from './PreviewManager'

export type PreviewMode = 'side' | 'full' | 'custom'

// Every open preview, so a command reveals an existing one instead of opening a
// duplicate, and the status bar knows whether any preview is focused.
export default class PreviewPanelRegistry {

    // Looked up by each preview's current document, which changes when a
    // preview follows a link to another page.
    private _previews = new Map<vscode.WebviewPanel, { mode: PreviewMode; manager: PreviewManager }>();

    get(uri: vscode.Uri, mode: PreviewMode): vscode.WebviewPanel | undefined {
        for (const [panel, preview] of this._previews) {
            if (preview.mode === mode && preview.manager.document.uri.toString() === uri.toString()) { return panel; }
        }
        return undefined;
    }

    hasActivePanel(): boolean {
        for (const panel of this._previews.keys()) {
            if (panel.active) { return true; }
        }
        return false;
    }

    register(mode: PreviewMode, panel: vscode.WebviewPanel, manager: PreviewManager, onActiveChange?: () => void): void {
        this._previews.set(panel, { mode, manager });

        panel.onDidChangeViewState(() => onActiveChange?.());
        panel.onDidDispose(() => {
            this._previews.delete(panel);
            onActiveChange?.();
        });

        onActiveChange?.();
    }
}
