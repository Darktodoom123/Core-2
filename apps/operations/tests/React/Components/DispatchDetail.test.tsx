import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DispatchContext } from '@/components/dispatch-detail/dispatch-context';
import { DispatchDetailHeader } from '@/components/dispatch-detail/dispatch-detail-header';
import { getSafeReturnTo } from '@/components/dispatch-detail/dispatch-detail-helpers';
import { ReadinessChecks } from '@/components/dispatch-detail/readiness-checks';
import type { DispatchJobViewModel } from '@/types/workspace';

function sampleJob(
    overrides: Partial<DispatchJobViewModel> = {},
): DispatchJobViewModel {
    return {
        id: 1,
        reference: 'DSP-1',
        client: 'Northwind Logistics',
        title: 'Crane delivery',
        site: 'North Harbor Pier 14 Heavy Lift Staging Terminal',
        site_notes: null,
        source: null,
        priority: { value: 'routine', label: 'Routine' },
        status: { value: 'scheduled', label: 'Scheduled' },
        scheduled_start: '2026-09-05T08:00:00Z',
        scheduled_end: '2026-09-05T17:00:00Z',
        requirements: [],
        version: 1,
        updated_at: '2026-09-05T07:30:00Z',
        personnel_assignments: [],
        asset_assignments: [],
        ...overrides,
    };
}

describe('getSafeReturnTo', () => {
    beforeEach(() => {
        window.history.replaceState({}, '', '/operations/dispatch-jobs/1');
    });

    it('preserves the desk query and hash in an in-app return path', () => {
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/1?return_to=%2F%3Fview%3Ddispatch%26dispatch_mode%3Dresources%26dispatch_job%3D1%23assignment-summary',
        );

        expect(getSafeReturnTo()).toBe(
            '/?view=dispatch&dispatch_mode=resources&dispatch_job=1#assignment-summary',
        );
    });

    it('uses a safe fallback when the requested path is invalid', () => {
        window.history.replaceState(
            {},
            '',
            '/operations/dispatch-jobs/1?return_to=https%3A%2F%2Fexample.com',
        );

        expect(getSafeReturnTo('/?view=dispatch&dispatch_job=1')).toBe(
            '/?view=dispatch&dispatch_job=1',
        );
    });

    it('rejects protocol-relative and backslash paths without a fallback', () => {
        for (const returnTo of ['//example.com', '/\\\\example.com']) {
            window.history.replaceState(
                {},
                '',
                `/operations/dispatch-jobs/1?return_to=${encodeURIComponent(returnTo)}`,
            );

            expect(getSafeReturnTo()).toBe('/');
        }
    });

    it('reads the server page URL so return navigation matches before hydration', () => {
        expect(
            getSafeReturnTo(
                null,
                '/operations/dispatch-jobs/1?return_to=%2F%3Fview%3Ddispatch%26dispatch_tab%3Din-progress',
            ),
        ).toBe('/?view=dispatch&dispatch_tab=in-progress');
    });
});

describe('dispatch-detail narrow viewport & touch target sizing', () => {
    it('wraps the site pin coordinates row and preserves accessible button sizing', () => {
        render(<DispatchContext job={sampleJob()} />);

        const pinButton = screen.getByRole('button', {
            name: 'Pin Coordinates',
        });

        expect(pinButton.className).toContain('min-h-11');
        expect(pinButton.className).not.toContain('h-7');
        expect(pinButton).toHaveAttribute('aria-expanded', 'false');
        expect(pinButton.parentElement?.className).toContain('flex-wrap');
    });

    it('gives the Dispatch desk back link and ReadinessChecks links touch-compliant classes', () => {
        const job = sampleJob();

        render(
            <>
                <DispatchDetailHeader
                    job={job}
                    capabilities={{
                        assign_resources: false,
                        reassign_resources: false,
                        view_assignment_candidates: false,
                        activate: false,
                        cancel: false,
                        reopen: false,
                        archive: false,
                        restore: false,
                        request_gpt_assistance: false,
                    }}
                    returnTo="/?view=dispatch"
                    onConfirmLeave={vi.fn()}
                />
                <ReadinessChecks
                    checks={[
                        {
                            id: 'crew',
                            title: 'Crew',
                            state: 'missing',
                            detail: 'Select at least one operator.',
                            fix: {
                                label: 'Assign crew',
                                href: '#crew-candidates',
                            },
                        },
                    ]}
                />
            </>,
        );

        const backLink = screen.getByRole('link', { name: 'Dispatch desk' });
        expect(backLink.className).toContain('min-h-11');
        expect(backLink.className).toContain('lg:min-h-9');

        const crewLink = screen.getByRole('link', {
            name: /Crew\s*:\s*Not done/,
        });
        expect(crewLink.className).toContain('min-h-11');
        expect(crewLink.className).toContain('min-w-11');

        const fixLink = screen.getByRole('link', { name: 'Assign crew' });
        expect(fixLink.className).toContain('min-h-11');
        expect(fixLink.className).toContain('min-w-11');
    });
});
