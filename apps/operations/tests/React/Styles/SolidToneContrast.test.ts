import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const OPERATIONS_ROOT = path.resolve(__dirname, '../../..');
const SOURCE_ROOT = path.join(OPERATIONS_ROOT, 'resources/js');
const MIN_TEXT_CONTRAST = 4.5;

type Theme = 'light' | 'dark';
type Tokens = Map<string, string>;

const appCss = fs.readFileSync(
    path.join(OPERATIONS_ROOT, 'resources/css/app.css'),
    'utf8',
);

/** Custom properties of the first top-level rule that starts with a selector. */
function readTokens(selector: string): Tokens {
    const start = appCss.search(new RegExp(`^${selector}[ ,]`, 'm'));
    const block = appCss.slice(start, appCss.indexOf('\n}', start));

    return new Map(
        [...block.matchAll(/^\s+--([\w-]+):\s*([^;]+);/gm)].map(
            ([, name, value]) => [name, value.trim()],
        ),
    );
}

const light = readTokens(':root');
const tokens: Record<Theme, Tokens> = {
    light,
    dark: new Map([...light, ...readTokens('\\.dark')]),
};

/** Hex value of a colour utility, or null when it is unknown or translucent. */
function resolveColor(theme: Theme, name: string): string | null {
    if (name === 'white') {
        return '#ffffff';
    }

    let value = tokens[theme].get(`color-${name}`);

    while (value?.startsWith('var(--')) {
        value = tokens[theme].get(value.slice(6, -1));
    }

    return value && /^#[0-9a-f]{6}$/i.test(value) ? value : null;
}

function luminance(hex: string): number {
    const [red, green, blue] = [1, 3, 5]
        .map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
        .map((channel) =>
            channel <= 0.04045
                ? channel / 12.92
                : ((channel + 0.055) / 1.055) ** 2.4,
        );

    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: string, second: string): number {
    const [lighter, darker] = [luminance(first), luminance(second)].sort(
        (left, right) => right - left,
    );

    return (lighter + 0.05) / (darker + 0.05);
}

/** Variant prefixes from strongest to weakest for one theme and state. */
function prefixes(theme: Theme, state: string): string[] {
    const states = state ? [state, ''] : [''];

    return states.flatMap((prefix) =>
        theme === 'dark' ? [`dark:${prefix}`, prefix] : [prefix],
    );
}

function pickColor(
    classes: string[],
    utility: 'bg' | 'text',
    theme: Theme,
    state: string,
): string | null {
    for (const prefix of prefixes(theme, state)) {
        const start = `${prefix}${utility}-`;
        const color = classes
            .filter((name) => name.startsWith(start))
            .map((name) => resolveColor(theme, name.slice(start.length)))
            .filter((value) => value !== null)
            .at(-1);

        if (color) {
            return color;
        }
    }

    return null;
}

function lowContrastPairs(classes: string[]): string[] {
    return (['light', 'dark'] as const).flatMap((theme) =>
        ['', 'hover:'].flatMap((state) => {
            const background = pickColor(classes, 'bg', theme, state);
            const text = pickColor(classes, 'text', theme, state);

            if (!background || !text) {
                return [];
            }

            const ratio = contrast(background, text);

            return ratio < MIN_TEXT_CONTRAST
                ? [`${theme} ${state || 'base'} ${ratio.toFixed(2)}:1`]
                : [];
        }),
    );
}

describe('solid background and text pairs', () => {
    it('reads the theme tokens', () => {
        expect(resolveColor('light', 'ink')).toBe('#0f172a');
        expect(resolveColor('dark', 'ink')).toBe('#f8fafc');
        expect(resolveColor('dark', 'surface')).toBe('#162033');
    });

    it('flags fixed white text on a tone that lightens in dark mode', () => {
        expect(lowContrastPairs(['bg-danger', 'text-white'])).toEqual([
            'dark base 2.77:1',
            'dark hover: 2.77:1',
        ]);
        expect(lowContrastPairs(['bg-danger', 'text-surface'])).toEqual([]);
    });

    it('keeps every pair in the web source at 4.5:1 or better in both themes', () => {
        const offenders = fs
            .readdirSync(SOURCE_ROOT, { recursive: true, encoding: 'utf8' })
            .filter((file) => /\.tsx?$/.test(file))
            .flatMap((file) => {
                const source = fs.readFileSync(
                    path.join(SOURCE_ROOT, file),
                    'utf8',
                );

                return [
                    ...source.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`/g),
                ].flatMap((match) => {
                    const lineOf = () =>
                        source.slice(0, match.index).split('\n').length;
                    const classes = (match[1] ?? match[2] ?? match[3]).split(
                        /\s+/,
                    );

                    return lowContrastPairs(classes).map(
                        (problem) => `${file}:${lineOf()} ${problem}`,
                    );
                });
            });

        expect(offenders).toEqual([]);
        // Reads every source file: slow from a cold or busy disk.
    }, 60_000);
});
