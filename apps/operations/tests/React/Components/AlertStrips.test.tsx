import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SosHeaderBadge } from '@/components/sos/sos-header-badge';
import {
    SOS_ESCALATED_COPY,
    describeSosEscalation,
    describeSosStrip,
    formatSosMinutes,
} from '@/components/sos/sos-helpers';
import { SosTopStrip } from '@/components/sos/sos-top-strip';
import {
    describeTrackingOutage,
    TrackingStrip,
} from '@/components/workspace/tracking-strip';
import type { SosIncidentViewModel } from '@/types/workspace';

// Local wall-clock times keep the HH:MM assertions independent of the runner's zone.
const now = new Date(2026, 9, 8, 13, 50).getTime();
const at = (hours: number, minutes: number) =>
    new Date(2026, 9, 8, hours, minutes).toISOString();

function incident(
    overrides: Partial<SosIncidentViewModel> = {},
): SosIncidentViewModel {
    return {
        id: 'sos-1',
        category: { value: 'site_accident', label: 'Site accident' },
        status: { value: 'escalated', label: 'Escalated' },
        note: null,
        worker: { id: 7, name: 'Browser Crane Operator', phone: null },
        received_at: at(13, 42),
        device_activated_at: null,
        escalation_due_at: null,
        escalated_at: at(13, 45),
        acknowledged_at: null,
        acknowledged_by: null,
        resolved_at: null,
        resolved_by: null,
        resolution_code: null,
        resolution_notes: null,
        cancelled_at: null,
        cancellation_reason: null,
        dispatch: {
            id: 3,
            reference: 'R6-BROWSER-003',
            title: 'Lift',
            site: 'Pier 4 yard',
        },
        asset: null,
        location: null,
        delivery_attempts: [],
        can_acknowledge: true,
        can_resolve: true,
        can_cancel: false,
        ...overrides,
    };
}

describe('tracking strip copy', () => {
    it('states the consequence and when the last position arrived', () => {
        expect(describeTrackingOutage(at(13, 41), now)).toEqual({
            headline: 'Live tracking is offline.',
            detail: 'Crew and equipment positions are hidden until it reconnects. Last position received 13:41 (9 min ago).',
            short: 'Positions hidden. Last 13:41.',
        });
    });

    it('says when no position has ever arrived', () => {
        expect(describeTrackingOutage(null, now)).toEqual({
            headline: 'Live tracking is offline.',
            detail: 'Crew and equipment positions are hidden until it reconnects. No position has been received yet.',
            short: 'Positions hidden.',
        });
    });

    it('describes recent and older positions in plain time', () => {
        expect(describeTrackingOutage(at(13, 50), now).detail).toContain(
            '13:50 (just now)',
        );
        expect(describeTrackingOutage(at(12, 5), now).detail).toContain(
            '12:05 (1 h 45 min ago)',
        );
    });

    it('renders only while the tracking service is unavailable', () => {
        const { rerender, container } = render(
            <TrackingStrip
                tracking={{ service_available: true, latest_received_at: null }}
                refreshing={false}
                onRetry={() => undefined}
            />,
        );
        expect(container).toBeEmptyDOMElement();

        rerender(
            <TrackingStrip
                tracking={undefined}
                refreshing={false}
                onRetry={() => undefined}
            />,
        );
        expect(container).toBeEmptyDOMElement();
    });

    it('announces politely and retries through the existing refresh', () => {
        const onRetry = vi.fn();
        const { rerender } = render(
            <TrackingStrip
                tracking={{
                    service_available: false,
                    latest_received_at: at(13, 41),
                }}
                refreshing={false}
                onRetry={onRetry}
                now={now}
            />,
        );
        const strip = screen.getByRole('status');

        expect(strip).toHaveTextContent('Live tracking is offline.');
        expect(strip).toHaveTextContent('Last position received 13:41');
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(onRetry).toHaveBeenCalledTimes(1);

        rerender(
            <TrackingStrip
                tracking={{
                    service_available: false,
                    latest_received_at: at(13, 41),
                }}
                refreshing
                onRetry={onRetry}
                now={now}
            />,
        );
        expect(
            screen.getByRole('button', { name: 'Retrying…' }),
        ).toBeDisabled();
    });
});

describe('SOS strip', () => {
    it('formats incident age in minutes and hours', () => {
        expect(formatSosMinutes(at(13, 50), now)).toBe('just now');
        expect(formatSosMinutes(at(13, 42), now)).toBe('8 min');
        expect(formatSosMinutes(at(12, 45), now)).toBe('1 h 5 min');
        expect(formatSosMinutes('', now)).toBe('age unknown');
    });

    it('describes what, who, where, age and state of the most urgent incident', () => {
        expect(describeSosStrip([incident()], now)).toEqual({
            what: 'SOS: Site accident',
            detail: 'Browser Crane Operator · Job site: Pier 4 yard',
            status: '8 min, escalated, not acknowledged',
            more: 0,
        });
    });

    it('puts escalated incidents first and counts the rest', () => {
        const acknowledged = incident({
            id: 'sos-2',
            status: { value: 'acknowledged', label: 'Acknowledged' },
            received_at: at(13, 0),
            acknowledged_at: at(13, 5),
            dispatch: null,
            location: {
                latitude: null,
                longitude: null,
                accuracy_metres: null,
                captured_at: null,
                freshness_status: 'fresh',
                context: null,
                place: {
                    status: 'resolved',
                    primary: 'North gate',
                    secondary: null,
                    provider: null,
                },
            },
        });
        const strip = describeSosStrip([acknowledged, incident()], now);

        expect(strip.what).toBe('SOS: Site accident');
        expect(strip.more).toBe(1);
        expect(describeSosStrip([acknowledged], now)).toEqual({
            what: 'SOS: Site accident',
            detail: 'Browser Crane Operator · North gate',
            status: '50 min, acknowledged, not resolved',
            more: 0,
        });
        expect(
            describeSosStrip(
                [incident({ status: { value: 'active', label: 'Active' } })],
                now,
            ).status,
        ).toBe('8 min, not acknowledged');
    });
});

describe('SOS header badge', () => {
    it('shows a compact red SOS badge that opens the incident queue', () => {
        const onOpen = vi.fn();
        render(<SosHeaderBadge incidents={[incident()]} onOpen={onOpen} />);
        const badge = screen.getByRole('button', {
            name: /SOS: Site accident · Browser Crane Operator · Job site: Pier 4 yard · .*escalated, not acknowledged\. Open SOS incident$/,
        });

        expect(badge).toHaveTextContent('SOS');
        expect(badge).toHaveTextContent('R6-BROWSER-003');
        expect(badge).toHaveClass('bg-danger-solid');

        fireEvent.click(badge);

        expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it('counts several incidents and offers to open them all', () => {
        render(
            <SosHeaderBadge
                incidents={[incident(), incident({ id: 'sos-2' })]}
                onOpen={() => undefined}
            />,
        );

        const badge = screen.getByRole('button', {
            name: /\+1 more\. Open SOS incidents \(2\)$/,
        });
        expect(badge).toHaveTextContent('SOS');
        expect(badge).toHaveTextContent('+1');
    });

    it('renders no badge while nothing is unresolved', () => {
        render(<SosHeaderBadge incidents={[]} onOpen={() => undefined} />);

        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
});

describe('describeSosEscalation & SosTopStrip phases', () => {
    it('returns all 5 escalation phases in order', () => {
        const activeBase = incident({
            status: { value: 'active', label: 'Active' },
            received_at: at(13, 47),
            escalation_due_at: at(13, 50),
            escalated_at: null,
        });

        expect(
            describeSosEscalation(
                [activeBase],
                new Date(2026, 9, 8, 13, 47, 30).getTime(),
            ),
        ).toEqual({
            phase: 'arrival',
            remainingSeconds: 150,
            countdownLabel: 'escalates in 2:30',
            escalatedCopy: null,
        });

        expect(
            describeSosEscalation(
                [activeBase],
                new Date(2026, 9, 8, 13, 48, 30).getTime(),
            ),
        ).toEqual({
            phase: 'escalating',
            remainingSeconds: 90,
            countdownLabel: 'escalates in 1:30',
            escalatedCopy: null,
        });

        expect(
            describeSosEscalation(
                [activeBase],
                new Date(2026, 9, 8, 13, 49, 40).getTime(),
            ),
        ).toEqual({
            phase: 'final-30s',
            remainingSeconds: 20,
            countdownLabel: 'escalates in 0:20',
            escalatedCopy: null,
        });

        expect(describeSosEscalation([incident()], now)).toEqual({
            phase: 'escalated',
            remainingSeconds: 0,
            countdownLabel: null,
            escalatedCopy: SOS_ESCALATED_COPY,
        });

        expect(
            describeSosEscalation(
                [
                    incident({
                        status: {
                            value: 'acknowledged',
                            label: 'Acknowledged',
                        },
                    }),
                ],
                now,
            ),
        ).toEqual({
            phase: 'acknowledged',
            remainingSeconds: null,
            countdownLabel: null,
            escalatedCopy: null,
        });
    });

    it('highlights final-30s phase and triggers one-shot assertive warning', () => {
        const activeFinal = incident({
            id: 'sos-final',
            status: { value: 'active', label: 'Active' },
            received_at: at(13, 47),
            escalation_due_at: at(13, 50),
            escalated_at: null,
        });
        render(
            <SosTopStrip
                incidents={[activeFinal]}
                onOpen={() => undefined}
                nowOverride={new Date(2026, 9, 8, 13, 49, 45).getTime()}
            />,
        );

        const strip = document.getElementById('sos-alert-strip');
        expect(strip).toHaveAttribute('data-sos-phase', 'final-30s');
        expect(strip).toHaveClass('bg-sos-final', 'ring-white');
        // v3 strip line capitalises the countdown: "… · Escalates in 0:15".
        expect(strip).toHaveTextContent('Escalates in 0:15');
        expect(
            screen.getByRole('button', { name: /^SOS:/ }),
        ).toHaveAccessibleName(/not acknowledged · escalates in 0:15/);
    });

    it('opens SOS on Alt+S shortcut and supports compact header pill mode', () => {
        const onOpen = vi.fn();
        render(
            <SosTopStrip
                incidents={[incident(), incident({ id: 'sos-2' })]}
                onOpen={onOpen}
                compact
                nowOverride={now}
            />,
        );

        const strip = document.getElementById('sos-alert-strip');
        expect(strip).toHaveAttribute('data-sos-phase', 'collapsed');
        const pillButton = screen.getByRole('button', {
            name: /Open SOS incidents \(2\)/i,
        });
        expect(pillButton).toHaveClass(
            'min-h-11',
            'min-[840px]:h-8',
            'bg-danger-solid',
        );

        fireEvent.keyDown(window, { key: 's', altKey: true });
        expect(onOpen).toHaveBeenCalledTimes(1);
        expect(document.documentElement.dataset.hasSos).toBeUndefined();
    });

    it('sets data-has-sos="true" on documentElement while the top strip is rendered and cleans up when cleared or unmounted', () => {
        const active = incident();
        const acknowledged = incident({
            id: 'sos-ack',
            status: { value: 'acknowledged', label: 'Acknowledged' },
            acknowledged_at: at(13, 46),
        });

        const { rerender, unmount } = render(
            <SosTopStrip
                incidents={[active]}
                onOpen={() => undefined}
                nowOverride={now}
            />,
        );

        expect(document.documentElement.dataset.hasSos).toBe('true');

        // Acknowledged top strip still occupies height (24px desktop / 44px mobile).
        rerender(
            <SosTopStrip
                incidents={[acknowledged]}
                onOpen={() => undefined}
                nowOverride={now}
            />,
        );
        expect(document.documentElement.dataset.hasSos).toBe('true');

        // Clearing all incidents removes the attribute.
        rerender(
            <SosTopStrip
                incidents={[]}
                onOpen={() => undefined}
                nowOverride={now}
            />,
        );
        expect(document.documentElement.dataset.hasSos).toBeUndefined();

        // Re-activating sets it again, and unmounting cleans it up.
        rerender(
            <SosTopStrip
                incidents={[active]}
                onOpen={() => undefined}
                nowOverride={now}
            />,
        );
        expect(document.documentElement.dataset.hasSos).toBe('true');

        unmount();
        expect(document.documentElement.dataset.hasSos).toBeUndefined();
    });

    it('keeps the person, job and unit readable on a phone and reserves the height the strip takes', () => {
        const observed: Element[] = [];
        vi.stubGlobal(
            'ResizeObserver',
            class {
                constructor(private callback: () => void) {}
                observe(element: Element) {
                    observed.push(element);
                    this.callback();
                }
                disconnect() {}
            },
        );
        const height = vi
            .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
            .mockReturnValue(56);
        const acknowledged = incident({
            status: { value: 'acknowledged', label: 'Acknowledged' },
            acknowledged_at: at(13, 46),
            asset: { id: 5, code: 'CRN-205', name: 'Liebherr' },
        });

        const { unmount } = render(
            <SosTopStrip
                incidents={[acknowledged]}
                onOpen={() => undefined}
                nowOverride={now}
            />,
        );

        const context = screen.getByText(
            /Browser Crane Operator · R6-BROWSER-003 · CRN-205/,
        );
        expect(context).toHaveClass('basis-full', 'break-words');
        expect(context).not.toHaveClass('h-4', 'overflow-hidden', 'truncate');
        const strip = document.getElementById('sos-alert-strip')!;
        expect(strip).toHaveClass('min-h-11');
        expect(strip).not.toHaveClass('h-11');
        expect(observed).toContain(strip);
        expect(
            document.documentElement.style.getPropertyValue(
                '--sos-strip-offset',
            ),
        ).toBe('56px');

        unmount();
        expect(
            document.documentElement.style.getPropertyValue(
                '--sos-strip-offset',
            ),
        ).toBe('');
        height.mockRestore();
        vi.unstubAllGlobals();
    });

    it('keeps the reason and job site on a phone, after the person and unit, on two wrapping lines', () => {
        render(
            <SosTopStrip
                incidents={[
                    incident({ asset: { id: 5, code: 'CRN-205', name: 'L' } }),
                ]}
                onOpen={() => undefined}
                nowOverride={now}
            />,
        );

        const reason = screen.getByText('Site accident', {
            exact: false,
            selector: '#sos-alert-strip span span',
        });
        const site = screen.getByText('Job site: Pier 4 yard', {
            exact: false,
            selector: '#sos-alert-strip span span',
        });
        const context = reason.parentElement!;
        expect(context).toHaveClass('basis-full', 'max-[840px]:line-clamp-2');
        expect(context.textContent).toBe(
            'Browser Crane Operator · R6-BROWSER-003 · CRN-205 · Site accident · Job site: Pier 4 yard',
        );
        expect(reason).not.toHaveClass('hidden');
        expect(site).not.toHaveClass('hidden');
    });

    it('pins the countdown cue outside truncation and targets the lead incident for final-30s announcements', async () => {
        const newer = incident({
            id: 'sos-newer',
            status: { value: 'active', label: 'Active' },
            worker: { id: 8, name: 'Newer Operator', phone: null },
            received_at: at(13, 49),
            escalation_due_at: at(13, 52),
            escalated_at: null,
        });
        const olderUrgent = incident({
            id: 'sos-older-urgent',
            status: { value: 'active', label: 'Active' },
            worker: { id: 9, name: 'Alex Reyes', phone: null },
            received_at: at(13, 47),
            escalation_due_at: at(13, 50),
            escalated_at: null,
        });

        const { container } = render(
            <SosTopStrip
                incidents={[newer, olderUrgent]}
                onOpen={() => undefined}
                nowOverride={new Date(2026, 9, 8, 13, 49, 45).getTime()}
            />,
        );

        const urgentCue = container.querySelector(
            '[data-sos-urgent-cue="true"]',
        );
        expect(urgentCue).not.toBeNull();
        expect(urgentCue).toHaveTextContent('Escalates in 0:15');
        expect(urgentCue?.className).toContain('shrink-0');
        expect(urgentCue?.closest('.truncate')).toBeNull();

        await vi.waitFor(() => {
            const liveAlert = container.querySelector('[role="alert"]');
            expect(liveAlert).toHaveTextContent(/less than 30 seconds/i);
        });
    });
});
