#!/usr/bin/env node
/**
 * T3 Code worktree setup for Core-2 (run by t3.json with runOnWorktreeCreate).
 *
 * Gives a new worktree its own real copies of the main checkout's env files and
 * its own installed dependencies. It never links into the main checkout: deleting
 * a worktree that holds such links has erased the main checkout's ignored files.
 *
 * It does not run migrations: every worktree shares the same local database.
 */
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

/** Ignored env files a worktree needs, relative to the repository root. */
const ENV_FILES = [
    '.env',
    '.env.docker.local',
    'apps/operations/.env',
    'apps/tracking/.env',
    'packages/field-mobile/.env.local',
];

const INSTALL_STEPS = [
    {
        label: 'composer install (operations)',
        command: 'composer install --no-interaction --no-progress',
        dir: 'apps/operations',
    },
    {
        label: 'composer install (tracking)',
        command: 'composer install --no-interaction --no-progress',
        dir: 'apps/tracking',
    },
    {
        label: 'npm ci (all workspaces)',
        command: 'npm ci --no-audit --no-fund',
        dir: '.',
    },
];

function lstatOrNull(abs) {
    try {
        return fs.lstatSync(abs);
    } catch (error) {
        if (error.code === 'ENOENT') {
            return null;
        }

        throw error;
    }
}

function samePath(a, b) {
    const norm = (p) => path.resolve(p).toLowerCase();

    return norm(a) === norm(b);
}

/**
 * Copies each env file from the main checkout into the worktree as a real file.
 * A link in the worktree is replaced by a copy; an existing real file is kept.
 * Returns one { file, action } entry per env file.
 */
function copyEnvFiles({ mainRoot, worktree, files = ENV_FILES }) {
    if (samePath(mainRoot, worktree)) {
        throw new Error(
            'The worktree is the main checkout; refusing to copy env files onto themselves.',
        );
    }

    return files.map((file) => {
        const source = path.join(mainRoot, file);
        const target = path.join(worktree, file);
        const sourceStat = lstatOrNull(source);

        if (!sourceStat) {
            return { file, action: 'missing-in-main' };
        }

        if (!sourceStat.isFile()) {
            return { file, action: 'skipped-not-a-regular-file' };
        }

        const targetStat = lstatOrNull(target);

        if (targetStat && !targetStat.isSymbolicLink()) {
            return { file, action: 'kept-existing' };
        }

        if (targetStat) {
            // Removes only the link itself, never what it points to.
            fs.unlinkSync(target);
        }

        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);

        return { file, action: targetStat ? 'replaced-link' : 'copied' };
    });
}

function runStep(step, worktree) {
    process.stdout.write(`\n==> ${step.label}\n`);
    const result = childProcess.spawnSync(step.command, {
        cwd: path.join(worktree, step.dir),
        shell: true,
        stdio: ['ignore', 'inherit', 'inherit'],
    });

    if (result.error) {
        throw new Error(
            `${step.label} could not start: ${result.error.message}`,
        );
    }

    if (result.status !== 0) {
        throw new Error(
            `${step.label} failed with exit code ${result.status}.`,
        );
    }
}

function assertNoLinksIntoMain(mainRoot, worktree) {
    const { findLinksIntoRepo } = require('./local-state/lib.cjs');
    const links = findLinksIntoRepo(mainRoot, [worktree]);

    if (links.length > 0) {
        const list = links
            .map(({ link, target }) => `  ${link} -> ${target}`)
            .join('\n');

        throw new Error(
            `The worktree has links into the main checkout. Run "npm run local-state:check -- --fix".\n${list}`,
        );
    }
}

function resolveRoots(env = process.env, cwd = process.cwd()) {
    const worktree = path.resolve(env.T3CODE_WORKTREE_PATH || cwd);
    const mainRoot = env.T3CODE_PROJECT_ROOT
        ? path.resolve(env.T3CODE_PROJECT_ROOT)
        : null;

    if (!mainRoot) {
        throw new Error(
            'T3CODE_PROJECT_ROOT is not set. Run this through the t3.json "Setup worktree" script.',
        );
    }

    return { mainRoot, worktree };
}

function main() {
    const { mainRoot, worktree } = resolveRoots();

    if (samePath(mainRoot, worktree)) {
        process.stdout.write(
            'This thread runs in the main checkout; nothing to set up.\n',
        );

        return;
    }

    process.stdout.write(
        `Setting up ${worktree}\nfrom main checkout ${mainRoot}\n\n`,
    );

    for (const { file, action } of copyEnvFiles({ mainRoot, worktree })) {
        process.stdout.write(`env ${file}: ${action}\n`);
    }

    const skipInstall = process.argv.includes('--env-only');

    if (!skipInstall) {
        for (const step of INSTALL_STEPS) {
            runStep(step, worktree);
        }
    }

    assertNoLinksIntoMain(mainRoot, worktree);
    process.stdout.write(
        '\nWorktree ready. Migrations were not run: this worktree shares the main database.\n',
    );
}

if (require.main === module) {
    try {
        main();
    } catch (error) {
        process.stderr.write(`\nWorktree setup failed: ${error.message}\n`);
        process.exit(1);
    }
}

module.exports = { ENV_FILES, copyEnvFiles, resolveRoots };
