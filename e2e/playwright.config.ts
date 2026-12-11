import { defineConfig } from '@playwright/test';

// End-to-end tests drive a real VS Code (downloaded once into .vscode-test/)
// with this extension loaded from source. Run with `npm test` after
// `npm run compile`; on a headless Linux box a virtual display is started
// automatically. Screenshots and videos land in test-results/.
export default defineConfig({
    testDir: '.',
    outputDir: '../test-results',
    globalSetup: './global-setup.ts',
    timeout: 90_000,
    expect: { timeout: 10_000 },
    workers: 1,
    reporter: 'list',
});
