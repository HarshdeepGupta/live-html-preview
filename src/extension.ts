'use strict';
import * as vscode from 'vscode';
import Utilities from './Utilities'
import StatusBarItem from './StatusBarItem'
import HTMLPreviewCustomEditorProvider from './HTMLPreviewCustomEditorProvider'
import PreviewPanelRegistry from './PreviewPanelRegistry'
import * as Constants from './Constants'
import * as PreviewTheme from './PreviewTheme'

export function activate(context: vscode.ExtensionContext) {

    const statusBarItem = new StatusBarItem();
    context.subscriptions.push(statusBarItem);

    // Shared by every way a preview opens, so each can find the others.
    const registry = new PreviewPanelRegistry();
    statusBarItem.setPreviewPanelActiveQuery(() => !!registry.active());
    const refreshStatusBar = () => statusBarItem.updateStatusbar();
    const utilities = new Utilities(registry, refreshStatusBar);

    context.subscriptions.push(HTMLPreviewCustomEditorProvider.register(registry, refreshStatusBar));

    statusBarItem.updateStatusbar();
    context.subscriptions.push(
        vscode.window.onDidChangeActiveTextEditor(statusBarItem.updateStatusbar, statusBarItem)
    );

    context.subscriptions.push(
        vscode.workspace.onDidChangeConfiguration((e) => {
            if (PreviewTheme.isThemeChange(e)) { statusBarItem.refreshThemeItem(); }
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('extension.sidePreview', (uri?: vscode.Uri) => {
            utilities.init(vscode.ViewColumn.Two, 'side', uri);
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('extension.fullPreview', (uri?: vscode.Uri) => {
            utilities.init(vscode.ViewColumn.One, 'full', uri);
        })
    );

    context.subscriptions.push(
        // uri is only supplied when invoked from explorer/context (right-clicking
        // a file that may not be the active editor); other invocations (editor
        // context menu, keybinding, Command Palette) fall back to the active editor.
        vscode.commands.registerCommand('extension.inBrowser', async (uri?: vscode.Uri) => {
            const document = await utilities.resolveHtmlDocument(uri, true);
            if (!document) { return; }

            const targetUri = document.uri;
            const isRemote = vscode.env.remoteName !== undefined || vscode.env.uiKind === vscode.UIKind.Web;
            if (isRemote) {
                // openExternal(file://) is unreliable over Remote-SSH/WSL/Codespaces,
                // since there's no local browser that can resolve a remote file path.
                // VS Code's built-in Simple Browser is documented for http/https URLs;
                // local-file support isn't documented, so this is a best-effort try
                // before falling back to the (likely broken, but not worse) default.
                try {
                    await vscode.commands.executeCommand('simpleBrowser.show', targetUri.toString());
                    return;
                } catch {
                    // fall through to openExternal
                }
            }
            await vscode.env.openExternal(targetUri);
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('extension.showSource', () => registry.active()?.manager.showSource())
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('extension.setPreviewTheme', async () => {
            const current = PreviewTheme.getTheme();

            const options: (vscode.QuickPickItem & { value: string })[] = [
                { label: "Auto", description: "The page as a browser shows it (default)", value: Constants.PreviewTheme.AUTO },
                { label: "Light", description: "White background, black text", value: Constants.PreviewTheme.LIGHT },
                { label: "Dark", description: "Light pages dimmed for reading at night", value: Constants.PreviewTheme.DARK }
            ];
            const currentOption = options.find(o => o.value === current);
            if (currentOption) { currentOption.description += " (current)"; }

            const pick = await vscode.window.showQuickPick(options, { placeHolder: "Select a preview theme" });
            if (!pick) { return; }

            await PreviewTheme.setTheme(pick.value);
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('extension.cyclePreviewTheme', () => PreviewTheme.cycleTheme())
    );
}

export function deactivate() {}
