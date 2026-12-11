const esbuild = require('esbuild');

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

// Prints [watch] build started/finished so the $esbuild-watch problem matcher
// (from the connor4312.esbuild-problem-matchers extension) can track status.
const watchPlugin = {
    name: 'watch-plugin',
    setup(build) {
        build.onStart(() => console.log('[watch] build started'));
        build.onEnd((result) => {
            result.errors.forEach(({ text, location }) => {
                console.error(`✘ [ERROR] ${text}`);
                if (location) { console.error(`    ${location.file}:${location.line}:${location.column}:`); }
            });
            console.log('[watch] build finished');
        });
    }
};

// Two bundles: the extension itself (Node, extension host) and the preview
// runtime that runs inside the webview (browser; see src/webview/preview.ts).
const shared = {
    bundle: true,
    minify: production,
    sourcemap: !production,
    sourcesContent: false,
    logLevel: 'silent',
    plugins: [watchPlugin]
};
const builds = [
    { ...shared, entryPoints: ['src/extension.ts'], format: 'cjs', platform: 'node', outfile: 'dist/extension.js', external: ['vscode'] },
    { ...shared, entryPoints: ['src/webview/preview.ts'], format: 'iife', platform: 'browser', outfile: 'dist/preview.js' }
];

async function main() {
    const contexts = await Promise.all(builds.map((options) => esbuild.context(options)));
    if (watch) {
        await Promise.all(contexts.map((ctx) => ctx.watch()));
    } else {
        await Promise.all(contexts.map((ctx) => ctx.rebuild()));
        await Promise.all(contexts.map((ctx) => ctx.dispose()));
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
