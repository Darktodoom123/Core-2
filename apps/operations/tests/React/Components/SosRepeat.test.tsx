import { router } from '@inertiajs/react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { describeSosStrip } from '@/components/sos/sos-helpers';
import { SosIncidentDetail } from '@/components/sos/sos-incident-detail';
import {
    SosFalseAlarmDialog,
    SosResolveModal,
} from '@/components/sos/sos-resolution-form';
import { SosResponseQueue } from '@/components/sos/sos-response-queue';
import {
    SosTopStrip,
    sosStripHeight,
    stripSegments,
} from '@/components/sos/sos-top-strip';
import type { SosIncidentViewModel } from '@/types/workspace';

vi.mock('@inertiajs/react', () => ({ router: { post: vi.fn() } }));
vi.mock('@/components/sos/sos-precise-map', () => ({ default: () => null }));

const at = (hours: number, minutes: number, seconds = 0) =>
    new Date(2026, 9, 8, hours, minutes, seconds).toISOString();
const now = new Date(2026, 9, 8, 16, 41).getTime();

function incident(
    overrides: Partial<SosIncidentViewModel> = {},
): SosIncidentViewModel {
    return {
        id: 'sos-1',
        reference: 'SOS-2026-0001',
        category: { value: 'site_accident', label: 'Site accident' },
        status: { value: 'active', label: 'Active' },
        note: 'First note',
        worker: { id: 7, name: 'Omar Operator', phone: null },
        received_at: at(16, 30),
        device_activated_at: null,
        escalation_due_at: at(16, 43),
        escalated_at: null,
        acknowledged_at: null,
        acknowledged_by: null,
        resolved_at: null,
        resolved_by: null,
        resolution_code: null,
        resolution_notes: null,
        cancelled_at: null,
        cancellation_reason: null,
        dispatch: { id: 3, reference: 'DSP-2', title: 'Lift', site: 'Pier 4' },
        asset: null,
        location: null,
        delivery_attempts: [],
        can_acknowledge: true,
        can_resolve: false,
        can_cancel: true,
        last_repeat_at: at(16, 40),
        repeat_count: 1,
        presses: [
            {
                at: at(16, 30),
                category: 'Site accident',
                note: 'First note',
                dispatch_reference: 'DSP-1',
                unit_code: null,
            },
            {
                at: at(16, 40),
                category: 'Unclassified',
                note: 'Second note',
                dispatch_reference: 'DSP-2',
                unit_code: 'CRN-9',
            },
        ],
        ...overrides,
    };
}

const acknowledged = {
    status: { value: 'acknowledged', label: 'Acknowledged' },
    acknowledged_at: at(16, 41),
    acknowledged_by: { id: 1, name: 'Mara', phone: null },
} satisfies Partial<SosIncidentViewModel>;

const strip = (incidents: SosIncidentViewModel[], time = now) => (
    <SosTopStrip
        incidents={incidents}
        onOpen={() => undefined}
        nowOverride={time}
    />
);

describe('SOS pressed again: strip', () => {
    it('says so first in the one line, without making the strip taller', () => {
        const { container } = render(strip([incident()]));
        const line = screen.getByText('Pressed again 16:40', {
            exact: false,
            selector: 'span span',
        });

        expect(line.parentElement!.textContent).toBe(
            'Pressed again 16:40 · Omar Operator · DSP-2 · Site accident · Job site: Pier 4',
        );
        expect(line.parentElement).toHaveClass(
            'max-[840px]:line-clamp-2',
            'min-[840px]:h-4',
        );
        expect(container.querySelector('#sos-alert-strip')).toHaveClass(
            'min-[840px]:h-10',
        );
        expect(sosStripHeight([incident()])).toBe('40px');
        expect(screen.getByRole('button').getAttribute('aria-label')).toContain(
            'pressed again 16:40, not acknowledged',
        );
    });

    it('names the day when the last press was not today, and keeps it while escalated', () => {
        const segments = stripSegments(
            [
                incident({
                    status: { value: 'escalated', label: 'Escalated' },
                    last_repeat_at: new Date(2026, 9, 7, 9, 5).toISOString(),
                }),
            ],
            false,
            null,
            'Escalated',
            now,
        );

        expect(segments?.repeatContext).toBe('Pressed again yesterday, 09:05');
    });

    it('drops it once acknowledged, and says nothing when SOS was pressed once', () => {
        const { rerender } = render(strip([incident(acknowledged)]));
        expect(screen.queryByText(/Pressed again/)).toBeNull();

        rerender(strip([incident({ last_repeat_at: null, repeat_count: 0 })]));
        expect(screen.queryByText(/Pressed again/)).toBeNull();
        expect(
            describeSosStrip([incident({ last_repeat_at: null })], now).status,
        ).toBe('11 min, not acknowledged');
    });
});

describe('SOS pressed again: announcement', () => {
    beforeEach(() => vi.useFakeTimers({ now }));
    afterEach(() => vi.useRealTimers());

    const spoken = () => {
        act(() => {
            vi.advanceTimersByTime(1);
        });

        return screen.getByRole('alert').textContent;
    };

    it('is spoken for each new press and not again on every check', () => {
        const once = incident({ last_repeat_at: null, repeat_count: 0 });
        const { rerender } = render(strip([once]));
        expect(spoken()).toBe('1 unresolved emergency incident.');

        rerender(strip([incident()]));
        expect(spoken()).toBe(
            'Omar Operator pressed SOS again at 16:40. 1 unresolved emergency incident.',
        );

        rerender(strip([incident({ last_repeat_at: at(16, 40, 30) })]));
        expect(spoken()).toContain('pressed SOS again at 16:40');

        rerender(
            strip([
                incident({
                    last_repeat_at: at(16, 40, 30),
                    ...acknowledged,
                }),
            ]),
        );
        expect(spoken()).toBe('1 unresolved emergency incident.');
    });

    it('warns again before the new deadline of a reopened incident', () => {
        const first = incident({
            last_repeat_at: null,
            escalation_due_at: at(16, 33),
        });
        const { rerender } = render(
            strip([first], new Date(2026, 9, 8, 16, 32, 45).getTime()),
        );
        expect(spoken()).toContain('less than 30 seconds');

        rerender(strip([incident({ ...acknowledged, last_repeat_at: null })]));
        expect(spoken()).not.toContain('less than 30 seconds');
        rerender(strip([incident()]));
        expect(spoken()).not.toContain('less than 30 seconds');

        rerender(
            strip([incident()], new Date(2026, 9, 8, 16, 42, 45).getTime()),
        );
        expect(spoken()).toContain('less than 30 seconds');
    });
});

describe('SOS pressed again: incident page', () => {
    it('shows the time in the header and lists every press, newest first', () => {
        vi.useFakeTimers({ now });
        render(<SosIncidentDetail incident={incident()} hideLocationMap />);
        vi.useRealTimers();

        expect(screen.getByText('Pressed again 16:40')).toBeVisible();
        const list = screen.getByRole('list', { name: 'SOS presses' });
        const items = within(list).getAllByRole('listitem');
        expect(items[0]).toHaveTextContent('16:40');
        expect(items[0]).toHaveTextContent('Second note');
        expect(items[0]).toHaveTextContent('DSP-2 · CRN-9');
        expect(items[1]).toHaveTextContent('16:30 First alert');
        expect(items[1]).toHaveTextContent('First note');
        expect(items[1]).toHaveTextContent('DSP-1');
        expect(screen.queryByText('Worker note')).toBeNull();
        expect(screen.getAllByText('First note')).toHaveLength(1);
    });

    it('says how many presses are not listed', () => {
        render(
            <SosIncidentDetail
                incident={incident({ repeat_count: 5 })}
                hideLocationMap
            />,
        );

        expect(screen.getByText('4 more presses are saved.')).toBeVisible();
    });

    it('keeps the plain worker note when SOS was pressed once', () => {
        render(
            <SosIncidentDetail
                incident={incident({
                    last_repeat_at: null,
                    repeat_count: 0,
                    presses: [],
                })}
                hideLocationMap
            />,
        );

        expect(screen.getByText('Worker note')).toBeVisible();
        expect(screen.queryByRole('list', { name: 'SOS presses' })).toBeNull();
    });

    it('marks the incident in the list', () => {
        vi.useFakeTimers({ now });
        render(<SosResponseQueue incidents={[incident()]} />);
        vi.useRealTimers();

        const row = within(
            screen.getByRole('list', { name: 'Active SOS incidents' }),
        ).getByRole('button');
        expect(row).toHaveTextContent('Pressed again 16:40');
    });
});

describe('SOS pressed again: closing the incident', () => {
    const refusal =
        'The operator pressed SOS again at 16:40. Read it before you close this.';
    const refuse = () =>
        act(() => {
            const options = vi.mocked(router.post).mock.lastCall?.[2];
            options?.onError?.({ repeat_count: refusal });
            options?.onFinish?.({} as never);
        });
    const once = incident({ last_repeat_at: null, repeat_count: 0 });

    beforeEach(() => vi.mocked(router.post).mockClear());

    it('sends the presses seen when the false alarm dialog opened, not those that came after', () => {
        const dialog = (value: SosIncidentViewModel, open: boolean) => (
            <SosFalseAlarmDialog
                incident={value}
                open={open}
                onClose={() => undefined}
            />
        );
        const { rerender } = render(dialog(once, false));
        rerender(dialog(incident({ repeat_count: 1 }), true));
        rerender(dialog(incident({ repeat_count: 2 }), true));
        fireEvent.change(screen.getByLabelText(/reason/i), {
            target: { value: 'Pocket press' },
        });
        const submit = () =>
            fireEvent.click(
                screen.getByRole('button', { name: 'Cancel as false alarm' }),
            );
        submit();

        expect(vi.mocked(router.post).mock.lastCall?.[1]).toEqual({
            cancellation_reason: 'Pocket press',
            repeat_count: 1,
        });
        refuse();
        expect(
            within(screen.getByRole('dialog')).getByRole('alert'),
        ).toHaveTextContent(refusal);
        expect(screen.getByLabelText(/reason/i)).toHaveValue('Pocket press');

        rerender(dialog(incident({ repeat_count: 2 }), false));
        rerender(dialog(incident({ repeat_count: 2 }), true));
        submit();
        expect(vi.mocked(router.post).mock.lastCall?.[1]).toMatchObject({
            repeat_count: 2,
        });
    });

    it('does the same when the incident is resolved', () => {
        const modal = (value: SosIncidentViewModel) => (
            <SosResolveModal incident={value} open onClose={() => undefined} />
        );
        const { rerender } = render(modal(once));
        rerender(modal(incident()));
        fireEvent.click(screen.getByLabelText('Worker safe'));
        fireEvent.change(screen.getByLabelText(/what happened/i), {
            target: { value: 'Safe' },
        });
        fireEvent.click(
            screen.getByRole('button', { name: 'Resolve incident' }),
        );

        expect(vi.mocked(router.post).mock.lastCall?.[1]).toEqual({
            resolution_code: 'worker_safe',
            resolution_notes: 'Safe',
            repeat_count: 0,
        });
        refuse();
        expect(screen.getByText(refusal)).toBeVisible();
    });
});

describe('SOS dialog and another open incident', () => {
    it('never moves an open dialog to another incident when its own is closed elsewhere', () => {
        const other = incident({ id: 'other' });
        const { rerender } = render(
            <SosResponseQueue incidents={[incident(), other]} />,
        );
        fireEvent.click(screen.getByRole('button', { name: /more/i }));
        fireEvent.click(screen.getByRole('menuitem', { name: /false alarm/i }));
        expect(screen.getByRole('dialog')).toBeVisible();

        rerender(<SosResponseQueue incidents={[other]} />);

        expect(screen.queryByRole('dialog')).toBeNull();
    });
});

describe('SOS pressed again: on another open incident', () => {
    const lead = incident({ id: 'lead', last_repeat_at: null });
    const other = (overrides: Partial<SosIncidentViewModel> = {}) =>
        incident({ id: 'other', received_at: at(16, 35), ...overrides });

    it('is named beside the count where the line has room, and always for a screen reader', () => {
        const { container } = render(strip([lead, other()]));

        const named = screen.getByText(', pressed again 16:40');
        expect(named).toHaveClass('hidden', 'xl:inline');
        expect(named.parentElement).toHaveTextContent(
            '+1 more, pressed again 16:40',
        );
        expect(named.parentElement).toHaveClass('whitespace-nowrap');
        expect(container.querySelector('#sos-alert-strip')).toHaveClass(
            'min-[840px]:h-10',
        );
        expect(screen.getByRole('button').getAttribute('aria-label')).toContain(
            '+1 more, pressed again 16:40',
        );
    });

    it('is left out once that incident is acknowledged', () => {
        render(strip([lead, other(acknowledged)]));

        expect(screen.queryByText(/pressed again/i)).toBeNull();
    });
});
