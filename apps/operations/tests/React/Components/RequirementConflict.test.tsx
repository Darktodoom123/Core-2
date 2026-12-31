import { router } from '@inertiajs/react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResourceRequirementEditor } from '@/components/dispatch-resource-requirements/requirement-editor';
import { mergeRequirements } from '@/components/dispatch-resource-requirements/requirement-fields';
import { pastWindowWarning } from '@/components/workspace/direct-dispatch/booking-validation';
import type {
    DispatchJobViewModel,
    DispatchResourceRequirements,
} from '@/types/workspace';

// The real form: the refused save and the reload go through its own state.
vi.unmock('@inertiajs/react');

const job = (version: number, requirements: DispatchResourceRequirements) =>
    ({
        id: 42,
        reference: 'DSP-42',
        version,
        status: { value: 'draft', label: 'Draft' },
        resource_requirements: requirements,
    }) as unknown as DispatchJobViewModel;
const none = { personnel: {}, assets: {} };
const driver = { personnel: { driver: 1 }, assets: {} };

afterEach(() => vi.restoreAllMocks());

describe('requirements that somebody else changed meanwhile', () => {
    it('shows the other change and keeps it when I save mine', () => {
        const patch = vi.spyOn(router, 'patch').mockImplementation(() => {});
        const reload = vi.spyOn(router, 'reload').mockImplementation(() => {});
        const view = (value: DispatchJobViewModel) => (
            <ResourceRequirementEditor
                job={value}
                canEdit
                open
                onOpenChange={() => {}}
                modalOnly
            />
        );
        const { rerender } = render(view(job(1, none)));
        fireEvent.change(screen.getByLabelText('Crane operators'), {
            target: { value: '2' },
        });
        // The refusal brings the newer dispatch with it.
        rerender(view(job(2, driver)));
        fireEvent.click(
            screen.getByRole('button', { name: 'Save requirements' }),
        );
        expect(patch.mock.calls[0][1]).toMatchObject({ version: 1 });
        act(() => {
            patch.mock.calls[0][2]!.onError!({ version: 'Changed.' });
            void patch.mock.calls[0][2]!.onFinish!({} as never);
        });

        fireEvent.click(
            screen.getByRole('button', { name: 'Reload and reapply' }),
        );
        act(() => {
            void reload.mock.calls[0][0]!.onSuccess!({
                props: { job: job(2, driver) },
            } as never);
            void reload.mock.calls[0][0]!.onFinish!({} as never);
        });

        expect(screen.getByRole('status')).toHaveTextContent(
            'Someone else saved: Drivers 0 → 1.',
        );
        expect(screen.getByLabelText('Drivers')).toHaveValue(1);
        expect(screen.getByLabelText('Crane operators')).toHaveValue(2);

        fireEvent.click(
            screen.getByRole('button', { name: 'Save requirements' }),
        );
        expect(patch.mock.calls[1][1]).toMatchObject({
            version: 2,
            resource_requirements: {
                personnel: { driver: 1, crane_operator: 2 },
            },
        });
    });

    it('keeps my number where both changed the same count, and says so', () => {
        expect(
            mergeRequirements(
                driver,
                { personnel: { driver: 3 }, assets: {} },
                {
                    personnel: { driver: 2 },
                    assets: {},
                },
            ),
        ).toEqual({
            merged: { personnel: { driver: 3 }, assets: {} },
            theirs: ['Drivers 1 → 2 (you typed 3)'],
        });
    });
});

it('warns about a window that is already over', () => {
    const now = new Date('2026-12-29T12:00');
    expect(pastWindowWarning('2026-12-17T10:00', now)).toMatch(
        /already passed/,
    );
    expect(pastWindowWarning('2026-12-30T10:00', now)).toBeUndefined();
    expect(pastWindowWarning('', now)).toBeUndefined();
});
