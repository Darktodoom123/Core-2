import { describe, expect, it } from 'vitest';
import {
    periodLabel,
    presetOf,
    presetRange,
    rangeProblem,
    readReportPeriod,
    reportPeriodUrl,
} from '@/components/workspace/reports/report-period';

// Wednesday 30 December 2026, Manila.
const TODAY = '2026-12-30';

const read = (query: string) => readReportPeriod(`/?${query}`, TODAY);

describe('report period presets', () => {
    it('runs weeks Monday to Sunday and months first to last day', () => {
        expect(presetRange('this_week', TODAY)).toEqual({
            from: '2026-12-28',
            to: '2027-01-03',
        });
        expect(presetRange('last_week', TODAY)).toEqual({
            from: '2026-12-21',
            to: '2026-12-27',
        });
        expect(presetRange('this_month', TODAY)).toEqual({
            from: '2026-12-01',
            to: '2026-12-31',
        });
        expect(presetRange('last_month', TODAY)).toEqual({
            from: '2026-11-01',
            to: '2026-11-30',
        });
        expect(presetRange('last_month', '2027-01-15')).toEqual({
            from: '2026-12-01',
            to: '2026-12-31',
        });
    });

    it('names the preset that matches the days, or own dates', () => {
        expect(presetOf({ from: '2026-12-21', to: '2026-12-27' }, TODAY)).toBe(
            'last_week',
        );
        expect(presetOf({ from: '2026-12-22', to: '2026-12-27' }, TODAY)).toBe(
            'own',
        );
    });

    it('says why days cannot be used', () => {
        expect(rangeProblem('', '2026-12-01')).toBe(
            'Choose both the first and the last day.',
        );
        expect(rangeProblem('2026-02-30', '2026-03-01')).toBe(
            'Choose valid days.',
        );
        expect(rangeProblem('2026-12-02', '2026-12-01')).toBe(
            'The last day must be the first day or later.',
        );
        expect(rangeProblem('2025-12-29', '2026-12-30')).toBe(
            'Choose at most 366 days.',
        );
        expect(rangeProblem('2025-12-30', '2026-12-30')).toBeNull();
    });

    it('writes days a person can read', () => {
        expect(periodLabel('2026-12-28', '2027-01-03')).toBe(
            'Dec 28, 2026 – Jan 3, 2027',
        );
        expect(periodLabel('2026-12-21', '2026-12-27')).toBe(
            'Dec 21 – Dec 27, 2026',
        );
        expect(periodLabel('2026-12-27', '2026-12-27')).toBe('Dec 27, 2026');
    });
});

describe('report period in the address', () => {
    it('defaults to this week and ignores days it cannot use', () => {
        const week = { from: '2026-12-28', to: '2027-01-03', all: false };

        expect(read('view=reports')).toEqual(week);
        expect(read('from=2026-12-01')).toEqual(week);
        expect(read('from=2026-12-02&to=2026-12-01')).toEqual(week);
    });

    it('reads from and to, and the older report_from and report_to', () => {
        const days = { from: '2026-12-01', to: '2026-12-05', all: false };

        expect(read('from=2026-12-01&to=2026-12-05')).toEqual(days);
        expect(read('report_from=2026-12-01&report_to=2026-12-05')).toEqual(
            days,
        );
    });

    it('shows every date for days=all and for a link straight to one record', () => {
        expect(read('report=hours&days=all').all).toBe(true);
        expect(read('view=reports&job_report=9').all).toBe(true);
        expect(read('view=reports&job_id=9').all).toBe(true);
        expect(read('report=jobs&job_report=9').all).toBe(false);
    });

    it('writes the chosen days and replaces the older keys', () => {
        expect(
            reportPeriodUrl(
                { from: '2026-12-21', to: '2026-12-27', all: false },
                '/?view=reports&report=jobs&report_from=2026-01-01&report_to=2026-01-02&days=all',
            ),
        ).toBe('/?view=reports&report=jobs&from=2026-12-21&to=2026-12-27');
        expect(
            reportPeriodUrl(
                { from: '2026-12-21', to: '2026-12-27', all: true },
                '/?view=reports&report=jobs&from=2026-12-01&to=2026-12-02',
            ),
        ).toBe('/?view=reports&report=jobs&days=all');
    });
});
