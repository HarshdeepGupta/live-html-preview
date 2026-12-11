"use strict"
import * as vscode from 'vscode'
import * as path from "path";
import { randomBytes } from 'crypto';
import * as Constants from './Constants'
import * as PreviewTheme from './PreviewTheme'

// The Dark theme, for reading at night. Recolouring a page by hand (a black
// background, white text) breaks any part the page styles itself, like a white
// card whose text would turn white too. Instead the whole page is inverted
// with hues kept (invert + a 180deg hue turn), which keeps every part of it
// readable, softened to a dark grey rather than pure black. Images, video and
// embeds are turned back so they look as they should, and pages that are
// already dark (data-light-page is set by the preview runtime) are left alone.
const MEDIA = 'img, video, canvas, iframe, embed, object, [style*="url("]';
const DIM_LIGHT_PAGES =
    `:root[data-light-page] { filter: invert(0.88) hue-rotate(180deg) !important; }` +
    `:root[data-light-page] :is(${MEDIA}):not(:is(${MEDIA}) *) { filter: invert(1) hue-rotate(180deg) !important; }`;

// Root-relative URLs (/img/logo.png) are the one case a <base> can't resolve:
// they mean the site root, here the workspace folder. They're rewritten inside
// tags and <style> blocks only, so text on the page is never touched.
const MARKUP = /<style\b[^>]*>[\s\S]*?<\/style\s*>|<[a-z][^>]*>/gi;
const ROOT_URL = /(\b(?:src|href|poster)\s*=\s*["']?|url\(\s*["']?|@import\s+["'])\/(?!\/)/gi;
const SRCSET = /(\bsrcset\s*=\s*(["']))(.*?)\2/gis;

// Where a page's relative URLs start: its own folder, or for an untitled page
// the workspace folder, if there is one.
export function pageFolder(document: vscode.TextDocument): vscode.Uri | undefined {
    return document.isUntitled ? vscode.workspace.workspaceFolders?.[0].uri : vscode.Uri.joinPath(document.uri, '..');
}

export default class HTMLDocumentContentProvider {

    private _document: vscode.TextDocument;
    private _webview: vscode.Webview;
    // One nonce per preview, so every version of the page carries an identical
    // runtime header and the webview's DOM morph leaves it untouched.
    private _nonce = randomBytes(16).toString('base64');
    // The rewritten page, keyed by document version, so a theme or custom-CSS
    // change doesn't redo it.
    private _cachedBody: string | undefined;
    private _cachedVersion: number | undefined;

    constructor(document: vscode.TextDocument, webview: vscode.Webview) {
        this._document = document;
        this._webview = webview;
    }

    get document(): vscode.TextDocument { return this._document; }

    // Where the site lives: the workspace folder, or else the page's folder.
    get siteFolder(): vscode.Uri | undefined {
        return vscode.workspace.getWorkspaceFolder(this._document.uri)?.uri ?? pageFolder(this._document);
    }

    // A folder as a webview URL ending in '/'.
    private url(folder: vscode.Uri): string {
        return `${this._webview.asWebviewUri(folder)}/`;
    }

    // Maps a local URL the page links to back to the file it stands for.
    resolveLink(url: string): vscode.Uri | undefined {
        const folder = pageFolder(this._document);
        if (!folder) { return undefined; }
        const from = decodeURIComponent(new URL(this.url(folder)).pathname);
        const to = decodeURIComponent(new URL(url).pathname);
        return vscode.Uri.joinPath(folder, path.posix.relative(from, to));
    }

    generateHTML(): string {
        if (this._cachedVersion !== this._document.version) {
            this._cachedBody = this.withSiteRoot(this._document.getText());
            this._cachedVersion = this._document.version;
        }
        return this.withRuntime(this.addStyles(this._cachedBody!));
    }

    // Puts a CSP and the preview runtime (dist/preview.js) first in the page,
    // right after any doctype (anything earlier would force quirks mode), so
    // the policy is in force before the page's own markup is parsed. The CSP
    // only allows scripts carrying this preview's nonce: the runtime runs, but
    // every <script>, inline handler and javascript: URL from the page is
    // blocked - the same guarantee as when the webview had scripts disabled.
    //
    // The header also makes the page render as it would in a browser. VS Code
    // gives every webview its own text colour, font, padding and transparent
    // background (the #_defaultStyles sheet); the inline script drops that
    // before anything paints. A webview's canvas is still transparent, though,
    // where a browser's is white, so the lowest-priority layer gives <body>
    // the browser's Canvas colour, which, like any body background, spreads
    // over the whole page. Any background the page sets wins over it; the
    // runtime turns it off when the page puts its background on <html>.
    //
    // Last, a <base> at the page's folder lets the webview resolve every
    // relative URL (attributes, srcset, CSS url(), @import) as a browser would.
    // A <base> the page declares still applies, resolved against that folder.
    private withRuntime(html: string): string {
        const ext = vscode.extensions.getExtension(Constants.ExtensionConstants.EXTENSION_ID);
        if (!ext) { return html; }
        const src = this._webview.asWebviewUri(vscode.Uri.joinPath(ext.extensionUri, 'dist', 'preview.js'));
        const header =
            `<meta http-equiv="Content-Security-Policy" content="script-src 'nonce-${this._nonce}'; object-src 'none'">` +
            `<script nonce="${this._nonce}">document.getElementById('_defaultStyles')?.remove()</script>` +
            `<style>@layer live-html-preview { :root:not([data-page-background]) > body { background-color: Canvas } }</style>` +
            `<script defer nonce="${this._nonce}" src="${src}"></script>` +
            this.base(html);
        const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
        const at = doctype ? doctype[0].length : 0;
        return html.slice(0, at) + header + html.slice(at);
    }

    private base(html: string): string {
        const folder = pageFolder(this._document);
        if (!folder) { return ''; }
        const own = /<base\b[^>]*?\bhref\s*=\s*["']?([^"'\s>]+)/i.exec(html)?.[1];
        return `<base href="${new URL(own ?? '', this.url(folder)).href}">`;
    }

    private withSiteRoot(html: string): string {
        if (!this.siteFolder) { return html; }
        const root = this.url(this.siteFolder);
        const toRoot = (list: string) => list.replace(/(^|,)(\s*)\/(?!\/)/g, (_m, sep, space) => sep + space + root);
        return html.replace(MARKUP, markup => markup
            .replace(ROOT_URL, (_m, before) => before + root)
            .replace(SRCSET, (_m, start, quote, list) => start + toRoot(list) + quote));
    }

    private addStyles(html: string): string {
        return html + this.themeOverrideStyle() + this.customStylesheetLink();
    }

    // "auto" (default) adds nothing beyond the browser defaults (see withRuntime),
    // so the page's own CSS - including any dark-mode styling - renders exactly
    // as a real browser would. "light"/"dark" are user-chosen overrides
    // (liveHtmlPreview.previewTheme, or the theme toggle on the preview tab).
    private themeOverrideStyle(): string {
        const theme = PreviewTheme.getTheme();

        if (theme === Constants.PreviewTheme.LIGHT) {
            return `\n<style>html, body { background: #fff !important; color: #000 !important; }</style>`;
        }
        if (theme === Constants.PreviewTheme.DARK) {
            return `\n<style>${DIM_LIGHT_PAGES}</style>`;
        }
        return "";
    }

    private customStylesheetLink(): string {
        const config = vscode.workspace.getConfiguration(Constants.Configuration.SECTION);
        if (!config.get<boolean>(Constants.Configuration.CUSTOM_CSS_ENABLED, true)) {
            return "";
        }

        const customPath = config.get<string>(Constants.Configuration.CUSTOM_CSS_PATH, "");
        const styleUri = customPath
            ? this.resolveWorkspaceRelativeUri(customPath)
            : this.resolveBundledStyleUri();
        if (!styleUri) { return ""; }

        return `\n<link href="${styleUri}" rel="stylesheet" />`;
    }

    private resolveBundledStyleUri(): vscode.Uri | undefined {
        const ext = vscode.extensions.getExtension(Constants.ExtensionConstants.EXTENSION_ID);
        if (!ext) { return undefined; }
        return this._webview.asWebviewUri(
            vscode.Uri.joinPath(ext.extensionUri, Constants.ExtensionConstants.CUSTOM_CSS_PATH)
        );
    }

    // Only resolves correctly if `customPath` falls under a workspace folder,
    // since that's what's included in the webview's localResourceRoots.
    private resolveWorkspaceRelativeUri(customPath: string): vscode.Uri | undefined {
        const folder = vscode.workspace.getWorkspaceFolder(this._document.uri);
        if (!folder) { return undefined; }
        return this._webview.asWebviewUri(vscode.Uri.joinPath(folder.uri, customPath));
    }
}
