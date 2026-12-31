import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const appCss = fs
    .readFileSync(
        path.resolve(__dirname, '../../../resources/css/app.css'),
        'utf8',
    )
    .replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of every rule whose selector list names this selector. */
function rulesFor(selector: string): string[] {
    return [...appCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter(([, selectors]) =>
            selectors.split(',').some((one) => one.trim() === selector),
        )
        .map(([, , declarations]) => declarations);
}

describe('stacked tables on a phone', () => {
    // One for the narrow screen, one for the narrow container.
    it.each(['.ui-table-stack', '.ui-table-container .ui-table-stack'])(
        'lets each row of %s grow to its cells, and pads only the rows',
        (table) => {
            const row = rulesFor(`${table} tr`).join();

            expect(row).toContain('display: block');
            expect(row).toContain('height: auto');
            expect(row).toContain('padding-block: 0.5rem');

            for (const outer of [table, `${table} tbody`]) {
                const rules = rulesFor(outer).join();

                expect(rules).toContain('display: block');
                expect(rules).not.toContain('padding');
            }
        },
    );
});
