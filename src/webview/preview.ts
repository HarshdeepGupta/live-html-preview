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

// The extension paints a browser's white canvas by giving <body> a default
// background, which spreads over the page. A page that sets its background on
// <html> instead would get a white box over it, so flag that case to turn the
// default off. Rechecked whenever styles can change: after each update and
// whenever a stylesheet (or anything else) finishes loading.
function syncPageBackground() {
    const { backgroundColor, backgroundImage } = getComputedStyle(root);
    root.toggleAttribute('data-page-background',
        backgroundColor !== 'rgba(0, 0, 0, 0)' || backgroundImage !== 'none');
}
syncPageBackground();
document.addEventListener('load', syncPageBackground, true);

window.addEventListener('message', ({ data }) => {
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
    } catch {
        vscode.postMessage({ type: 'morphFailed' });
        return;
    }
    syncPageBackground();
    if (pinned) { scroller.scrollTop = scroller.scrollHeight; }
});

vscode.postMessage({ type: 'ready' });
