'use strict';

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const packageRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(packageRoot, '../..');

function resolveExpoCli() {
    try {
        return require.resolve('@expo/cli', { paths: [packageRoot] });
    } catch {
        const expoPkgDir = path.dirname(
            require.resolve('expo/package.json', { paths: [packageRoot] }),
        );

        return require.resolve('@expo/cli', { paths: [expoPkgDir] });
    }
}

const [command, ...args] = process.argv.slice(2);

if (!command) {
    console.error('Usage: node scripts/with-detox-env.cjs <command> [...args]');
    process.exitCode = 1;
} else {
    const binPaths = [
        path.join(packageRoot, 'node_modules', '.bin'),
        path.join(repoRoot, 'node_modules', '.bin'),
        process.env.PATH ?? '',
    ].filter(Boolean);

    const env = {
        ...process.env,
        CORE2_ENABLE_DETOX: '1',
        PATH: binPaths.join(path.delimiter),
    };

    let executable = command;
    let spawnArgs = args;
    let useShell = process.platform === 'win32';

    if (command === 'node') {
        executable = process.execPath;
        useShell = false;
    } else if (command === 'expo') {
        executable = process.execPath;
        spawnArgs = [resolveExpoCli(), ...args];
        useShell = false;
    }

    const result = spawnSync(executable, spawnArgs, {
        cwd: packageRoot,
        env,
        shell: useShell,
        stdio: 'inherit',
    });

    if (result.error) {
        throw result.error;
    }

    process.exitCode = result.status ?? 1;
}
