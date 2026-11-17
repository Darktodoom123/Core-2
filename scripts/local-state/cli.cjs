#!/usr/bin/env node
'use strict';

/**
 * Back up and restore gitignored local files (.env, storage uploads, local agent docs).
 *
 *   node scripts/local-state/cli.cjs backup [--reason <text>] [--quiet]
 *   node scripts/local-state/cli.cjs list
 *   node scripts/local-state/cli.cjs restore [--snapshot <id>|latest] [--only <path-prefix>] [--apply] [--overwrite]
 *   node scripts/local-state/cli.cjs check [--fix]
 *   node scripts/local-state/cli.cjs install-hook
 *
 * Without --snapshot, restore uses the newest saved version of every file across all
 * snapshots, so files lost before the latest snapshot are still found.
 *
 * Common options: --repo <path> (defaults to the main checkout), --state-dir <path>
 * (defaults to ~/.core2-local-state or CORE2_LOCAL_STATE_DIR).
 */

const path = require('node:path');
const lib = require('./lib.cjs');

const warn = (message) => console.error(`local-state: warning: ${message}`);

function parseArgs(argv) {
    const [command, ...rest] = argv;
    const options = { _: command };

    for (let i = 0; i < rest.length; i += 1) {
        const arg = rest[i];

        if (!arg.startsWith('--')) {
            throw new Error(`Unexpected argument: ${arg}`);
        }

        const next = rest[i + 1];

        if (next === undefined || next.startsWith('--')) {
            options[arg.slice(2)] = true;
        } else {
            options[arg.slice(2)] = next;
            i += 1;
        }
    }

    return options;
}

function describeFiles(label, files) {
    if (files.length === 0) {
        return;
    }

    console.log(`${label} (${files.length}):`);

    for (const file of files) {
        console.log(`  ${file.path}${file.snapshot ? `  [from ${file.snapshot}]` : ''}`);
    }
}

function runBackup(repo, stateDir, options) {
    const result = lib.backup({ repo, stateDir, reason: options.reason || 'manual', warn });

    if (!options.quiet || result.status === 'busy') {
        const detail = result.status === 'busy' ? 'another backup is running' : `${result.files} files, snapshot ${result.id}`;

        console.log(`local-state backup: ${result.status} (${detail})`);
    }
}

function runList(stateDir) {
    const snapshots = lib.listSnapshots(stateDir, warn);

    if (snapshots.length === 0) {
        console.log(`No snapshots in ${stateDir}.`);
    }

    for (const s of snapshots) {
        console.log(`${s.id}  ${String(s.files.length).padStart(5)} files  ${s.reason}`);
    }
}

function runRestore(repo, stateDir, options) {
    const snapshot = options.snapshot ? lib.loadSnapshot(stateDir, options.snapshot) : lib.latestVersions(stateDir, repo);

    if (snapshot.files.length === 0) {
        throw new Error(`No snapshots of ${repo} in ${stateDir}.`);
    }

    const plan = lib.planRestore({ repo, snapshot, only: options.only });

    console.log(`Snapshot ${snapshot.id} (${snapshot.reason}) compared with ${repo}:`);
    describeFiles('Missing from the checkout', plan.missing);
    describeFiles('Different in the checkout', plan.changed);
    console.log(`Unchanged: ${plan.same}`);

    if (!options.apply) {
        console.log('\nDry run. Add --apply to restore missing files, or --apply --overwrite to also replace different ones.');

        return;
    }

    const count = lib.applyRestore({ repo, stateDir, plan, overwrite: Boolean(options.overwrite) });

    console.log(`Restored ${count} file(s).`);
}

function runCheck(repo, options) {
    const links = lib.findLinksIntoRepo(repo);

    if (links.length === 0) {
        console.log('No worktree links point into the main checkout.');

        return 0;
    }

    console.log('Links inside other worktrees that point into the main checkout (or a folder containing it):');

    for (const { link, target } of links) {
        console.log(`  ${link} -> ${target}`);
    }

    if (!options.fix) {
        console.log('\nDeleting those worktrees recursively would delete the targets. Run with --fix to remove only the links.');

        return 1;
    }

    for (const { link } of links) {
        lib.removeLink(link);
    }

    console.log(`Removed ${links.length} link(s); their targets were not touched.`);

    return 0;
}

function main() {
    const options = parseArgs(process.argv.slice(2));
    const repo = path.resolve(options.repo || lib.resolveMainCheckout(process.cwd()));
    const stateDir = path.resolve(options['state-dir'] || lib.defaultStateDir());

    switch (options._) {
        case 'backup':
            return runBackup(repo, stateDir, options);
        case 'list':
            return runList(stateDir);
        case 'restore':
            return runRestore(repo, stateDir, options);
        case 'check':
            process.exitCode = runCheck(repo, options);

            return undefined;
        case 'install-hook':
            return console.log(`Installed snapshot step in ${lib.installHook(repo)}`);
        default:
            console.error('Usage: cli.cjs <backup|list|restore|check|install-hook> [options]');
            process.exitCode = 2;

            return undefined;
    }
}

try {
    main();
} catch (error) {
    console.error(`local-state: ${error.message}`);
    process.exitCode = 1;
}
