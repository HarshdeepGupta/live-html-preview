import { test as base, expect, _electron, ElectronApplication, Frame, Page } from '@playwright/test';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const root = path.resolve(__dirname, '..');

// A quiet, deterministic VS Code: nothing but the editor and our extension,
// so screenshots show the preview UX and not prompts or side panels.
const settings = {
    'telemetry.telemetryLevel': 'off',
    'update.mode': 'none',
    'extensions.autoCheckUpdates': false,
    'workbench.enableExperiments': false,
    'workbench.startupEditor': 'none',
    'workbench.tips.enabled': false,
    'workbench.secondarySideBar.defaultVisibility': 'hidden',
    'chat.disableAIFeatures': true,
    'security.workspace.trust.enabled': false,
    'editor.minimap.enabled': false,
    // Tests type HTML character by character; auto-closing would double up tags.
    'html.autoClosingTags': false,
    'editor.autoClosingBrackets': 'never',
    'editor.autoClosingQuotes': 'never',
};

export class VSCode {
    constructor(readonly app: ElectronApplication, readonly page: Page, readonly workspace: string, private shots: string) {}

    // Runs a command from the palette, picking the row whose label is exactly
    // `title` (optionally after a "Category: " prefix), never a near match.
    async command(title: string) {
        await this.page.keyboard.press('F1');
        // If the preview has focus, F1 reaches the workbench asynchronously;
        // typing before the palette is focused would land in the preview.
        await expect(this.page.locator('.quick-input-widget input')).toBeFocused();
        await this.page.keyboard.type(title);
        const exact = new RegExp(`(^|: )${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
        await this.page.locator('.quick-input-list .monaco-list-row')
            .filter({ has: this.page.locator('.label-name', { hasText: exact }) })
            .first().click();
    }

    async open(file: string) {
        await this.page.keyboard.press('Control+P');
        await expect(this.page.locator('.quick-input-widget input')).toBeFocused();
        await this.page.keyboard.type(file);
        await this.page.locator('.quick-input-list .monaco-list-row', { hasText: file }).first().waitFor();
        await this.page.keyboard.press('Enter');
        await this.page.locator('.tab.active', { hasText: file }).waitFor();
        await this.page.locator('.monaco-editor.focused').waitFor();   // so keys reach it
    }

    // The frame holding the previewed page (VS Code nests it inside the
    // webview's host frame), or the one whose <h1> reads `heading`. Looked up
    // fresh, since a full reload replaces it.
    async preview(heading?: string): Promise<Frame> {
        let frame: Frame | undefined;
        await expect.poll(async () => {
            for (const f of this.page.frames()) {
                if (!f.url().includes('/fake.html') || !f.parentFrame()?.url().includes('extensionId=hdg.live-html-previewer')) { continue; }
                const shown = await f.evaluate(h => document.readyState === 'complete' &&
                    (!h || document.querySelector('h1')?.textContent === h), heading).catch(() => false);
                if (shown) { frame = f; return true; }
            }
            return false;
        }).toBe(true);
        return frame!;
    }

    // Types `text` into the source editor (first editor group) just before the
    // first match of `before`. Focus moves via the palette because keystrokes
    // sent while the preview webview has focus never reach the workbench.
    async typeBefore(before: string, text: string) {
        await this.command('View: Focus First Editor Group');
        await this.page.keyboard.press('Control+Home');
        await this.page.keyboard.press('Control+F');
        await this.page.locator('.find-widget.visible').waitFor();
        // Find-as-you-type selects the first match after the cursor.
        await this.page.keyboard.type(before);
        await expect(this.page.locator('.find-widget .matchesCount')).toHaveText(/^1 of/);
        await expect(async () => {
            await this.page.keyboard.press('Escape');
            await expect(this.page.locator('.find-widget.visible')).toBeHidden({ timeout: 1000 });
        }).toPass();
        await this.page.keyboard.press('ArrowLeft');
        await this.page.keyboard.type(text, { delay: 40 });
    }

    async snap(name: string) {
        await this.page.screenshot({ path: path.join(this.shots, `${name}.png`) });
    }
}

export const test = base.extend<{ vscode: VSCode }>({
    vscode: async ({}, use, testInfo) => {
        // Short paths on purpose: VS Code's IPC socket lives in the user data
        // dir, and Unix socket paths are capped at ~107 characters.
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lhp-'));
        const workspace = path.join(tmp, 'ws');
        fs.cpSync(path.join(__dirname, 'fixtures'), workspace, { recursive: true });
        fs.mkdirSync(path.join(tmp, 'ud', 'User'), { recursive: true });
        fs.writeFileSync(path.join(tmp, 'ud', 'User', 'settings.json'), JSON.stringify(settings));

        const app = await _electron.launch({
            executablePath: process.env.LHP_VSCODE!,
            args: [
                workspace,
                `--extensionDevelopmentPath=${root}`,
                `--user-data-dir=${path.join(tmp, 'ud')}`,
                `--extensions-dir=${path.join(tmp, 'ext')}`,
                '--skip-welcome', '--skip-release-notes',
                '--disable-workspace-trust', '--no-sandbox', '--disable-gpu',
            ],
            recordVideo: { dir: testInfo.outputPath('video'), size: { width: 1200, height: 800 } },
        });
        const page = await app.firstWindow();
        await page.locator('.monaco-workbench').waitFor();
        const vscode = new VSCode(app, page, workspace, testInfo.outputPath());
        // Startup notices (e.g. the warning about running as root) arrive late; Do Not
        // Disturb keeps them out of screenshots.
        await vscode.command('Notifications: Toggle Do Not Disturb Mode');

        await use(vscode);

        await app.close();
        fs.rmSync(tmp, { recursive: true, force: true });
    },
});

export { expect };
