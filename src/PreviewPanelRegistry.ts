'use strict'
import * as vscode from 'vscode'
import type PreviewManager from './PreviewManager'

export type PreviewMode = 'side' | 'full' | 'custom'

export interface Preview { panel: vscode.WebviewPanel; mode: PreviewMode; manager: PreviewManager }

// Every open preview, so a command reveals an existing one instead of opening a
// duplicate, and the status bar knows whether any preview is focused.
export default class PreviewPanelRegistry {

    // Looked up by each preview's current document, which changes when a
    // preview follows a link or the active editor.
    private _previews = new Set<Preview>();

    find(mode: PreviewMode, uri?: vscode.Uri): Preview | undefined {
        for (const preview of this._previews) {
            if (preview.mode === mode && (!uri || preview.manager.document.uri.toString() === uri.toString())) { return preview; }
        }
        return undefined;
    }

    active(): Preview | undefined {
        for (const preview of this._previews) {
            if (preview.panel.active) { return preview; }
        }
        return undefined;
    }

    register(preview: Preview, onActiveChange?: () => void): void {
        this._previews.add(preview);
        preview.panel.onDidChangeViewState(() => onActiveChange?.());
        preview.panel.onDidDispose(() => {
            this._previews.delete(preview);
            onActiveChange?.();
        });
        onActiveChange?.();
    }
}
