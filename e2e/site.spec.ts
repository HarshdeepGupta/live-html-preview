import * as fs from 'fs';
import * as path from 'path';
import { Frame } from '@playwright/test';
import { test, expect } from './vscode';

// Whether the file an element shows (image, poster or CSS background) loads.
const loads = (frame: Frame, id: string) => frame.evaluate(id => {
    const el = document.getElementById(id)!;
    const url = el instanceof HTMLImageElement ? el.currentSrc
        : el instanceof HTMLVideoElement ? el.poster
        : getComputedStyle(el).backgroundImage.slice(5, -2);
    const image = new Image();
    image.src = url;
    return image.decode().then(() => true, () => false);
}, id);

test('every way a page refers to a file resolves', async ({ vscode }) => {
    await vscode.open('assets.html');
    await vscode.command('Open Preview to the Side');
    const preview = await vscode.preview();

    for (const id of ['quoted', 'unquoted', 'srcset', 'root', 'root-srcset', 'poster', 'bg-style', 'bg-attr', 'bg-import']) {
        await expect.poll(() => loads(preview, id), { message: id }).toBe(true);
    }
    // Text that looks like markup is left as written.
    await expect(preview.locator('#code')).toHaveText('<img src="/logo.png"> and src="../img/dot.png" stay as written.');
    await vscode.snap('12-resources');
});

test('links behave as in a browser, and local pages open live', async ({ vscode }) => {
    await vscode.open('index.html');
    await vscode.command('Open Preview to the Side');
    let preview = await vscode.preview();
    await preview.evaluate(() => { (window as any).lhpMark = true; });

    // In-page anchors scroll.
    await preview.locator('#to-far').click();
    await expect(preview.locator('#far')).toBeInViewport();
    await preview.locator('#to-top').click();
    await expect.poll(() => preview.evaluate(() => scrollY)).toBe(0);

    // Forms don't replace the live page.
    await preview.locator('#submit').click();
    await vscode.page.waitForTimeout(500);
    expect(await preview.evaluate(() => (window as any).lhpMark)).toBe(true);

    // Web links go to the system browser, through VS Code.
    await vscode.app.evaluate(({ shell }) => { shell.openExternal = async url => { (globalThis as any).opened = url; }; });
    await preview.locator('#to-web').click();
    await expect.poll(() => vscode.app.evaluate(() => (globalThis as any).opened)).toBe('https://example.com/');

    // A local page opens in the preview and the editor, and stays live.
    await preview.locator('#to-page').click();
    preview = await vscode.preview('Page two');
    await expect(vscode.page.locator('.tab', { hasText: 'Preview: page2.html' })).toBeVisible();
    await expect(vscode.page.locator('.tab.active', { hasText: /^page2\.html/ })).toBeVisible();
    await vscode.typeBefore('</h1>', ' (edited)');
    await expect(preview.locator('h1')).toHaveText('Page two (edited)');
    await vscode.snap('13-followed-link');

    // Back, to an anchor on the other page.
    await preview.locator('#back').click();
    preview = await vscode.preview('Home');
    await expect(preview.locator('#far')).toBeInViewport();
});

test('in a "Reopen Editor With" preview, a local page opens in a new one', async ({ vscode }) => {
    await vscode.open('index.html');
    await vscode.command('View: Reopen Editor With...');
    await vscode.page.locator('.quick-input-list .monaco-list-row', { hasText: 'Live HTML Preview' }).first().click();
    const preview = await vscode.preview('Home');

    await preview.locator('#to-page').click();
    await vscode.preview('Page two');
    await expect(vscode.page.locator('.tab.active', { hasText: /^page2\.html/ })).toBeVisible();
});

test('files the page uses update it: stylesheets as you type, anything else when saved', async ({ vscode }) => {
    await vscode.open('styled.html');
    await vscode.command('Open Preview to the Side');
    const preview = await vscode.preview();
    await preview.evaluate(() => { scrollTo(0, document.body.scrollHeight); (window as any).lhpMark = true; });
    const marked = () => preview.evaluate(() => (window as any).lhpMark === true);

    // An edit to the linked stylesheet shows before it is saved, without a reload.
    await vscode.command('View: Focus First Editor Group');
    await vscode.open('live.css');
    await vscode.typeBefore('}', 'color: rgb(200, 0, 0); ');
    await expect(preview.locator('h1')).toHaveCSS('color', 'rgb(200, 0, 0)');
    expect(await marked()).toBe(true);

    // A file the page doesn't use changes nothing.
    fs.writeFileSync(path.join(vscode.workspace, 'site', 'notes.txt'), 'unrelated');
    await vscode.page.waitForTimeout(1500);
    expect(await marked()).toBe(true);

    // An image replaced on disk shows, and the reader stays where they were.
    fs.copyFileSync(path.join(vscode.workspace, 'logo.png'), path.join(vscode.workspace, 'site', 'img', 'swap.png'));
    await expect.poll(() => vscode.preview().then(f => f.locator('#swap').evaluate((img: HTMLImageElement) => img.naturalWidth))).toBeGreaterThan(8);
    expect(await (await vscode.preview()).evaluate(() => scrollY)).toBeGreaterThan(2000);
    await vscode.snap('14-linked-files');
});
