'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { copyEnvFiles, resolveRoots } = require('./t3-setup-worktree.cjs');

function makeRoots() {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 't3-setup-'));
    const mainRoot = path.join(base, 'main');
    const worktree = path.join(base, 'worktree');

    fs.mkdirSync(path.join(mainRoot, 'apps', 'operations'), {
        recursive: true,
    });
    fs.mkdirSync(worktree, { recursive: true });

    return { base, mainRoot, worktree };
}

test('copies env files as real files, including nested ones', () => {
    const { mainRoot, worktree } = makeRoots();
    fs.writeFileSync(path.join(mainRoot, '.env'), 'ROOT=1');
    fs.writeFileSync(
        path.join(mainRoot, 'apps', 'operations', '.env'),
        'OPS=1',
    );

    const result = copyEnvFiles({
        mainRoot,
        worktree,
        files: ['.env', 'apps/operations/.env', 'apps/tracking/.env'],
    });

    assert.deepEqual(result, [
        { file: '.env', action: 'copied' },
        { file: 'apps/operations/.env', action: 'copied' },
        { file: 'apps/tracking/.env', action: 'missing-in-main' },
    ]);
    const copied = path.join(worktree, 'apps', 'operations', '.env');
    assert.equal(fs.readFileSync(copied, 'utf8'), 'OPS=1');
    assert.equal(fs.lstatSync(copied).isSymbolicLink(), false);
});

test('keeps an existing real env file in the worktree', () => {
    const { mainRoot, worktree } = makeRoots();
    fs.writeFileSync(path.join(mainRoot, '.env'), 'MAIN');
    fs.writeFileSync(path.join(worktree, '.env'), 'WORKTREE');

    const result = copyEnvFiles({ mainRoot, worktree, files: ['.env'] });

    assert.deepEqual(result, [{ file: '.env', action: 'kept-existing' }]);
    assert.equal(
        fs.readFileSync(path.join(worktree, '.env'), 'utf8'),
        'WORKTREE',
    );
});

test('replaces a link with a copy and leaves the main file intact', (t) => {
    const { mainRoot, worktree } = makeRoots();
    const source = path.join(mainRoot, '.env');
    fs.writeFileSync(source, 'MAIN');

    try {
        fs.symlinkSync(source, path.join(worktree, '.env'), 'file');
    } catch (error) {
        t.skip(`symlinks unavailable here (${error.code})`);

        return;
    }

    const result = copyEnvFiles({ mainRoot, worktree, files: ['.env'] });

    assert.deepEqual(result, [{ file: '.env', action: 'replaced-link' }]);
    assert.equal(
        fs.lstatSync(path.join(worktree, '.env')).isSymbolicLink(),
        false,
    );
    assert.equal(fs.readFileSync(source, 'utf8'), 'MAIN');
});

test('refuses to run when the worktree is the main checkout', () => {
    const { mainRoot } = makeRoots();

    assert.throws(
        () => copyEnvFiles({ mainRoot, worktree: mainRoot, files: ['.env'] }),
        /main checkout/,
    );
});

test('requires T3CODE_PROJECT_ROOT and defaults the worktree to the cwd', () => {
    assert.throws(() => resolveRoots({}, '/tmp/wt'), /T3CODE_PROJECT_ROOT/);

    const roots = resolveRoots({ T3CODE_PROJECT_ROOT: '/repo' }, '/tmp/wt');
    assert.equal(roots.mainRoot, path.resolve('/repo'));
    assert.equal(roots.worktree, path.resolve('/tmp/wt'));
});
