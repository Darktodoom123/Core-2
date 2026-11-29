import fs from 'node:fs';
import path from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
    V3_ILLUSTRATIONS,
    V3Illustration,
} from '@/components/ui/v3-illustration';
import type { V3IllustrationName } from '@/components/ui/v3-illustration';

describe('V3Illustration & finalized SVG asset pack', () => {
    it('renders decorative img with alt="", aria-hidden="true", and explicit dimensions per tier', () => {
        const cases: Array<{
            name: V3IllustrationName;
            width: string;
            height: string;
        }> = [
            { name: 'checklist-done', width: '96', height: '96' },
            { name: 'envelope-code', width: '200', height: '200' },
            {
                name: 'hero-signin-crane-site',
                width: '480',
                height: '360',
            },
        ];

        for (const testCase of cases) {
            const { container } = render(
                <V3Illustration name={testCase.name} />,
            );
            const img = container.querySelector('img');
            expect(img).not.toBeNull();
            expect(img).toHaveAttribute(
                'src',
                `/images/illustrations/${testCase.name}.svg`,
            );
            expect(img).toHaveAttribute('alt', '');
            expect(img).toHaveAttribute('aria-hidden', 'true');
            expect(img).toHaveAttribute('width', testCase.width);
            expect(img).toHaveAttribute('height', testCase.height);
        }
    });

    it('has all 11 SVG files present in public/images/illustrations with valid SVG markup', () => {
        const names = Object.keys(V3_ILLUSTRATIONS) as V3IllustrationName[];
        expect(names).toHaveLength(11);

        const publicDir = path.resolve(
            __dirname,
            '../../../public/images/illustrations',
        );

        for (const name of names) {
            const filePath = path.join(publicDir, `${name}.svg`);
            expect(fs.existsSync(filePath)).toBe(true);
            const content = fs.readFileSync(filePath, 'utf8');
            expect(content).toContain('<svg');
            expect(content).toContain('</svg>');
        }
    });
});
