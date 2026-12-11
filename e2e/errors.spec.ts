import * as fs from 'fs';
import * as path from 'path';
import { test, expect } from './vscode';

test('a failure is shown, and the log says what happened', async ({ vscode }) => {
    await vscode.open('report.html');
    await vscode.command('Open Preview to the Side');
    await vscode.preview('Q3 Report');

    // A corrupt page: an image by mistake, which VS Code won't open as text.
    fs.copyFileSync(path.join(vscode.workspace, 'logo.png'), path.join(vscode.workspace, 'broken.html'));
    await vscode.page.locator('.explorer-folders-view .monaco-list-row', { hasText: 'broken.html' }).click({ button: 'right' });
    await vscode.page.locator('.monaco-menu .action-label', { hasText: /^Preview$/ }).hover();
    const item = vscode.page.locator('.monaco-menu .action-label', { hasText: /^Open Preview$/ });
    await item.hover();
    await item.click();

    const toast = vscode.page.locator('.notification-toast', { hasText: 'Live HTML Preview:' });
    await expect(toast).toContainText('binary');
    const showLog = toast.getByRole('button', { name: 'Show Log' });
    await expect(showLog).toBeInViewport({ ratio: 1 });
    await vscode.snap('16-error');
    await showLog.click();
    const output = vscode.page.locator('.part.panel .view-lines');
    await expect(output).toContainText('Loading report.html (side preview)');
    await expect(output).toContainText('broken.html');
    await vscode.snap('17-log');
});
