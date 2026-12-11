// Runs inside the preview webview. The extension renders the page once and then
// sends every later version over postMessage; we morph the live DOM into it
// instead of reloading, so scroll position, loaded images, open <details> and
// text selection all survive an edit.
//
// Only the extension's own scripts run here: the CSP it injects allows just
// those (by nonce), so scripts in the previewed page stay blocked.
import { Idiomorph } from 'idiomorph';

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };
const vscode = acquireVsCodeApi();

const root = document.documentElement;
const scroller = document.scrollingElement ?? root;

// VS Code injects its API script into every webview, plus theme variables on
// <html> and theme classes on <body>. None of that is in the page source, so
// the morph must not strip it. (Its default styles are already gone: the
// extension removes them so the page renders as it would in a browser.)
const injectedByVSCode = (node: Node) => node instanceof Element && node.id === '_vscodeApiScript';
const keepAttribute = (name: string, el: Element) =>
    el === root || el === document.body ||
    // A <details> the reader opened stays open while the author types.
    (name === 'open' && el.localName === 'details');

// Facts about the page's background that the extension's stylesheets key off,
// rechecked whenever styles can change: after each update and whenever a
// stylesheet (or anything else) finishes loading.
//  - data-page-background: the page sets its background on <html>. The
//    browser-white default the extension gives <body> would cover it, so
//    that default steps aside.
//  - data-light-page: the page's background is light, so the Dark preview
//    theme dims it. Pages that are already dark are left alone.
const paint = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
function isLight(color: string) {
    paint.fillStyle = '#fff';                  // a transparent page shows white, as in a browser
    paint.fillRect(0, 0, 1, 1);
    paint.fillStyle = color;                   // any CSS colour, composited over that white
    paint.fillRect(0, 0, 1, 1);
    const [r, g, b] = paint.getImageData(0, 0, 1, 1).data;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 128;
}
function syncPageBackground() {
    const html = getComputedStyle(root);
    const ownBackground = html.backgroundColor !== 'rgba(0, 0, 0, 0)' || html.backgroundImage !== 'none';
    root.toggleAttribute('data-page-background', ownBackground);
    const canvas = ownBackground ? html.backgroundColor : getComputedStyle(document.body).backgroundColor;
    root.toggleAttribute('data-light-page', isLight(canvas));
}
syncPageBackground();
document.addEventListener('load', syncPageBackground, true);

// Links. VS Code already scrolls for in-page anchors and opens web links (with
// its trusted-domain prompt), but it would send links to local files to an
// external browser too. Those are opened by the extension instead, so the
// preview follows them and stays live. Forms would load a static copy of their
// target in place of the live page, so they don't submit.
const localOrigin = new URL((document.currentScript as HTMLScriptElement).src).origin;
window.addEventListener('click', event => {
    const link = (event.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
    if (!link || link.origin !== localOrigin || link.getAttribute('href')!.startsWith('#')) { return; }
    event.preventDefault();
    event.stopImmediatePropagation();
    vscode.postMessage({ type: 'open', url: link.href });
}, true);
window.addEventListener('submit', event => event.preventDefault(), true);

// A file the page uses changed. A stylesheet takes its new text in place, so
// CSS edits show as you type; any other file the page loaded reloads it.
performance.setResourceTimingBufferSize(10_000);
const file = (url: string) => { const { origin, pathname } = new URL(url); return origin + decodeURIComponent(pathname); };
const sameFile = (a: string, b: string) => file(a) === file(b);
// Every stylesheet whose rules can be read (not, say, a web font's), with the
// ones it imports.
function* withImports(sheets: Iterable<CSSStyleSheet>): Generator<CSSStyleSheet> {
    for (const sheet of sheets) {
        let rules: CSSRuleList;
        try { rules = sheet.cssRules; } catch { continue; }
        yield sheet;
        for (const rule of rules) {
            if (rule instanceof CSSImportRule && rule.styleSheet) { yield* withImports([rule.styleSheet]); }
        }
    }
}
function fileChanged(url: string, css: string | undefined) {
    const sheets = [...withImports(document.styleSheets)].filter(sheet => sheet.href && sameFile(sheet.href, url));
    if (css !== undefined && sheets.length) {
        const next = new CSSStyleSheet();
        next.replaceSync(css);  // @import rules are skipped here and kept below
        for (const sheet of sheets) {
            for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
                if (!(sheet.cssRules[i] instanceof CSSImportRule)) { sheet.deleteRule(i); }
            }
            for (const rule of next.cssRules) { sheet.insertRule(rule.cssText, sheet.cssRules.length); }
        }
    } else if (performance.getEntriesByType('resource').some(entry => sameFile(entry.name, url))) {
        vscode.postMessage({ type: 'reload' });
    }
}

window.addEventListener('message', ({ data }) => {
    if (data?.type === 'file') {
        fileChanged(data.url, data.css);
        return;
    }
    if (data?.type === 'scroll') {
        // Like a browser opening page.html#id: the element, or the top.
        const target = data.id && document.getElementById(data.id);
        target ? target.scrollIntoView() : scroller.scrollTo(0, 0);
        return;
    }
    if (data?.type !== 'update') { return; }
    const next = new DOMParser().parseFromString(data.html, 'text/html');
    // Reading the end of the page (e.g. writing at the bottom of the file):
    // stay pinned to the end so new content comes into view, like a terminal.
    // Anywhere else, the browser's scroll anchoring keeps the view still.
    const pinned = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
    try {
        Idiomorph.morph(document.documentElement, next.documentElement, {
            // 'morph' (not the default 'merge') keeps <head> children in source
            // order, so editing a <style> block can't reorder the cascade.
            head: { style: 'morph' },
            callbacks: {
                beforeNodeRemoved: (node) => !injectedByVSCode(node),
                beforeAttributeUpdated: (name, el, action) => action !== 'remove' || !keepAttribute(name, el),
            },
        });
    } catch (e) {
        vscode.postMessage({ type: 'morphFailed', error: String(e) });
        return;
    }
    syncPageBackground();
    if (pinned) { scroller.scrollTop = scroller.scrollHeight; }
});

vscode.postMessage({ type: 'ready' });
