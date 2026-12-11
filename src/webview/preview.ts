// Runs inside the preview webview. The extension renders the page once and then
// sends every later version over postMessage; we morph the live DOM into it
// instead of reloading, so scroll position, loaded images, open <details> and
// text selection all survive an edit.
//
// This is the only script that runs here: the CSP the extension injects allows
// just this file (by nonce), so scripts in the previewed page stay blocked.
import { Idiomorph } from 'idiomorph';

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };
const vscode = acquireVsCodeApi();

const scroller = document.scrollingElement ?? document.documentElement;

// VS Code injects its own default styles and API script into every webview,
// plus theme variables on <html> and theme classes on <body>. None of that is
// in the page source, so the morph must not strip it.
const injectedByVSCode = (node: Node) =>
    node instanceof Element && (node.id === '_defaultStyles' || node.id === '_vscodeApiScript');
const keepAttribute = (name: string, el: Element) =>
    el === document.documentElement || el === document.body ||
    // A <details> the reader opened stays open while the author types.
    (name === 'open' && el.localName === 'details');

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
    if (pinned) { scroller.scrollTop = scroller.scrollHeight; }
});

vscode.postMessage({ type: 'ready' });
