import { test, expect } from './vscode';

test('an untitled HTML document previews live, with files from the workspace folder', async ({ vscode }) => {
    await vscode.command('File: New Untitled Text File');
    await vscode.command('Change Language Mode');
    await vscode.page.keyboard.type('HTML');
    await vscode.page.locator('.quick-input-list .monaco-list-row', { hasText: /^HTML/ }).first().click();
    await vscode.page.locator('.monaco-editor.focused').waitFor();
    await vscode.page.keyboard.type('<h1>Scratch</h1><img id="logo" src="logo.png">');

    await vscode.page.keyboard.press('Control+K');
    await vscode.page.keyboard.press('V');
    const preview = await vscode.preview('Scratch');
    await expect(vscode.page.locator('.tab.active', { hasText: 'Preview: Untitled-1' })).toBeVisible();
    await expect.poll(() => preview.locator('#logo').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

    await vscode.command('View: Focus First Editor Group');
    await vscode.page.keyboard.type('<p>Live</p>');
    await expect(preview.locator('p')).toHaveText('Live');
});

test('.htm files get the preview editor too', async ({ vscode }) => {
    await vscode.open('legacy.htm');
    await vscode.command('View: Reopen Editor With...');
    await vscode.page.locator('.quick-input-list .monaco-list-row', { hasText: 'Live HTML Preview' }).first().click();
    await vscode.preview('Legacy page');
});
