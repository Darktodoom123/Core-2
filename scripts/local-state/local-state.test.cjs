'use strict';

// Run with: node --test scripts/local-state/
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const lib = require('./lib.cjs');

function makeRepo() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'core2-local-state-'));
    const repo = path.join(root, 'repo');
    const stateDir = path.join(root, 'state');
    fs.mkdirSync(repo);
    execFileSync('git', ['init', '-q'], { cwd: repo });
    const write = (rel, content) => {
        fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
        fs.writeFileSync(path.join(repo, rel), content);
    };
    write('.gitignore', '.env\nnode_modules/\nstorage/app/\napps/operations/storage/framework/\nAGENTS.md\n');
    write('tracked.txt', 'tracked');
    write('.env', 'APP_KEY=base64:secret\n');
    write('AGENTS.md', '# local agent notes\n');
    write('storage/app/private/attachments/a.pdf', 'pdf-bytes');
    write('node_modules/pkg/index.js', 'regenerable');
    write('apps/operations/storage/framework/cache.php', 'regenerable');
    execFileSync('git', ['add', '.'], { cwd: repo });

    return { root, repo, stateDir };
}

test('backs up only local files that cannot be regenerated', () => {
    const { repo } = makeRepo();
    const paths = lib.collectLocalFiles(repo).files.map((f) => f.path);
    assert.deepEqual(paths, ['.env', 'AGENTS.md', 'storage/app/private/attachments/a.pdf']);
});

test('restores deleted ignored files and skips unchanged snapshots', () => {
    const { repo, stateDir } = makeRepo();
    const first = lib.backup({ repo, stateDir, reason: 'test' });
    assert.equal(first.status, 'created');
    assert.equal(lib.backup({ repo, stateDir, reason: 'test' }).status, 'unchanged');

    fs.rmSync(path.join(repo, '.env'));
    fs.rmSync(path.join(repo, 'storage'), { recursive: true });

    const snapshot = lib.loadSnapshot(stateDir, 'latest');
    const plan = lib.planRestore({ repo, snapshot });
    assert.deepEqual(plan.missing.map((f) => f.path).sort(), ['.env', 'storage/app/private/attachments/a.pdf']);
    assert.equal(lib.applyRestore({ repo, stateDir, plan }), 2);
    assert.equal(fs.readFileSync(path.join(repo, '.env'), 'utf8'), 'APP_KEY=base64:secret\n');
});

test('restore keeps changed files unless overwrite is requested, and snapshots them first', () => {
    const { repo, stateDir } = makeRepo();
    lib.backup({ repo, stateDir, reason: 'test', now: new Date(2026, 0, 1) });
    fs.writeFileSync(path.join(repo, '.env'), 'APP_KEY=changed\n');

    const snapshot = lib.loadSnapshot(stateDir, 'latest');
    const plan = lib.planRestore({ repo, snapshot });
    assert.equal(lib.applyRestore({ repo, stateDir, plan }), 0);
    assert.equal(fs.readFileSync(path.join(repo, '.env'), 'utf8'), 'APP_KEY=changed\n');

    assert.equal(lib.applyRestore({ repo, stateDir, plan, overwrite: true }), 1);
    assert.equal(fs.readFileSync(path.join(repo, '.env'), 'utf8'), 'APP_KEY=base64:secret\n');
    const reasons = lib.listSnapshots(stateDir).map((s) => s.reason);
    assert.ok(reasons.includes('before-restore-overwrite'));
});

test('finds worktree junctions into the checkout and removes only the link', () => {
    const { root, repo } = makeRepo();
    const worktree = path.join(root, 'worktree');
    fs.mkdirSync(worktree);
    const link = path.join(worktree, 'storage');
    fs.symlinkSync(path.join(repo, 'storage'), link, 'junction');

    const found = lib.findLinksIntoRepo(repo, [worktree]);
    assert.equal(found.length, 1);
    lib.removeLink(found[0].link);

    assert.equal(fs.existsSync(link), false);
    assert.equal(fs.existsSync(path.join(repo, 'storage/app/private/attachments/a.pdf')), true);
});

test('never follows links when collecting or restoring', () => {
    const { root, repo, stateDir } = makeRepo();
    const outside = path.join(root, 'outside');
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'x.txt'), 'outside');
    fs.writeFileSync(path.join(repo, '.gitignore'), `${fs.readFileSync(path.join(repo, '.gitignore'), 'utf8')}linked/\n`);
    fs.symlinkSync(outside, path.join(repo, 'linked'), 'junction');

    const collected = lib.collectLocalFiles(repo);
    assert.ok(!collected.files.some((f) => f.path.startsWith('linked')));

    lib.backup({ repo, stateDir, reason: 'test' });
    fs.rmSync(path.join(repo, 'storage'), { recursive: true });
    fs.symlinkSync(outside, path.join(repo, 'storage'), 'junction');
    const plan = lib.planRestore({ repo, snapshot: lib.loadSnapshot(stateDir, 'latest') });
    assert.throws(() => lib.applyRestore({ repo, stateDir, plan }), /is a link/);
});

test('installs the hook block once at the top and keeps existing hook content', () => {
    const { repo } = makeRepo();
    const hook = path.join(repo, '.git', 'hooks', 'post-checkout');
    fs.writeFileSync(hook, '#!/bin/sh\necho existing\n');
    lib.installHook(repo);
    lib.installHook(repo);
    const content = fs.readFileSync(hook, 'utf8');
    assert.equal(content.match(/core2-local-state-start/g).length, 1);
    assert.ok(content.startsWith('#!/bin/sh\n# core2-local-state-start'));
    assert.ok(content.includes('echo existing'));
});

test('restores files lost before the latest snapshot, and pruning keeps their last copy', () => {
    const { repo, stateDir } = makeRepo();
    const warnings = [];

    lib.backup({ repo, stateDir, reason: 'before wipe', now: new Date(Date.UTC(2026, 0, 1)) });
    fs.rmSync(path.join(repo, '.env'));
    fs.rmSync(path.join(repo, 'storage'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'AGENTS.md'), 'v2');

    for (let i = 0; i < 6; i += 1) {
        fs.writeFileSync(path.join(repo, 'AGENTS.md'), `v${i + 3}`);
        lib.backup({ repo, stateDir, reason: 'after wipe', keep: 2, now: new Date(Date.UTC(2026, 0, 2 + i)), warn: (m) => warnings.push(m) });
    }

    assert.ok(lib.listSnapshots(stateDir).some((s) => s.reason === 'before wipe'), 'oldest holder of .env was pruned');
    const plan = lib.planRestore({ repo, snapshot: lib.latestVersions(stateDir, repo) });

    assert.deepEqual(plan.missing.map((f) => f.path).sort(), ['.env', 'storage/app/private/attachments/a.pdf']);
    assert.equal(lib.applyRestore({ repo, stateDir, plan }), 2);
    assert.equal(fs.readFileSync(path.join(repo, '.env'), 'utf8'), 'APP_KEY=base64:secret\n');
});

test('ignores tampered manifests that point outside the checkout', () => {
    const { repo, stateDir } = makeRepo();

    lib.backup({ repo, stateDir, reason: 'test' });
    const [snapshot] = lib.listSnapshots(stateDir);
    const file = path.join(stateDir, 'snapshots', `${snapshot.id}.json`);
    const tampered = { ...snapshot, files: [...snapshot.files, { ...snapshot.files[0], path: '../escape.txt' }] };

    fs.writeFileSync(file, JSON.stringify(tampered));
    assert.equal(lib.listSnapshots(stateDir).length, 0);
});

test('refuses to overwrite a file that is itself a link', () => {
    const { root, repo, stateDir } = makeRepo();
    const outside = path.join(root, 'outside.env');

    lib.backup({ repo, stateDir, reason: 'test' });
    fs.writeFileSync(outside, 'keep me');
    fs.rmSync(path.join(repo, '.env'));

    try {
        fs.symlinkSync(outside, path.join(repo, '.env'), 'file');
    } catch {
        return; // File symlinks need Developer Mode on Windows; the junction test covers folders.
    }

    const plan = lib.planRestore({ repo, snapshot: lib.loadSnapshot(stateDir, 'latest') });

    assert.throws(() => lib.applyRestore({ repo, stateDir, plan, overwrite: true }), /is a link/);
    assert.equal(fs.readFileSync(outside, 'utf8'), 'keep me');
});

test('refuses to add sh code to a hook written in another language', () => {
    const { repo } = makeRepo();
    const hook = path.join(repo, '.git', 'hooks', 'post-checkout');

    fs.writeFileSync(hook, '#!/usr/bin/env node\nconsole.log(1)\n');
    assert.throws(() => lib.installHook(repo), /not a sh\/bash script/);
    assert.equal(fs.readFileSync(hook, 'utf8'), '#!/usr/bin/env node\nconsole.log(1)\n');
});

test('ignores GIT_DIR and GIT_INDEX_FILE set by a running hook', () => {
    const { root, repo, stateDir } = makeRepo();
    const other = path.join(root, 'other');

    fs.mkdirSync(other);
    execFileSync('git', ['init', '-q'], { cwd: other });
    const saved = { dir: process.env.GIT_DIR, index: process.env.GIT_INDEX_FILE };

    process.env.GIT_DIR = path.join(other, '.git');
    process.env.GIT_INDEX_FILE = path.join(other, '.git', 'index');

    try {
        assert.equal(lib.backup({ repo, stateDir, reason: 'hook env' }).files, 3);
    } finally {
        for (const [key, value] of [['GIT_DIR', saved.dir], ['GIT_INDEX_FILE', saved.index]]) {
            if (value === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = value;
            }
        }
    }
});
