'use strict'
import * as vscode from 'vscode'

// What the extension did, and why anything failed: Output > Live HTML Preview.
export const log = vscode.window.createOutputChannel('Live HTML Preview', { log: true });

// Registers a command whose failure is logged and shown, never silent.
export function command(id: string, run: (...args: any[]) => unknown): vscode.Disposable {
    return vscode.commands.registerCommand(id, async (...args) => {
        try {
            await run(...args);
        } catch (e) {
            log.error(e instanceof Error ? e : String(e));
            const message = e instanceof Error ? e.message : String(e);
            if (await vscode.window.showErrorMessage(`Live HTML Preview: ${message}`, 'Show Log')) { log.show(); }
        }
    });
}
