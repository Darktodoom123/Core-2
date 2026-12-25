#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const DEFAULT_CORE2_SECTIONS = ['UI Elements', 'Apps & Screenshots'];
export const MAX_STDOUT_BYTES = 16 * 1024;
export const DEFAULT_LIMIT = 6;
export const MAX_LIMIT = 25;
export const DEFAULT_TAGS_LIMIT = 25;
export const MAX_TAGS_LIMIT = 50;
export const WEB_FULL_RES_MAX_POSITION = 20;

const IMAGE_EXT_RE = /\.(webp|png|jpe?g|gif|avif)$/i;
const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v)$/i;
const WEB_DESIGN_TAGS = new Set(['web', 'desktop']);
const MOBILE_DESIGN_TAGS = new Set(['ios', 'android', 'mobile', 'mobile first', 'mobile web']);

function toPosixPath(p) {
    return p.replace(/\\/g, '/');
}

function truncateText(text, maxLen = 140) {
    if (!text) return '';
    const singleLine = String(text).replace(/\s+/g, ' ').trim();
    if (singleLine.length <= maxLen) return singleLine;
    return `${singleLine.slice(0, maxLen - 1).trimEnd()}…`;
}

function hasCatalogueIndex(dir) {
    if (!dir) return false;
    try {
        return fs.existsSync(path.join(dir, 'data', 'designs.jsonl'));
    } catch {
        return false;
    }
}

function resolveInsideRoot(root, relPath) {
    if (!relPath || typeof relPath !== 'string') return null;
    const resolvedRoot = path.resolve(root);
    const candidate = path.resolve(resolvedRoot, relPath);
    const rel = path.relative(resolvedRoot, candidate);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
    return candidate;
}

/**
 * Zero-subprocess cross-worktree discovery of the local ui-catalogue repo.
 * Order: --root -> UI_CATALOGUE_DIR -> <repo-or-worktree>/../ui-catalogue
 * -> <main-checkout-via-.git-file-and-commondir>/../ui-catalogue -> ~/Desktop/ui-catalogue
 */
export function resolveCatalogueRoot({
    rootFlag = '',
    env = process.env,
    cwd = process.cwd(),
    homeDir = os.homedir(),
} = {}) {
    const candidates = [];
    const seen = new Set();

    const addCandidate = (dir) => {
        if (!dir) return;
        const resolved = path.resolve(dir);
        const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
        if (seen.has(key)) return;
        seen.add(key);
        candidates.push(resolved);
    };

    if (rootFlag) {
        addCandidate(rootFlag);
        return hasCatalogueIndex(candidates[0]) ? candidates[0] : null;
    }

    if (env?.UI_CATALOGUE_DIR) {
        addCandidate(env.UI_CATALOGUE_DIR);
    }

    // Walk up from cwd to find .git (directory or linked worktree file).
    let dir = path.resolve(cwd);
    let foundGit = false;
    while (true) {
        const dotGit = path.join(dir, '.git');
        let stat = null;
        try {
            stat = fs.lstatSync(dotGit);
        } catch {
            stat = null;
        }

        if (stat) {
            foundGit = true;
            addCandidate(path.resolve(dir, '..', 'ui-catalogue'));

            if (stat.isFile()) {
                try {
                    const content = fs.readFileSync(dotGit, 'utf8');
                    const match = content.match(/^gitdir:\s*(.+)$/m);
                    if (match) {
                        const rawGitDir = match[1].trim();
                        const gitDir = path.resolve(dir, rawGitDir);
                        let commonDir = null;
                        const commonDirFile = path.join(gitDir, 'commondir');
                        if (fs.existsSync(commonDirFile)) {
                            const rawCommon = fs.readFileSync(commonDirFile, 'utf8').trim();
                            if (rawCommon) {
                                commonDir = path.resolve(gitDir, rawCommon);
                            }
                        }
                        if (!commonDir) {
                            commonDir = path.resolve(gitDir, '..', '..');
                        }
                        const mainCheckout =
                            path.basename(commonDir).toLowerCase() === '.git'
                                ? path.dirname(commonDir)
                                : commonDir;
                        addCandidate(path.resolve(mainCheckout, '..', 'ui-catalogue'));
                    }
                } catch {
                    // Ignore malformed .git file and continue fallback chain.
                }
            }
            break;
        }

        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
    }

    if (!foundGit) {
        addCandidate(path.resolve(cwd, '..', 'ui-catalogue'));
    }

    if (homeDir) {
        addCandidate(path.join(homeDir, 'Desktop', 'ui-catalogue'));
    }

    for (const candidate of candidates) {
        if (hasCatalogueIndex(candidate)) {
            return candidate;
        }
    }

    return null;
}

function parseAppHeader(line) {
    const idx = line.indexOf('"screens"');
    if (idx > 0) {
        const prefix = line.slice(0, idx).replace(/,\s*$/, '') + '}';
        try {
            return JSON.parse(prefix);
        } catch {
            // Fall back to full parse below.
        }
    }
    const full = JSON.parse(line);
    return {
        id: full.id,
        slug: full.slug,
        name: full.name,
        platform: full.platform,
        screen_count: full.screen_count,
        screen_topics: full.screen_topics || [],
        pixlpin_url: full.pixlpin_url || null,
    };
}

async function loadAppIndex(root) {
    const appsPath = path.join(root, 'data', 'apps.jsonl');
    const byId = new Map();
    const list = [];

    if (!fs.existsSync(appsPath)) {
        return { byId, list };
    }

    const stream = fs.createReadStream(appsPath, { encoding: 'utf8' });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
    for await (const line of rl) {
        if (!line.trim()) continue;
        try {
            const app = parseAppHeader(line);
            if (app?.id) {
                byId.set(app.id, app);
                list.push(app);
            }
        } catch {
            // Skip malformed row.
        }
    }
    return { byId, list };
}

function parseQueryTerms(query) {
    if (!query || typeof query !== 'string') return [];
    return query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);
}

function matchesAllTerms(haystack, terms) {
    if (terms.length === 0) return true;
    const lower = haystack.toLowerCase();
    return terms.every((t) => lower.includes(t));
}

function clampInt(raw, fallback, min, max) {
    if (raw === undefined || raw === null || raw === '') return fallback;
    const parsed = Number.parseInt(String(raw), 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
}

function formatCredit(creator, sourceUrl) {
    const name = creator?.name || null;
    const url = sourceUrl || creator?.url || null;
    if (name && url) return `${name} (${url})`;
    if (name) return name;
    if (url) return url;
    return 'unknown';
}

function resolveDesignMedia(root, record) {
    const posterRel = record.media?.poster || null;
    const fileRel = record.media?.file || null;

    let previewRel = null;
    if (posterRel && IMAGE_EXT_RE.test(posterRel)) {
        previewRel = posterRel;
    } else if (fileRel && IMAGE_EXT_RE.test(fileRel)) {
        previewRel = fileRel;
    }

    const videoRel = fileRel && VIDEO_EXT_RE.test(fileRel) ? fileRel : null;
    const previewAbs = previewRel ? resolveInsideRoot(root, previewRel) : null;
    const videoAbs = videoRel ? resolveInsideRoot(root, videoRel) : null;
    const previewExists = Boolean(previewAbs && fs.existsSync(previewAbs));
    const videoExists = Boolean(videoAbs && fs.existsSync(videoAbs));

    return {
        previewFile: previewExists ? toPosixPath(previewAbs) : null,
        previewPathRaw: previewAbs ? toPosixPath(previewAbs) : null,
        previewExists,
        videoFile: videoExists ? toPosixPath(videoAbs) : null,
        videoPathRaw: videoAbs ? toPosixPath(videoAbs) : null,
        videoExists,
        videoOnly: !previewRel && Boolean(videoRel),
    };
}

function matchesDesignPlatform(record, platform) {
    if (!platform) return true;
    const lowerTags = new Set((record.tags || []).map((t) => String(t).toLowerCase()));
    if (platform === 'web') {
        if (String(record.section || '').toLowerCase() === 'sites') return true;
        for (const tag of WEB_DESIGN_TAGS) {
            if (lowerTags.has(tag)) return true;
        }
        return false;
    }
    if (platform === 'mobile') {
        for (const tag of MOBILE_DESIGN_TAGS) {
            if (lowerTags.has(tag)) return true;
        }
        return false;
    }
    return false;
}

async function queryDesigns(root, opts) {
    const terms = parseQueryTerms(opts.query);
    const explicitSections = (opts.section || []).map((s) => s.trim()).filter(Boolean);
    const defaultSectionsActive = explicitSections.length === 0 && !opts.allSections;
    const activeSections = defaultSectionsActive ? DEFAULT_CORE2_SECTIONS : explicitSections;
    const sectionSet = new Set(activeSections.map((s) => s.toLowerCase()));
    const categories = (opts.category || []).map((c) => c.trim().toLowerCase()).filter(Boolean);
    const reqTags = (opts.tag || []).map((t) => t.trim().toLowerCase()).filter(Boolean);
    const platform = opts.platform ? opts.platform.toLowerCase() : null;
    const mediaType = opts.type ? opts.type.toLowerCase() : null;

    const hasUserFilter =
        terms.length > 0 ||
        explicitSections.length > 0 ||
        categories.length > 0 ||
        reqTags.length > 0 ||
        Boolean(platform) ||
        Boolean(mediaType);

    if (!hasUserFilter && !opts.all) {
        return {
            exitCode: 1,
            error: 'MISSING_FILTER',
            message:
                'Provide at least one filter (-q, --category, --tag, --section, --platform, --type) or pass --all.',
        };
    }

    const limit = clampInt(opts.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
    const offset = clampInt(opts.offset, 0, 0, 100000);
    const targetCount = offset + limit + 1;

    const designsPath = path.join(root, 'data', 'designs.jsonl');
    const stream = fs.createReadStream(designsPath, { encoding: 'utf8' });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

    const matched = [];
    for await (const line of rl) {
        if (!line.trim()) continue;
        let d;
        try {
            d = JSON.parse(line);
        } catch {
            continue;
        }

        if (sectionSet.size > 0 && !sectionSet.has(String(d.section || '').toLowerCase())) {
            continue;
        }
        if (categories.length > 0) {
            const cat = String(d.category || '').toLowerCase();
            if (!categories.some((c) => cat.includes(c))) continue;
        }
        if (mediaType && String(d.type || '').toLowerCase() !== mediaType) {
            continue;
        }
        if (reqTags.length > 0) {
            const tagSet = new Set((d.tags || []).map((t) => String(t).toLowerCase()));
            if (!reqTags.every((t) => tagSet.has(t))) continue;
        }
        if (platform && !matchesDesignPlatform(d, platform)) {
            continue;
        }
        if (terms.length > 0) {
            const haystack = [
                d.title || '',
                d.description || '',
                d.category || '',
                (d.tags || []).join(' '),
            ].join(' ');
            if (!matchesAllTerms(haystack, terms)) continue;
        }

        const media = resolveDesignMedia(root, d);
        if (!opts.includeMissing) {
            if (!media.previewExists) {
                if (!(opts.includeVideo && media.videoOnly && media.videoExists)) {
                    continue;
                }
            }
        }

        matched.push({
            id: d.id,
            title: d.title || '(untitled)',
            description: truncateText(d.description, 140),
            section: d.section || null,
            category: d.category || null,
            type: d.type || null,
            tags: (d.tags || []).slice(0, 6),
            creator: d.creator?.name || null,
            source_url: d.source_url || d.creator?.url || null,
            preview_file: media.previewExists
                ? media.previewFile
                : opts.includeMissing
                  ? media.previewPathRaw
                  : null,
            video_only: media.videoOnly,
            ...(opts.includeVideo
                ? {
                      video_file: media.videoExists
                          ? media.videoFile
                          : opts.includeMissing
                            ? media.videoPathRaw
                            : null,
                  }
                : {}),
        });

        if (matched.length >= targetCount) {
            rl.close();
            stream.destroy();
            break;
        }
    }

    const hasMore = matched.length > offset + limit;
    const items = matched.slice(offset, offset + limit);
    const activeDefaults = [];
    if (defaultSectionsActive) {
        activeDefaults.push(`sections=${DEFAULT_CORE2_SECTIONS.join(',')} (--all-sections to expand)`);
    }
    if (!opts.includeVideo) {
        activeDefaults.push('poster-only');
    }

    return {
        exitCode: 0,
        command: 'designs',
        root: toPosixPath(root),
        defaults: activeDefaults,
        limit,
        offset,
        hasMore,
        items,
    };
}

async function queryScreens(root, opts) {
    const terms = parseQueryTerms(opts.query);
    const platform = opts.platform ? opts.platform.toLowerCase() : null;
    const appQuery = opts.app ? opts.app.trim().toLowerCase() : null;

    const hasUserFilter = terms.length > 0 || Boolean(platform) || Boolean(appQuery);
    if (!hasUserFilter && !opts.all) {
        return {
            exitCode: 1,
            error: 'MISSING_FILTER',
            message: 'Provide at least one filter (-q, --platform, --app) or pass --all.',
        };
    }

    const defaultWebFullRes = platform === 'web' && !opts.includeLowRes;
    const enforceFullRes = Boolean(opts.fullRes || defaultWebFullRes);
    const limit = clampInt(opts.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
    const offset = clampInt(opts.offset, 0, 0, 100000);
    const targetCount = offset + limit + 1;

    const { byId } = await loadAppIndex(root);
    const screensPath = path.join(root, 'data', 'screens.jsonl');
    if (!fs.existsSync(screensPath)) {
        return {
            exitCode: 2,
            error: 'UNAVAILABLE',
            message: `Missing index file: ${toPosixPath(screensPath)}`,
        };
    }
    const stream = fs.createReadStream(screensPath, { encoding: 'utf8' });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

    const matched = [];
    for await (const line of rl) {
        if (!line.trim()) continue;
        let s;
        try {
            s = JSON.parse(line);
        } catch {
            continue;
        }

        const appMeta = byId.get(s.app_id) || null;
        const appPlatform = appMeta?.platform || null;
        const pos = Number(s.position);
        const hasValidPos = Number.isFinite(pos);

        if (platform && appPlatform !== platform) continue;
        if (enforceFullRes && (!hasValidPos || pos > WEB_FULL_RES_MAX_POSITION)) continue;
        if (appQuery) {
            const nameMatch = String(s.app || '').toLowerCase().includes(appQuery);
            const slugMatch = String(appMeta?.slug || '').toLowerCase().includes(appQuery);
            if (!nameMatch && !slugMatch) continue;
        }
        if (terms.length > 0) {
            const haystack = `${s.app || ''} ${s.caption || ''}`;
            if (!matchesAllTerms(haystack, terms)) continue;
        }

        const absFile = resolveInsideRoot(root, s.file);
        const exists = Boolean(absFile && fs.existsSync(absFile));
        if (!opts.includeMissing && !exists) continue;

        matched.push({
            app_id: s.app_id,
            app: s.app || appMeta?.name || 'unknown',
            platform: appPlatform,
            position: hasValidPos ? pos : null,
            resolution: hasValidPos && pos <= WEB_FULL_RES_MAX_POSITION ? 'lg' : 'sm-480px',
            caption: truncateText(s.caption, 140),
            preview_file: absFile ? toPosixPath(absFile) : null,
            exists,
        });

        if (matched.length >= targetCount) {
            rl.close();
            stream.destroy();
            break;
        }
    }

    const hasMore = matched.length > offset + limit;
    const items = matched.slice(offset, offset + limit);
    const activeDefaults = [];
    if (defaultWebFullRes) {
        activeDefaults.push(`web full-res position<=${WEB_FULL_RES_MAX_POSITION} (--include-low-res to relax)`);
    } else if (opts.fullRes) {
        activeDefaults.push(`full-res position<=${WEB_FULL_RES_MAX_POSITION}`);
    }

    return {
        exitCode: 0,
        command: 'screens',
        root: toPosixPath(root),
        defaults: activeDefaults,
        limit,
        offset,
        hasMore,
        items,
    };
}

async function queryApps(root, opts) {
    const terms = parseQueryTerms(opts.query);
    const platform = opts.platform ? opts.platform.toLowerCase() : null;
    const appQuery = opts.app ? opts.app.trim().toLowerCase() : null;

    const hasUserFilter = terms.length > 0 || Boolean(platform) || Boolean(appQuery);
    if (!hasUserFilter && !opts.all) {
        return {
            exitCode: 1,
            error: 'MISSING_FILTER',
            message: 'Provide at least one filter (-q, --platform, --app) or pass --all.',
        };
    }

    const limit = clampInt(opts.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
    const offset = clampInt(opts.offset, 0, 0, 100000);
    const { list } = await loadAppIndex(root);

    const matched = [];
    for (const app of list) {
        if (platform && app.platform !== platform) continue;
        if (appQuery) {
            const hit =
                String(app.name || '').toLowerCase().includes(appQuery) ||
                String(app.slug || '').toLowerCase().includes(appQuery);
            if (!hit) continue;
        }
        if (terms.length > 0) {
            const haystack = `${app.name || ''} ${app.slug || ''} ${(app.screen_topics || []).join(' ')}`;
            if (!matchesAllTerms(haystack, terms)) continue;
        }
        matched.push({
            id: app.id,
            slug: app.slug,
            name: app.name,
            platform: app.platform,
            screen_count: app.screen_count,
            screen_topics: (app.screen_topics || []).slice(0, 6),
        });
    }

    const hasMore = matched.length > offset + limit;
    const items = matched.slice(offset, offset + limit);

    return {
        exitCode: 0,
        command: 'apps',
        root: toPosixPath(root),
        defaults: [],
        limit,
        offset,
        hasMore,
        items,
    };
}

function queryTaxonomy(root, opts) {
    const taxPath = path.join(root, 'data', 'taxonomy.json');
    if (!fs.existsSync(taxPath)) {
        return {
            exitCode: 2,
            error: 'UNAVAILABLE',
            message: `Missing index file: ${toPosixPath(taxPath)}`,
        };
    }
    let taxonomy;
    try {
        taxonomy = JSON.parse(fs.readFileSync(taxPath, 'utf8'));
    } catch (err) {
        return {
            exitCode: 1,
            error: 'INVALID_INDEX',
            message: `Failed to parse ${toPosixPath(taxPath)}: ${err.message}`,
        };
    }
    const explicitSections = (opts.section || []).map((s) => s.trim().toLowerCase()).filter(Boolean);
    const terms = parseQueryTerms(opts.query);

    const sections = [];
    for (const [secName, secVal] of Object.entries(taxonomy)) {
        if (explicitSections.length > 0 && !explicitSections.includes(secName.toLowerCase())) {
            continue;
        }
        const cats = Object.entries(secVal.categories || {})
            .filter(([catName]) =>
                terms.length === 0 ? true : matchesAllTerms(`${secName} ${catName}`, terms),
            )
            .map(([name, count]) => ({ name, count }));

        if (terms.length > 0 && cats.length === 0) continue;
        sections.push({
            section: secName,
            total: secVal.total,
            core2_default: DEFAULT_CORE2_SECTIONS.includes(secName),
            categories: cats,
        });
    }

    return {
        exitCode: 0,
        command: 'taxonomy',
        root: toPosixPath(root),
        defaults: [],
        items: sections,
    };
}

function queryTags(root, opts) {
    const tagsPath = path.join(root, 'data', 'tags.json');
    if (!fs.existsSync(tagsPath)) {
        return {
            exitCode: 2,
            error: 'UNAVAILABLE',
            message: `Missing index file: ${toPosixPath(tagsPath)}`,
        };
    }
    let tagsObj;
    try {
        tagsObj = JSON.parse(fs.readFileSync(tagsPath, 'utf8'));
    } catch (err) {
        return {
            exitCode: 1,
            error: 'INVALID_INDEX',
            message: `Failed to parse ${toPosixPath(tagsPath)}: ${err.message}`,
        };
    }
    const terms = parseQueryTerms(opts.query);
    const limit = clampInt(opts.limit, DEFAULT_TAGS_LIMIT, 1, MAX_TAGS_LIMIT);
    const offset = clampInt(opts.offset, 0, 0, 100000);

    const all = Object.entries(tagsObj)
        .filter(([tagName]) => (terms.length === 0 ? true : matchesAllTerms(tagName, terms)))
        .map(([tag, info]) => ({ tag, count: info.count }));

    const hasMore = all.length > offset + limit;
    const items = all.slice(offset, offset + limit);

    return {
        exitCode: 0,
        command: 'tags',
        root: toPosixPath(root),
        defaults: [],
        limit,
        offset,
        hasMore,
        items,
    };
}

function formatTextWithCap(result) {
    const defaultsSuffix = result.defaults?.length ? ` | defaults: ${result.defaults.join('; ')}` : '';
    const buildHeader = (shownCount, hasMore) => {
        const moreLabel = hasMore ? ' (more available)' : '';
        return `# ${result.command}: ${shownCount} shown${moreLabel} | root: ${result.root}${defaultsSuffix}`;
    };

    const bodyLines = [];
    let emittedItems = 0;
    let truncated = false;
    const capNotice = '# truncated at 16 KB stdout cap (narrow filters or lower --limit)';
    const maxHeaderBytes = Buffer.byteLength(buildHeader(result.items.length, true) + '\n', 'utf8');
    const reserveBytes = Buffer.byteLength(capNotice + '\n', 'utf8');
    let usedBytes = maxHeaderBytes;

    const pushBlock = (blockLines) => {
        const chunk = blockLines.join('\n') + '\n';
        const chunkBytes = Buffer.byteLength(chunk, 'utf8');
        if (usedBytes + chunkBytes + reserveBytes > MAX_STDOUT_BYTES) {
            truncated = true;
            return false;
        }
        bodyLines.push(...blockLines);
        usedBytes += chunkBytes;
        emittedItems += 1;
        return true;
    };

    if (result.command === 'designs') {
        for (let idx = 0; idx < result.items.length; idx += 1) {
            const d = result.items[idx];
            const kind = d.type === 'video' ? (d.video_only ? 'video(no-poster)' : 'video(poster)') : d.type || 'image';
            const cat = d.category ? `${d.section}/${d.category}` : d.section || 'Unknown';
            const tagsStr = d.tags.length ? ` | tags: ${d.tags.join(', ')}` : '';
            const creditStr = formatCredit({ name: d.creator, url: d.source_url }, d.source_url);
            const block = [
                `[${idx + 1}] ${d.id} | ${cat} | ${kind} | ${d.title} — ${d.description}${tagsStr} | credit: ${creditStr}`,
            ];
            if (d.preview_file) {
                block.push(`    open: ${d.preview_file}`);
            } else if (d.video_only) {
                block.push('    open: (none — video has no still poster)');
            }
            if (d.video_file) {
                block.push(`    video: ${d.video_file}`);
            }
            if (!pushBlock(block)) break;
        }
    } else if (result.command === 'screens') {
        for (let idx = 0; idx < result.items.length; idx += 1) {
            const s = result.items[idx];
            const posLabel = s.position !== null && s.position !== undefined ? `#${s.position}` : '#?';
            const block = [
                `[${idx + 1}] ${s.app} (${s.platform || 'unknown'}, ${posLabel} ${s.resolution}) — ${s.caption} | credit: ${s.app}`,
                `    open: ${s.preview_file || '(missing)'}`,
            ];
            if (!pushBlock(block)) break;
        }
    } else if (result.command === 'apps') {
        for (let idx = 0; idx < result.items.length; idx += 1) {
            const a = result.items[idx];
            const topics = a.screen_topics.length ? ` | topics: ${a.screen_topics.join(', ')}` : '';
            const block = [
                `[${idx + 1}] ${a.name} (${a.platform}, ${a.screen_count} screens, slug: ${a.slug})${topics}`,
            ];
            if (!pushBlock(block)) break;
        }
    } else if (result.command === 'taxonomy') {
        for (const sec of result.items) {
            const marker = sec.core2_default ? ' [core2 default]' : '';
            const catSummary = sec.categories.map((c) => `${c.name} (${c.count})`).join(', ');
            if (!pushBlock([`${sec.section} (${sec.total})${marker}: ${catSummary}`])) break;
        }
    } else if (result.command === 'tags') {
        for (const t of result.items) {
            if (!pushBlock([`${String(t.count).padStart(5)}  ${t.tag}`])) break;
        }
    }

    const header = buildHeader(emittedItems, Boolean(result.hasMore || truncated));
    const lines = [header, ...bodyLines];
    if (truncated) {
        lines.push(capNotice);
    }
    return lines.join('\n') + '\n';
}

function formatJsonWithCap(result) {
    const payload = {
        ok: true,
        command: result.command,
        root: result.root,
        defaults: result.defaults || [],
        has_more: Boolean(result.hasMore),
        truncated: false,
        items: [...result.items],
    };

    let serialized = JSON.stringify(payload) + '\n';
    while (Buffer.byteLength(serialized, 'utf8') > MAX_STDOUT_BYTES && payload.items.length > 0) {
        payload.items.pop();
        payload.truncated = true;
        payload.has_more = true;
        serialized = JSON.stringify(payload) + '\n';
    }
    return serialized;
}

export function getHelpText() {
    return [
        'Usage: node query.mjs <designs|screens|apps|taxonomy|tags> [flags]',
        '',
        'Subcommands:',
        '  designs   Search UI designs (Core-2 default: UI Elements + Apps & Screenshots, poster-only)',
        '  screens   Search 66,846 real app screens (web defaults to full-res position <= 20)',
        '  apps      Search the 192 indexed apps (metadata only)',
        '  taxonomy  List sections and categories with counts',
        '  tags      List tags with counts (filterable via -q)',
        '',
        'Flags:',
        '  -q, --query <terms>       Case-insensitive AND search over title/desc/caption/tags',
        '  --section <name>          Filter section (repeatable; overrides Core-2 default)',
        '  --all-sections            Search all sections including Sites, Motion, Graphic, Ads',
        '  --category <name>         Substring category match (repeatable)',
        '  --tag <name>              Case-insensitive exact tag match (repeatable)',
        '  --platform <web|mobile>   Platform filter (joins apps.jsonl for screens)',
        '  --app <name>              App name/slug substring filter',
        '  --type <image|video>      Design media type filter',
        '  --full-res                Force screens position <= 20 (lg)',
        '  --include-low-res         Allow 480px screens (position > 20) for web',
        '  --include-video           Include video file path (or posterless videos)',
        '  --include-missing         Include entries whose local file is absent',
        '  --all                     Allow unfiltered query on designs/screens/apps',
        '  --limit <n>               Max results (default 6, max 25; tags default 25, max 50)',
        '  --offset <n>              Pagination offset (default 0)',
        '  --root <path>             Explicit ui-catalogue directory override',
        '  --json                    Emit compact JSON (capped at 16 KB)',
        '  -h, --help                Show help',
    ].join('\n') + '\n';
}

export async function runCli(argv, io = {}) {
    const cwd = io.cwd || process.cwd();
    const env = io.env || process.env;
    const homeDir = io.homeDir || os.homedir();

    const wantsJson = argv.includes('--json');
    const errorReply = (exitCode, errorCode, message) => {
        if (wantsJson) {
            return {
                exitCode,
                stdout: JSON.stringify({ ok: false, error: errorCode, message }) + '\n',
                stderr: '',
            };
        }
        return { exitCode, stdout: '', stderr: `Error: ${message}\n` };
    };

    let parsed;
    try {
        parsed = parseArgs({
            args: argv,
            allowPositionals: true,
            options: {
                query: { type: 'string', short: 'q' },
                section: { type: 'string', multiple: true },
                'all-sections': { type: 'boolean', default: false },
                category: { type: 'string', multiple: true },
                tag: { type: 'string', multiple: true },
                platform: { type: 'string' },
                app: { type: 'string' },
                type: { type: 'string' },
                'full-res': { type: 'boolean', default: false },
                'include-low-res': { type: 'boolean', default: false },
                'include-video': { type: 'boolean', default: false },
                'include-missing': { type: 'boolean', default: false },
                all: { type: 'boolean', default: false },
                limit: { type: 'string' },
                offset: { type: 'string' },
                root: { type: 'string' },
                json: { type: 'boolean', default: false },
                help: { type: 'boolean', short: 'h', default: false },
            },
        });
    } catch (err) {
        return errorReply(1, 'INVALID_ARGS', err.message);
    }

    const command = parsed.positionals[0];
    if (parsed.values.help || !command || command === 'help') {
        return { exitCode: 0, stdout: getHelpText(), stderr: '' };
    }

    if (parsed.positionals.length > 1) {
        return errorReply(
            1,
            'UNEXPECTED_ARGS',
            `Unexpected positional arguments: ${parsed.positionals.slice(1).join(' ')} (quote multi-word flag values like --tag "Light mode").`,
        );
    }

    const validCommands = new Set(['designs', 'screens', 'apps', 'taxonomy', 'tags']);
    if (!validCommands.has(command)) {
        return errorReply(
            1,
            'UNKNOWN_COMMAND',
            `Unknown command "${command}". Expected one of: designs, screens, apps, taxonomy, tags.`,
        );
    }

    if (parsed.values.platform && !['web', 'mobile'].includes(parsed.values.platform.toLowerCase())) {
        return errorReply(
            1,
            'INVALID_PLATFORM',
            `Invalid --platform "${parsed.values.platform}". Expected "web" or "mobile".`,
        );
    }

    if (parsed.values.type && !['image', 'video'].includes(parsed.values.type.toLowerCase())) {
        return errorReply(
            1,
            'INVALID_TYPE',
            `Invalid --type "${parsed.values.type}". Expected "image" or "video".`,
        );
    }

    const root = resolveCatalogueRoot({
        rootFlag: parsed.values.root || '',
        env,
        cwd,
        homeDir,
    });

    if (!root) {
        const msg =
            'UNAVAILABLE: ui-catalogue not found (checked --root, UI_CATALOGUE_DIR, sibling ../ui-catalogue, and ~/Desktop/ui-catalogue). Proceed without local catalogue references.';
        if (parsed.values.json) {
            return {
                exitCode: 2,
                stdout: JSON.stringify({ ok: false, error: 'UNAVAILABLE', message: msg }) + '\n',
                stderr: '',
            };
        }
        return { exitCode: 2, stdout: '', stderr: msg + '\n' };
    }

    const opts = {
        query: parsed.values.query || '',
        section: parsed.values.section || [],
        allSections: parsed.values['all-sections'],
        category: parsed.values.category || [],
        tag: parsed.values.tag || [],
        platform: parsed.values.platform || '',
        app: parsed.values.app || '',
        type: parsed.values.type || '',
        fullRes: parsed.values['full-res'],
        includeLowRes: parsed.values['include-low-res'],
        includeVideo: parsed.values['include-video'],
        includeMissing: parsed.values['include-missing'],
        all: parsed.values.all,
        limit: parsed.values.limit,
        offset: parsed.values.offset,
    };

    let result;
    if (command === 'designs') {
        result = await queryDesigns(root, opts);
    } else if (command === 'screens') {
        result = await queryScreens(root, opts);
    } else if (command === 'apps') {
        result = await queryApps(root, opts);
    } else if (command === 'taxonomy') {
        result = queryTaxonomy(root, opts);
    } else {
        result = queryTags(root, opts);
    }

    if (result.exitCode !== 0) {
        if (parsed.values.json) {
            return {
                exitCode: result.exitCode,
                stdout: JSON.stringify({ ok: false, error: result.error, message: result.message }) + '\n',
                stderr: '',
            };
        }
        return { exitCode: result.exitCode, stdout: '', stderr: `Error: ${result.message}\n` };
    }

    const stdout = parsed.values.json ? formatJsonWithCap(result) : formatTextWithCap(result);
    return { exitCode: 0, stdout, stderr: '' };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
    const { exitCode, stdout, stderr } = await runCli(process.argv.slice(2));
    if (stdout) process.stdout.write(stdout);
    if (stderr) process.stderr.write(stderr);
    process.exit(exitCode);
}
