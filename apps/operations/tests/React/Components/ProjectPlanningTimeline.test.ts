import { describe, expect, it } from 'vitest';
import { validDateKey } from '@/components/workspace/project-planning/timeline';

describe('validDateKey', () => {
    it.each(['2026-12-01', '2028-02-29'])('accepts %s', (value) => {
        expect(validDateKey(value)).toBe(value);
    });

    it.each([null, '', '2026-13-01', '2026-02-31', '2027-02-29', '1/2/2026'])(
        'refuses %s',
        (value) => {
            expect(validDateKey(value)).toBeNull();
        },
    );
});
