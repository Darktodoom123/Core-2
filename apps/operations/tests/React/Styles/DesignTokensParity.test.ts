import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const OPERATIONS_ROOT = path.resolve(__dirname, '../../..');
const APP_CSS_PATH = path.join(OPERATIONS_ROOT, 'resources/css/app.css');
const VITE_CONFIG_PATH = path.join(OPERATIONS_ROOT, 'vite.config.ts');

const appCss = fs.readFileSync(APP_CSS_PATH, 'utf8');
const viteConfig = fs.readFileSync(VITE_CONFIG_PATH, 'utf8');

function stripComments(css: string): string {
    return css.replace(
        /'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\//g,
        (match) => (match.startsWith('/*') ? '' : match),
    );
}

function extractAllBlocks(css: string, headerPattern: RegExp): string[] {
    const clean = stripComments(css);
    const flags = headerPattern.flags.includes('g')
        ? headerPattern.flags
        : `${headerPattern.flags}g`;
    const regex = new RegExp(headerPattern.source, flags);
    const blocks: string[] = [];

    for (const match of clean.matchAll(regex)) {
        const startIndex = match.index + match[0].length - 1;

        if (clean[startIndex] !== '{') {
            continue;
        }

        let depth = 0;
        let cursor = startIndex;

        while (cursor < clean.length) {
            const char = clean[cursor];

            if (char === '{') {
                depth += 1;
            } else if (char === '}') {
                depth -= 1;

                if (depth === 0) {
                    blocks.push(clean.slice(startIndex + 1, cursor));
                    break;
                }
            }

            cursor += 1;
        }
    }

    return blocks;
}

function extractCustomProperties(block: string): Map<string, string> {
    const props = new Map<string, string>();

    for (const match of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
        props.set(match[1], match[2].replace(/\s+/g, ' ').trim());
    }

    return props;
}

function relativeLuminance(hex: string): number {
    const normalized = hex.replace('#', '');
    const channels = [0, 2, 4].map((offset) => {
        const value =
            Number.parseInt(normalized.slice(offset, offset + 2), 16) / 255;

        return value <= 0.03928
            ? value / 12.92
            : ((value + 0.055) / 1.055) ** 2.4;
    });

    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

describe('Design tokens, dark mode, fonts, and motion parity', () => {
    it('defines dark-mode overrides for every :root color, surface, scrim, and shadow token', () => {
        const [rootBlock] = extractAllBlocks(appCss, /:root\s*\{/);
        const [darkBlock] = extractAllBlocks(
            appCss,
            /\.dark,\s*\[data-theme=['"]dark['"]\]\s*\{/,
        );

        expect(rootBlock).toBeDefined();
        expect(darkBlock).toBeDefined();

        const rootProps = extractCustomProperties(rootBlock);
        const darkProps = extractCustomProperties(darkBlock);

        const themedTokenPattern = /^--(color|surface|scrim|shadow)/;
        const missingInDark = [...rootProps.keys()].filter(
            (token) => themedTokenPattern.test(token) && !darkProps.has(token),
        );

        expect(missingInDark).toEqual([]);

        const requiredDarkOverrides = [
            '--color-divider',
            '--color-neutral-fg',
            '--color-disabled-bg',
            '--color-disabled-border',
            '--color-disabled-fg',
            '--color-row-selected-border',
            '--color-success-edge',
            '--color-warning-edge',
            '--color-danger-edge',
            '--scrim-drawer',
            '--shadow-panel',
            '--shadow-hero',
        ];

        for (const token of requiredDarkOverrides) {
            expect(darkProps.has(token), `Missing ${token} in .dark`).toBe(
                true,
            );
        }

        // Recessed inset must sit darker than card surfaces (--surface-1) and remain distinct from canvas (--surface-0).
        const darkCanvas = darkProps.get('--surface-0') ?? '';
        const darkSurface1 = darkProps.get('--surface-1') ?? '';
        const darkInset = darkProps.get('--surface-inset') ?? '';

        expect(darkInset).toBe('#0f172a');
        expect(relativeLuminance(darkInset)).toBeLessThan(
            relativeLuminance(darkSurface1),
        );
        expect(darkInset).not.toBe(darkCanvas);

        expect(darkProps.get('--shadow-raise-2')).toBe('var(--shadow-panel)');
        expect(darkProps.get('--shadow-edge-left-docked')).toBe(
            'var(--shadow-panel)',
        );
    });

    it('never references the undefined --color-ink-muted custom property', () => {
        expect(appCss).not.toContain('var(--color-ink-muted)');
    });

    it('never runs infinite animations inside prefers-reduced-motion: reduce blocks', () => {
        const reducedMotionBlocks = extractAllBlocks(
            appCss,
            /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{/,
        );

        expect(reducedMotionBlocks.length).toBeGreaterThan(0);

        for (const block of reducedMotionBlocks) {
            expect(block).not.toMatch(/\binfinite\b/i);
        }

        const noPreferenceBlocks = extractAllBlocks(
            appCss,
            /@media\s*\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)\s*\{/,
        );

        expect(
            noPreferenceBlocks.some((block) =>
                /\.maplibre-sos-marker__halo[\s\S]*animation\s*:[\s\S]*maplibre-sos-halo-pulse/.test(
                    block,
                ),
            ),
        ).toBe(true);

        expect(
            reducedMotionBlocks.some((block) =>
                /\.maplibre-sos-marker__halo[\s\S]*animation\s*:\s*none\s*;/.test(
                    block,
                ),
            ),
        ).toBe(true);
    });

    it('gives SectionCard elevation=2 the step-2 elevation shadow token', () => {
        const [elevation2Block] = extractAllBlocks(
            appCss,
            /\[data-surface-card\]\[data-elevation=['"]2['"]\]\s*\{/,
        );

        expect(elevation2Block).toBeDefined();
        expect(elevation2Block).toMatch(
            /box-shadow\s*:\s*var\(--shadow-raise-2\)\s*;/,
        );
    });

    it('loads Instrument Sans weight 700 in Vite config and wires the metric-adjusted fallback in @theme', () => {
        expect(viteConfig).toMatch(
            /bunny\(\s*['"]Instrument Sans['"]\s*,\s*\{[\s\S]*weights\s*:\s*\[[^\]]*\b700\b[^\]]*\]/,
        );

        const [themeBlock] = extractAllBlocks(appCss, /@theme\s*\{/);
        expect(themeBlock).toBeDefined();

        const themeProps = extractCustomProperties(themeBlock);
        const fontSans = themeProps.get('--font-sans') ?? '';

        expect(fontSans).toMatch(
            /^['"]Instrument Sans['"],\s*['"]Instrument Sans fallback['"]/,
        );
    });

    it('never puts fixed white text on bg-ink, which turns near-white in dark mode', () => {
        const sourceRoot = path.join(OPERATIONS_ROOT, 'resources/js');
        const offenders = fs
            .readdirSync(sourceRoot, { recursive: true, encoding: 'utf8' })
            .filter((file) => /\.tsx?$/.test(file))
            .flatMap((file) =>
                fs
                    .readFileSync(path.join(sourceRoot, file), 'utf8')
                    .split('\n')
                    .flatMap((line, index) =>
                        /(?<![\w:-])bg-ink(?![\w/-])/.test(line) &&
                        /(?<![\w:-])text-white(?![\w/-])/.test(line)
                            ? [`${file}:${index + 1}`]
                            : [],
                    ),
            );

        expect(offenders).toEqual([]);
    });
});
