import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
    MAX_LIMIT,
    MAX_STDOUT_BYTES,
    resolveCatalogueRoot,
    runCli,
} from './query.mjs';

function writeFile(filePath, content = '') {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, 'utf8');
}

function createSyntheticCatalogue(t) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-catalogue-test-'));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

    const cat = path.join(tmp, 'ui-catalogue');

    // Create sample media files (simulating a sparse no-video clone: posters exist, mp4 does not!)
    writeFile(path.join(cat, 'media/designs/D1/poster.webp'), 'webp-1');
    writeFile(path.join(cat, 'media/designs/D2/site.webp'), 'webp-2');
    writeFile(path.join(cat, 'media/designs/D4/only-video.mp4'), 'mp4-4');
    writeFile(path.join(cat, 'media/apps/A1/screen-05-lg.webp'), 'web-lg');
    writeFile(path.join(cat, 'media/apps/A1/screen-25-sm.webp'), 'web-sm');
    writeFile(path.join(cat, 'media/apps/A2/screen-30-sm.webp'), 'mob-sm');

    const designs = [
        {
            id: 'D1',
            title: 'Light Mode Table Filter',
            description: 'Dense operational table with inline filters and clear column hierarchy.',
            section: 'UI Elements',
            category: 'Lists and Tables',
            type: 'video',
            creator: { name: 'Jane Doe', url: 'https://example.com/jane' },
            source_url: 'https://example.com/jane/post-1',
            tags: ['Light mode', 'Saas', 'Tables', 'Web'],
            media: { file: 'media/designs/D1/clip.mp4', poster: 'media/designs/D1/poster.webp' },
        },
        {
            id: 'D2',
            title: 'Neon Marketing Site Hero',
            description: 'Flashy dark marketing landing page.',
            section: 'Sites',
            category: 'AI',
            type: 'image',
            creator: { name: 'Studio X', url: 'https://example.com/x' },
            source_url: 'https://example.com/x/post-2',
            tags: ['Dark mode', 'Saas', 'Web'],
            media: { file: 'media/designs/D2/site.webp', poster: null },
        },
        {
            id: 'D3',
            title: 'Missing Poster Design',
            description: 'Sparse missing file should be skipped by default.',
            section: 'UI Elements',
            category: 'Buttons',
            type: 'video',
            creator: { name: 'Ghost', url: null },
            source_url: null,
            tags: ['Light mode', 'Web'],
            media: { file: 'media/designs/D3/clip.mp4', poster: 'media/designs/D3/missing.webp' },
        },
        {
            id: 'D4',
            title: 'Posterless Video Element',
            description: 'Video without poster must never leak mp4 as preview_file.',
            section: 'Apps & Screenshots',
            category: 'Business and SaaS',
            type: 'video',
            creator: { name: 'Vid Maker', url: 'https://example.com/vid' },
            source_url: 'https://example.com/vid/4',
            tags: ['iOS', 'Saas'],
            media: { file: 'media/designs/D4/only-video.mp4', poster: null },
        },
    ];

    // Add 35 extra valid records to test limit clamp & 16 KB stdout cap.
    for (let i = 5; i <= 40; i += 1) {
        writeFile(path.join(cat, `media/designs/D${i}/poster.webp`), `w${i}`);
        designs.push({
            id: `D${i}`,
            title: `Bulk Component Row ${i} ${'LongTitleSegment '.repeat(4)}`,
            description: `Description for component ${i} ${'detail '.repeat(30)}`,
            section: 'UI Elements',
            category: 'Cards',
            type: 'image',
            creator: { name: `Creator ${i}`, url: `https://example.com/c${i}` },
            source_url: `https://example.com/post/${i}`,
            tags: ['Bulk', 'Light mode', 'Web', 'Tag4', 'Tag5', 'Tag6', 'Tag7'],
            media: { file: `media/designs/D${i}/poster.webp`, poster: null },
        });
    }

    writeFile(
        path.join(cat, 'data/designs.jsonl'),
        designs.map((d) => JSON.stringify(d)).join('\n') + '\n',
    );

    const apps = [
        {
            id: 'A1',
            slug: 'linear-web',
            name: 'Linear',
            platform: 'web',
            screen_count: 30,
            screen_topics: ['issues', 'table filter'],
            pixlpin_url: 'https://pixlpin.com/apps/linear',
            screens: [{ file: 'ignored-by-header-parser', position: 1, caption: 'ignored' }],
        },
        {
            id: 'A2',
            slug: 'field-app',
            name: 'FieldApp',
            platform: 'mobile',
            screen_count: 40,
            screen_topics: ['bottom sheet', 'inspection'],
            pixlpin_url: 'https://pixlpin.com/apps/field-app',
            screens: [],
        },
    ];
    writeFile(path.join(cat, 'data/apps.jsonl'), apps.map((a) => JSON.stringify(a)).join('\n') + '\n');

    const screens = [
        {
            app_id: 'A1',
            app: 'Linear',
            file: 'media/apps/A1/screen-05-lg.webp',
            position: 5,
            caption: 'Dense issue table with inline filter pills.',
        },
        {
            app_id: 'A1',
            app: 'Linear',
            file: 'media/apps/A1/screen-25-sm.webp',
            position: 25,
            caption: 'Low-res 480px issue filter view.',
        },
        {
            app_id: 'A1',
            app: 'Linear',
            file: 'media/apps/A1/screen-09-missing.webp',
            position: 9,
            caption: 'Missing screen file filter view.',
        },
        {
            app_id: 'A2',
            app: 'FieldApp',
            file: 'media/apps/A2/screen-30-sm.webp',
            position: 30,
            caption: 'Mobile bottom sheet filter drawer.',
        },
    ];
    writeFile(
        path.join(cat, 'data/screens.jsonl'),
        screens.map((s) => JSON.stringify(s)).join('\n') + '\n',
    );

    writeFile(
        path.join(cat, 'data/taxonomy.json'),
        JSON.stringify({
            'UI Elements': { total: 1644, categories: { 'Lists and Tables': 34, Cards: 232 } },
            Sites: { total: 2129, categories: { AI: 394 } },
        }),
    );

    writeFile(
        path.join(cat, 'data/tags.json'),
        JSON.stringify({
            Web: { count: 3601, ids: ['D1'] },
            'Light mode': { count: 2928, ids: ['D1'] },
            Saas: { count: 900, ids: ['D1', 'D2'] },
        }),
    );

    return { tmp, cat };
}

test('returns exit code 2 (UNAVAILABLE) when ui-catalogue is missing', async (t) => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-cat-missing-'));
    t.after(() => fs.rmSync(empty, { recursive: true, force: true }));

    const res = await runCli(['designs', '-q', 'table'], {
        cwd: empty,
        env: {},
        homeDir: empty,
    });
    assert.equal(res.exitCode, 2);
    assert.match(res.stderr, /UNAVAILABLE/);
});

test('requires a filter on designs/screens/apps unless --all is passed', async (t) => {
    const { cat } = createSyntheticCatalogue(t);
    const res = await runCli(['designs', '--root', cat]);
    assert.equal(res.exitCode, 1);
    assert.match(res.stderr, /Provide at least one filter/);
});

test('enforces Core-2 default sections, case-insensitive tags, poster-only, and sparse-clone safety', async (t) => {
    const { cat } = createSyntheticCatalogue(t);

    // Default excludes Sites (D2), skips missing poster (D3), skips posterless video (D4)
    const res = await runCli(['designs', '--tag', 'saas', '--root', cat, '--json']);
    assert.equal(res.exitCode, 0);
    const data = JSON.parse(res.stdout);
    assert.deepEqual(
        data.items.map((x) => x.id),
        ['D1'],
    );
    assert.match(data.items[0].preview_file, /D1\/poster\.webp$/);
    assert.equal(data.items[0].creator, 'Jane Doe');
    assert.equal(data.items[0].source_url, 'https://example.com/jane/post-1');

    // --all-sections includes Sites (D2)
    const allSec = await runCli(['designs', '--tag', 'SAAS', '--all-sections', '--root', cat, '--json']);
    assert.equal(allSec.exitCode, 0);
    const allData = JSON.parse(allSec.stdout);
    assert.deepEqual(
        allData.items.map((x) => x.id),
        ['D1', 'D2'],
    );

    // Posterless video (D4) never leaks .mp4 into preview_file even with --include-video
    const withVid = await runCli([
        'designs',
        '-q',
        'posterless',
        '--include-video',
        '--root',
        cat,
        '--json',
    ]);
    assert.equal(withVid.exitCode, 0);
    const vidData = JSON.parse(withVid.stdout);
    assert.equal(vidData.items.length, 1);
    assert.equal(vidData.items[0].id, 'D4');
    assert.equal(vidData.items[0].preview_file, null);
    assert.equal(vidData.items[0].video_only, true);
    assert.match(vidData.items[0].video_file, /D4\/only-video\.mp4$/);
});

test('screens joins apps.jsonl for platform and defaults web screens to position <= 20', async (t) => {
    const { cat } = createSyntheticCatalogue(t);

    // Web defaults to position <= 20 and skips missing screen (#9)
    const webDefault = await runCli(['screens', '--platform', 'web', '-q', 'filter', '--root', cat, '--json']);
    assert.equal(webDefault.exitCode, 0);
    const webData = JSON.parse(webDefault.stdout);
    assert.deepEqual(
        webData.items.map((x) => x.position),
        [5],
    );
    assert.equal(webData.items[0].resolution, 'lg');

    // --include-low-res unlocks web position 25
    const webAll = await runCli([
        'screens',
        '--platform',
        'web',
        '-q',
        'filter',
        '--include-low-res',
        '--root',
        cat,
        '--json',
    ]);
    assert.equal(webAll.exitCode, 0);
    assert.deepEqual(
        JSON.parse(webAll.stdout).items.map((x) => x.position),
        [5, 25],
    );

    // Mobile allows >20 by default, and --full-res restricts it
    const mobDefault = await runCli(['screens', '--platform', 'mobile', '-q', 'filter', '--root', cat, '--json']);
    assert.equal(JSON.parse(mobDefault.stdout).items.length, 1);
    assert.equal(JSON.parse(mobDefault.stdout).items[0].position, 30);

    const mobFull = await runCli([
        'screens',
        '--platform',
        'mobile',
        '-q',
        'filter',
        '--full-res',
        '--root',
        cat,
        '--json',
    ]);
    assert.equal(JSON.parse(mobFull.stdout).items.length, 0);
});

test('clamps --limit to MAX_LIMIT (25) and enforces 16 KB stdout cap', async (t) => {
    const { cat } = createSyntheticCatalogue(t);

    const jsonRes = await runCli(['designs', '--tag', 'bulk', '--limit', '999', '--root', cat, '--json']);
    assert.equal(jsonRes.exitCode, 0);
    assert.ok(Buffer.byteLength(jsonRes.stdout, 'utf8') <= MAX_STDOUT_BYTES);
    const parsed = JSON.parse(jsonRes.stdout);
    assert.ok(parsed.items.length <= MAX_LIMIT);
    assert.ok(parsed.items[0].tags.length <= 6);

    const textRes = await runCli(['designs', '--tag', 'bulk', '--limit', '999', '--root', cat]);
    assert.equal(textRes.exitCode, 0);
    assert.ok(Buffer.byteLength(textRes.stdout, 'utf8') <= MAX_STDOUT_BYTES);
});

test('resolves ui-catalogue from linked git worktree via .git file and relative commondir', (t) => {
    const { tmp, cat } = createSyntheticCatalogue(t);

    // Main repo at <tmp>/Core-2 with .git/worktrees/feat-ui/commondir -> ../..
    const mainRepo = path.join(tmp, 'Core-2');
    const wtGitDir = path.join(mainRepo, '.git', 'worktrees', 'feat-ui');
    writeFile(path.join(wtGitDir, 'commondir'), '../..\n');

    // Linked worktree located in an unrelated folder <tmp>/nested/worktrees/feat-ui
    const linkedWt = path.join(tmp, 'nested', 'worktrees', 'feat-ui');
    writeFile(path.join(linkedWt, '.git'), `gitdir: ${wtGitDir.replace(/\\/g, '/')}\n`);
    const subDir = path.join(linkedWt, 'apps', 'operations');
    fs.mkdirSync(subDir, { recursive: true });

    const found = resolveCatalogueRoot({ cwd: subDir, env: {}, homeDir: path.join(tmp, 'no-home') });
    assert.equal(found, path.resolve(cat));
});

test('stops contiguously on 16 KB text cap with accurate header count and rejects stray args', async (t) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-cat-cap-'));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const cat = path.join(tmp, 'ui-catalogue');

    const designs = [];
    for (let i = 1; i <= 25; i += 1) {
        const mediaPath = `media/designs/ITEM_${String(i).padStart(2, '0')}/poster.webp`;
        writeFile(path.join(cat, mediaPath), 'x');
        // Make items 1..23 long and items 24..25 very short to ensure loop breaks instead of skipping gaps
        const pad = i <= 23 ? 'LongSegment_'.repeat(30) : 'S';
        designs.push({
            id: `ITEM_${String(i).padStart(2, '0')}`,
            title: `${pad} ${i}`,
            description: i <= 23 ? 'd'.repeat(140) : 'short',
            section: 'UI Elements',
            category: 'Cards',
            type: 'image',
            creator: { name: 'Tester', url: 'https://example.com/t' },
            source_url: `https://example.com/${i}`,
            tags: ['CapTest', 'Web'],
            media: { file: mediaPath, poster: null },
        });
    }
    writeFile(path.join(cat, 'data/designs.jsonl'), designs.map((d) => JSON.stringify(d)).join('\n') + '\n');

    const res = await runCli(['designs', '--tag', 'captest', '--limit', '25', '--root', cat]);
    assert.equal(res.exitCode, 0);
    assert.ok(Buffer.byteLength(res.stdout, 'utf8') <= MAX_STDOUT_BYTES);
    assert.match(res.stdout, /# truncated at 16 KB stdout cap/);

    const itemIndices = [...res.stdout.matchAll(/^\[(\d+)\] /gm)].map((m) => Number(m[1]));
    assert.ok(itemIndices.length < 25, 'Expected cap to trigger');
    // Indices must be strictly contiguous 1..N with no skipped gap
    assert.deepEqual(
        itemIndices,
        Array.from({ length: itemIndices.length }, (_, k) => k + 1),
    );
    assert.match(res.stdout, new RegExp(`^# designs: ${itemIndices.length} shown \\(more available\\)`));

    // Missing sibling index files return clean exit 2 instead of ENOENT crash
    for (const cmd of [['screens', '--all'], ['taxonomy'], ['tags']]) {
        const miss = await runCli([...cmd, '--root', cat, '--json']);
        assert.equal(miss.exitCode, 2);
        assert.equal(JSON.parse(miss.stdout).error, 'UNAVAILABLE');
    }

    // Stray positional argument (e.g., unquoted multi-word tag) fails cleanly in JSON mode too
    const stray = await runCli(['designs', '--tag', 'Light', 'mode', '--root', cat, '--json']);
    assert.equal(stray.exitCode, 1);
    assert.equal(JSON.parse(stray.stdout).error, 'UNEXPECTED_ARGS');
});

test('screens rejects non-numeric position under full-res mode', async (t) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-cat-nan-'));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const cat = path.join(tmp, 'ui-catalogue');

    writeFile(path.join(cat, 'data/designs.jsonl'), '');
    writeFile(
        path.join(cat, 'data/apps.jsonl'),
        JSON.stringify({ id: 'A1', slug: 'app1', name: 'App1', platform: 'web', screen_count: 1, screens: [] }) + '\n',
    );
    writeFile(path.join(cat, 'media/apps/A1/s.webp'), 'x');
    writeFile(
        path.join(cat, 'data/screens.jsonl'),
        JSON.stringify({ app_id: 'A1', app: 'App1', file: 'media/apps/A1/s.webp', position: 'bad', caption: 'filter' }) + '\n',
    );

    const res = await runCli(['screens', '--platform', 'web', '-q', 'filter', '--root', cat, '--json']);
    assert.equal(res.exitCode, 0);
    assert.equal(JSON.parse(res.stdout).items.length, 0);
});

test('conditional live smoke test against sibling ui-catalogue', async (t) => {
    const liveRoot = resolveCatalogueRoot({ cwd: process.cwd(), env: process.env });
    if (!liveRoot) {
        t.skip('Local ui-catalogue not present on this machine');
        return;
    }

    const t0 = performance.now();
    const designsRes = await runCli(['designs', '-q', 'table', '--tag', 'light mode', '--json']);
    const elapsedDesigns = performance.now() - t0;
    assert.equal(designsRes.exitCode, 0);
    const designs = JSON.parse(designsRes.stdout);
    assert.ok(designs.items.length > 0, 'Expected live designs hits');
    assert.ok(fs.existsSync(designs.items[0].preview_file), 'Expected resolved poster to exist on disk');
    assert.ok(elapsedDesigns < 2000, `Live designs query took ${elapsedDesigns.toFixed(0)}ms`);

    const screensRes = await runCli(['screens', '--platform', 'web', '-q', 'filter', '--json']);
    assert.equal(screensRes.exitCode, 0);
    const screens = JSON.parse(screensRes.stdout);
    assert.ok(screens.items.length > 0, 'Expected live web screen hits');
    assert.ok(screens.items.every((s) => s.platform === 'web' && s.position <= 20));
    assert.ok(fs.existsSync(screens.items[0].preview_file), 'Expected resolved screen to exist on disk');

    const taxRes = await runCli(['taxonomy', '--json']);
    assert.equal(taxRes.exitCode, 0);
    assert.ok(JSON.parse(taxRes.stdout).items.length >= 4);
});
