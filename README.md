# Live HTML Previewer
Live, side-by-side preview of HTML files right inside VS Code - no browser tab, no context switch. Use it to quickly get the HTML and CSS right for hand-written webpages, and just as handy now that AI coding agents increasingly produce HTML (reports, specs, code reviews) instead of Markdown.
##### Note: Javascript is not supported in preview
### Features
#### Side preview with live editing
![IDE](Resources/Images/SidePreview.gif)
#### Full page preview
#### Open html file in browser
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
`auto` (the default) shows the previewed page exactly as a browser would: the browser's default look (white page, black text) under the page's own styles, including its own dark-mode CSS. Your VS Code theme never leaks into the page. `dark` is for reading at night: light pages are dimmed to a soft dark grey (colours inverted with their hues kept, so every part of the page stays readable), images and video stay as they are, and pages that are already dark are left alone. `light` forces a plain white background and black text. `liveHtmlPreview.previewTheme` is a global setting, so it persists across restarts/sessions and applies to every workspace unless overridden. Switch between them however's convenient:
* click the theme icon in the *preview tab's own* toolbar to cycle Auto -> Light -> Dark -> Auto, or alt-click it to pick directly from a list
* click the theme item in the Status Bar to cycle
* press 'F1' and type "Set Preview Theme" for a picker
* or set `liveHtmlPreview.previewTheme` directly in Settings

All of these read/write the same setting, so changing it anywhere - including in an already-open preview - updates every other surface immediately.

### Settings
* `liveHtmlPreview.debounceDelay` - delay (ms) after an edit before the preview refreshes (default `200`)
* `liveHtmlPreview.customCss.enabled` - inject a stylesheet into the preview (default `true`)
* `liveHtmlPreview.customCss.path` - workspace-relative path to a custom CSS file to use instead of the bundled default
* `liveHtmlPreview.previewTheme` - `auto` (default), `light`, or `dark` - see above