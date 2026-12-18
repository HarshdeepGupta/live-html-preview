# Changelog

## 0.5.0 (unreleased)

### Changed
- The preview now updates in place as you type instead of reloading the page. Your scroll position stays put, edits above what you're reading no longer push it around, writing at the end of a page keeps the end in view, and sections you've opened (`<details>`) stay open. (#50)
- In `auto`, pages now look exactly as they do in a browser. VS Code used to paint its own text colour, font, padding and background into every preview, so in a dark theme a page with a white card but no text colour was barely readable. Pages now start from the browser's defaults (white page, black text) and their own styles, including dark-mode CSS, take it from there. (#61)
- The `dark` preview theme now dims light pages instead of painting black behind them. The old version forced white text on a black background, which hid text inside any white box the page drew (cards, tables) and left links in dark blue on black. Now the whole page is inverted with its colours' hues kept and softened to a dark grey, images and video stay as they are, and pages that are already dark are left alone.
- Every file a page refers to now loads: relative paths in any attribute, `srcset`, CSS `url()` and `@import`, and root-relative paths (`/img/logo.png`), resolved from the workspace folder. (#53)
- Links work as in a browser. A link to another local page shows it in the same preview, still live, and opens it in the editor. In-page anchors scroll, web links open in your browser, and forms no longer replace the live page with a static copy. (#55)
- Files a page uses update the preview. A linked stylesheet applies as you type in it, before saving, and an image or other file updates when it changes on disk. Neither reloads the page or moves your scroll position, and files the page doesn't use are ignored. (#52)
- Commands and shortcuts match VS Code's Markdown preview: `Ctrl+K V` opens the preview to the side, `Ctrl+Shift+V` opens it in place and toggles back to the source, and "Show Source" opens the page's file. The side preview follows the HTML file you're editing instead of opening one per file. The `ctrl+q` shortcuts and the six themed entries in the right-click menu are gone; the theme is one click away on the preview's toolbar. (#58)
- Untitled HTML documents preview, with relative paths resolved from the workspace folder, and `.htm`, `.xhtml` and `.shtml` files can be reopened as a preview like `.html` files. (#57)
- Nothing fails silently any more. If a command fails, it says why, with a **Show Log** button, and Output > Live HTML Preview logs each page the preview loads and anything that went wrong. (#59)
- Scripts from the previewed page are still blocked. Only the preview's own scripts are allowed to run, enforced by a Content Security Policy.

## 0.4.0 - 2026-07-06

First update since 2017 - a full modernization pass. If you're upgrading from 0.3.0, everything below is new.

### Added
- Preview theme control: `auto` (matches the page's own light/dark CSS, like a real browser), `light`, or `dark`. Switch it from a toolbar icon on the preview tab, the Status Bar, a `ctrl+q t` keybinding, the right-click "Preview" submenu, or the Command Palette - all stay in sync.
- Right-click "Preview" submenu (editor and Explorer) to open a Side or Full preview directly in a specific theme, or open in browser, in one click.
- "Reopen Editor With... -> Live HTML Preview" support, so the preview can replace the editor tab in place.
- Configurable debounce delay (`liveHtmlPreview.debounceDelay`) and custom preview stylesheet (`liveHtmlPreview.customCss.enabled` / `.path`).
- Remote-safe "Open in browser": tries VS Code's built-in Simple Browser over Remote-SSH/WSL/Codespaces before falling back to your external browser.

### Changed
- Scripts are now disabled inside the preview webview. The preview renders arbitrary HTML from whatever file you have open, and there was no CSP constraining what a script could do; this closes that gap.
- Bundled with esbuild instead of shipping raw compiled output - smaller, faster-loading extension.
- Minimum supported VS Code version is now 1.85.0 (previously an older floor from 2022).

### Fixed
- The preview used to unconditionally force a white background, so a page with its own dark-mode CSS could never actually show it in preview. Fixed - `auto` now shows the page exactly as authored, with `light`/`dark` as an explicit opt-in override.
- Several preview-panel bugs: opening Side Preview and Full Preview for the same file could collide into one panel instead of coexisting; "Reopen Editor With..." could open a redundant duplicate preview instead of reusing an existing one; the Status Bar's preview indicator could get stuck visible after closing a preview.
- In-page anchor links (`#section`), `mailto:`, and `tel:` links in previewed HTML no longer get corrupted by the preview's link-rewriting.
