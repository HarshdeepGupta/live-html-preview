import { spawn } from 'child_process';
import * as path from 'path';
import { downloadAndUnzipVSCode } from '@vscode/test-electron';

// Downloads VS Code once for all tests, and on a headless Linux machine starts
// a virtual display for it. Environment variables set here reach the workers.
export default async function globalSetup() {
    process.env.LHP_VSCODE = await downloadAndUnzipVSCode({
        cachePath: path.resolve(__dirname, '..', '.vscode-test'),
    });

    if (process.platform !== 'linux' || process.env.DISPLAY) { return; }

    const xvfb = spawn('Xvfb', ['-displayfd', '1', '-screen', '0', '1600x1000x24', '-nolisten', 'tcp'], {
        stdio: ['ignore', 'pipe', 'ignore'],
    });
    const display = await new Promise<string>((resolve, reject) => {
        xvfb.on('error', () => reject(new Error('No display, and Xvfb is not installed (apt install xvfb).')));
        xvfb.stdout.once('data', (chunk) => resolve(chunk.toString().trim()));
    });
    process.env.DISPLAY = `:${display}`;
    return () => { xvfb.kill(); };
}
