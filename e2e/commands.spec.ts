import { test, expect, VSCode } from './vscode';

const tab = (vscode: VSCode, label: string | RegExp) => vscode.page.locator('.tab', { hasText: label });

test('Markdown preview shortcuts work for HTML, and leave Markdown alone', async ({ vscode }) => {
    await vscode.open('report.html');

    // Ctrl+K V: to the side.
    await vscode.page.keyboard.press('Control+K');
    await vscode.page.keyboard.press('V');
    await vscode.preview('Q3 Report');
    await expect(vscode.page.locator('.editor-group-container').nth(1).locator('.tab.active')).toContainText('Preview: report.html');

    // Ctrl+Shift+V: in place, and again from the preview: back to the source.
    await vscode.command('View: Close All Editors');
    await vscode.open('report.html');
    await vscode.page.keyboard.press('Control+Shift+V');
    await expect(vscode.page.locator('.tab.active')).toContainText('Preview: report.html');
    await expect(vscode.page.locator('.editor-group-container')).toHaveCount(1);
    await vscode.preview('Q3 Report');
    await vscode.page.keyboard.press('Control+Shift+V');
    await expect(vscode.page.locator('.tab.active')).toHaveText(/^report\.html/);

    // Markdown keeps VS Code's own preview, which opens in place.
    await vscode.open('notes.md');
    await vscode.page.keyboard.press('Control+Shift+V');
    await expect(vscode.page.getByText('Markdown Preview')).toBeVisible();
    await expect(tab(vscode, 'Preview: notes.md')).toHaveCount(0);
});

test('the side preview follows the HTML file being edited', async ({ vscode }) => {
    await vscode.open('report.html');
    await vscode.command('Open Preview to the Side');
    await vscode.preview('Q3 Report');

    await vscode.command('View: Focus First Editor Group');
    await vscode.open('invoice.html');
    await vscode.preview('Invoice #1042');
    await vscode.page.keyboard.press('Control+Alt+-');   // Go Back
    await vscode.preview('Q3 Report');
    await expect(tab(vscode, /^Preview:/)).toHaveCount(1);
    await vscode.snap('15-follows-editor');

    // Show Source, from the preview's toolbar.
    await vscode.page.locator('.editor-group-container').nth(1).locator('.tab').first().click();
    await vscode.page.getByRole('button', { name: 'Show Source' }).click();
    await expect(vscode.page.locator('.editor-group-container').first().locator('.tab.active')).toHaveText(/^report\.html/);
});
