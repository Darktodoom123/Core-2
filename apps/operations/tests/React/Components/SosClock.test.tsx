import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SosIncidentViewModel } from '@/types/workspace';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const OPENED = Date.UTC(2026, 11, 28, 4, 0);

function incidentAt(
    receivedMs: number,
    serverNowMs = receivedMs,
): SosIncidentViewModel {
    return {
        id: 'sos-1',
        category: { value: 'site_accident', label: 'Site accident' },
        status: { value: 'active', label: 'Active' },
        note: null,
        worker: { id: 7, name: 'Arturo Domingo', phone: null },
        received_at: new Date(receivedMs).toISOString(),
        server_now: new Date(serverNowMs).toISOString(),
        device_activated_at: null,
        escalation_due_at: new Date(receivedMs + 3 * MINUTE).toISOString(),
        escalated_at: null,
        acknowledged_at: null,
        acknowledged_by: null,
        resolved_at: null,
        resolved_by: null,
        resolution_code: null,
        resolution_notes: null,
        cancelled_at: null,
        cancellation_reason: null,
        dispatch: null,
        asset: null,
        location: null,
        delivery_attempts: [],
        can_acknowledge: true,
        can_resolve: true,
        can_cancel: false,
    };
}

/** The strip in the shell and the countdown on the SOS page, on a fresh page load. */
async function openPage() {
    vi.resetModules();
    const { SosTopStrip } = await import('@/components/sos/sos-top-strip');
    const { AcknowledgementCountdown, LiveAge } =
        await import('@/components/sos/sos-incident-detail.parts');

    return function Page({ incidents }: { incidents: SosIncidentViewModel[] }) {
        return (
            <>
                <SosTopStrip incidents={incidents} onOpen={() => undefined} />
                {incidents.map((incident) => (
                    <div key={incident.id} data-testid="page">
                        <LiveAge value={incident.received_at} />
                        <AcknowledgementCountdown
                            dueAt={incident.escalation_due_at}
                            escalatedAt={null}
                        />
                    </div>
                ))}
            </>
        );
    };
}

function expectBothToSay(clock: string) {
    expect(document.querySelector('[data-sos-urgent-cue]')?.textContent).toBe(
        `Escalates in ${clock}`,
    );
    expect(screen.getByRole('timer')).toHaveTextContent(
        `Acknowledge within ${clock}`,
    );
}

describe('SOS clock', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(OPENED);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('is right at once for an SOS that arrives in a tab open for hours', async () => {
        const Page = await openPage();
        const { rerender } = render(<Page incidents={[]} />);
        const arrived = OPENED + 2 * HOUR + 43 * MINUTE;

        vi.setSystemTime(arrived);
        rerender(<Page incidents={[incidentAt(arrived)]} />);

        expectBothToSay('3:00');
        expect(screen.getByTestId('page')).toHaveTextContent('0s old');
    });

    it.each([
        ['behind', -3 * HOUR],
        ['ahead', 3 * HOUR],
    ])(
        'uses the server time when the clock of the device is %s',
        async (_, drift) => {
            const Page = await openPage();
            const { rerender } = render(<Page incidents={[]} />);

            vi.setSystemTime(OPENED + drift);
            rerender(
                <Page incidents={[incidentAt(OPENED - 32_000, OPENED)]} />,
            );

            expectBothToSay('2:28');
            act(() => vi.advanceTimersByTime(10_000));
            expectBothToSay('2:18');
        },
    );

    it('is right when the laptop wakes, before any timer has run', async () => {
        const Page = await openPage();
        render(<Page incidents={[incidentAt(OPENED)]} />);

        vi.setSystemTime(OPENED + 2 * MINUTE);
        act(() => {
            document.dispatchEvent(new Event('visibilitychange'));
        });

        expectBothToSay('1:00');
    });

    it('does not trust one answer that was held up while the laptop slept', async () => {
        const Page = await openPage();
        const { rerender } = render(<Page incidents={[incidentAt(OPENED)]} />);

        // Sent one minute in, only read another minute later.
        vi.setSystemTime(OPENED + 2 * MINUTE);
        rerender(<Page incidents={[incidentAt(OPENED, OPENED + MINUTE)]} />);

        expectBothToSay('1:00');
    });

    it('follows the server again when two answers agree that this clock moved', async () => {
        const Page = await openPage();
        const { rerender } = render(<Page incidents={[incidentAt(OPENED)]} />);

        // The device clock jumps one minute ahead of the server.
        vi.setSystemTime(OPENED + 70_000);
        rerender(<Page incidents={[incidentAt(OPENED, OPENED + 10_000)]} />);
        vi.setSystemTime(OPENED + 80_000);
        rerender(<Page incidents={[incidentAt(OPENED, OPENED + 20_000)]} />);

        expectBothToSay('2:40');
    });
});
