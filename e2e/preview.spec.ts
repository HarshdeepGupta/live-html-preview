import { Frame } from '@playwright/test';
import { test, expect } from './vscode';

// Set on the preview's window before an edit: it only survives if the page was
// updated in place rather than reloaded.
const mark = (frame: Frame) => frame.evaluate(() => { (window as any).lhpMark = true; });
const marked = (frame: Frame) => frame.evaluate(() => (window as any).lhpMark === true);

const top = (frame: Frame, selector: string) =>
    frame.locator(selector).evaluate(el => Math.round(el.getBoundingClientRect().top));

test('writing at the end of a long page keeps it in view', async ({ vscode }) => {
    await vscode.open('report.html');
    await vscode.command('Show side preview');
    let preview = await vscode.preview();
    await expect(preview.locator('header img')).toHaveJSProperty('complete', true);

    // Read to the bottom, open the collapsed section, then write there.
    await preview.locator('#method summary').click();
    await preview.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await mark(preview);
    await vscode.snap('1-reading-the-end');

    await vscode.typeBefore('</footer>', '<p id="added">Reviewed and approved by finance.</p>\n');

    preview = await vscode.preview();
    await expect(preview.locator('#added')).toHaveText('Reviewed and approved by finance.');
    await expect(preview.locator('#added')).toBeInViewport({ ratio: 1 });
    await vscode.snap('2-after-writing-at-the-end');
    expect(await marked(preview), 'page was reloaded instead of updated in place').toBe(true);
    await expect(preview.locator('#method')).toHaveJSProperty('open', true);
});

test('edits above what you are reading do not move it', async ({ vscode }) => {
    await vscode.open('report.html');
    await vscode.command('Show side preview');
    const preview = await vscode.preview();

    // Read mid-page, then grow a paragraph that is above the viewport.
    await preview.locator('h2', { hasText: 'Revenue' }).evaluate(el => el.scrollIntoView());
    await preview.evaluate(() => window.scrollBy(0, -80));
    const before = await top(preview, 'h2:has-text("Revenue")');
    await vscode.snap('3-reading-mid-page');

    await vscode.typeBefore('</p>', ' Most of the growth came from teams of five to twenty people, who upgraded within their first month.');

    await expect(preview.locator('section p').first()).toContainText('within their first month.');
    expect(await top(preview, 'h2:has-text("Revenue")')).toBe(before);
    await vscode.snap('4-after-editing-above');
});

test('scripts from the previewed page stay blocked', async ({ vscode }) => {
    await vscode.open('hostile.html');
    await vscode.command('Show side preview');
    const preview = await vscode.preview();
    await mark(preview);

    // Scripts typed in while the preview is live are blocked too.
    await vscode.typeBefore('</body>', `<script>document.getElementById('status').textContent = 'added script RAN'</script>\n`);
    await vscode.typeBefore('</h1>', ' (edited)');
    await expect(preview.locator('h1')).toContainText('(edited)');
    await vscode.snap('5-hostile-page');

    expect(await marked(preview)).toBe(true);
    await expect(preview.locator('#status')).toHaveText('no page script ran');
    expect(await preview.evaluate(() => document.documentElement.dataset.ran)).toBeUndefined();
    for (const child of preview.childFrames()) {
        await expect(child.locator('#s')).toHaveText('no script');
    }
});

test('pages look the way a browser shows them, before and after edits', async ({ vscode }) => {
    await vscode.open('invoice.html');
    await vscode.command('Show side preview');
    const preview = await vscode.preview();
    const look = () => preview.evaluate(() => {
        const s = getComputedStyle(document.body);
        return { color: s.color, background: s.backgroundColor, margin: s.marginLeft, padding: s.paddingLeft, font: s.fontFamily };
    });
    // Browser defaults: black on white, 8px margin - not VS Code's theme
    // colour, font and 20px padding, even in a dark VS Code theme.
    const before = await look();
    expect(before).toMatchObject({ color: 'rgb(0, 0, 0)', background: 'rgb(255, 255, 255)', margin: '8px', padding: '0px' });
    expect(before.font).not.toContain(await preview.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--vscode-font-family').split(',')[0].trim()));
    await vscode.snap('7-unstyled-page');

    await vscode.typeBefore('</h1>', ' (paid)');
    await expect(preview.locator('h1')).toContainText('(paid)');
    expect(await look()).toEqual(before);
});

test('a background set on <html> is not covered up', async ({ vscode }) => {
    await vscode.open('dark-site.html');
    await vscode.command('Show side preview');
    const preview = await vscode.preview();

    await expect(preview.locator('html')).toHaveCSS('background-color', 'rgb(20, 22, 26)');
    await expect(preview.locator('body')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await vscode.snap('8-background-on-html');
});

test('theme changes apply in place', async ({ vscode }) => {
    await vscode.open('report.html');
    await vscode.command('Show side preview');
    const preview = await vscode.preview();
    await mark(preview);

    await vscode.command('Set preview theme');
    await vscode.page.locator('.quick-input-widget input[placeholder="Select a preview theme"]').waitFor();
    await vscode.page.keyboard.type('Dark');
    await vscode.page.keyboard.press('Enter');

    await expect(preview.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
    expect(await marked(preview)).toBe(true);
    await vscode.snap('6-dark-theme');
});
