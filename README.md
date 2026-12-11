# Live HTML Previewer
A live preview of HTML files inside VS Code, updated as you type. Use it to get the HTML and CSS of a hand-written page right, or to read the HTML reports, specs and reviews that AI coding agents write.

![IDE](Resources/Images/SidePreview.gif)

### Usage
The same shortcuts as VS Code's Markdown preview:
* `Ctrl+K V` (`Cmd+K V` on Mac), or the preview icon in the editor's toolbar, opens the preview to the side. It follows the HTML file you're editing.
* `Ctrl+Shift+V` (`Cmd+Shift+V`), or alt-click the icon, opens the preview in place of the editor. Press it again in the preview to go back to the source.
* "Show Source" in the preview's toolbar opens the page's file.
* Right-click an .html file (in the editor or the Explorer) -> Preview for Open Preview, Open Preview to the Side, and Open in Browser.
* "Reopen Editor With..." -> "Live HTML Preview" shows the preview as the file's editor.

Any HTML document previews: `.html`, `.htm`, `.xhtml`, `.shtml`, and untitled files set to HTML, whose relative paths resolve from the workspace folder.

"Open in Browser" uses VS Code's Simple Browser over Remote-SSH/WSL/Codespaces, and your browser otherwise.

### Links and local files
Files a page refers to load as they would in a browser: relative paths in any attribute, `srcset`, CSS `url()` and `@import`, plus root-relative paths (`/img/logo.png`), which resolve from the workspace folder. Linked stylesheets update the preview as you type in them, and images and other files the page uses update it when they change on disk. Clicking a link to another local page shows that page in the same preview, still live, and opens it in the editor beside it. In-page anchors scroll, and web links open in your browser.

### Preview theme (auto / light / dark)
`auto` (the default) shows the previewed page exactly as a browser would: the browser's default look (white page, black text) under the page's own styles, including its own dark-mode CSS. Your VS Code theme never leaks into the page. `dark` is for reading at night: light pages are dimmed to a soft dark grey (colours inverted with their hues kept, so every part of the page stays readable), images and video stay as they are, and pages that are already dark are left alone. `light` forces a plain white background and black text.

Click the theme icon on the preview's toolbar to cycle through them (alt-click to pick from a list), or click the theme item in the Status Bar. The choice is the global `liveHtmlPreview.previewTheme` setting, so it applies to every preview at once and is kept across sessions.

### Settings
* `liveHtmlPreview.debounceDelay` - delay (ms) after an edit before the preview refreshes (default `200`)
* `liveHtmlPreview.customCss.enabled` - inject a stylesheet into the preview (default `true`)
* `liveHtmlPreview.customCss.path` - workspace-relative path to a custom CSS file to use instead of the bundled default
* `liveHtmlPreview.previewTheme` - `auto` (default), `light`, or `dark` - see above

### FAQ
**Nothing happens when I open a preview.**
Update to 0.4.0 or later (it needs VS Code 1.85+). Versions up to 0.3.0 used an API VS Code removed in 2019. If it still fails, the error says why, and Output > Live HTML Preview has the details. Please include them in a bug report.

**Is this Live Server? How do I stop the server?**
No. There's no server: the preview is a VS Code tab, and closing it is all there is to stop. [Live Server](https://marketplace.visualstudio.com/items?itemName=ritwickdey.LiveServer) (the "Go Live" button) and Microsoft's [Live Preview](https://marketplace.visualstudio.com/items?itemName=ms-vscode.live-server) (`livePreview.*` commands) are separate extensions. They serve your folder over a local HTTP server, which you need for pages that run JavaScript or fetch data.

**Does JavaScript run?**
No. The preview shows the page's HTML and CSS, and blocks its scripts, so opening a file can't run code from it. For a page that depends on scripts, use Open in Browser or one of the server extensions above.

**An image or stylesheet doesn't show.**
Paths resolve as in a browser, from the page's folder, and `/` means the workspace folder. Files outside the workspace and the page's folder can't load.

**How do I change the shortcuts?**
Search "Live HTML Preview" in Keyboard Shortcuts (`Ctrl+K Ctrl+S`).
