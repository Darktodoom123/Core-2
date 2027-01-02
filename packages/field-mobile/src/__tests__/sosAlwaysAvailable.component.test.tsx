import {
    act,
    cleanup,
    fireEvent,
    render,
    waitFor,
} from '@testing-library/react-native/pure';
import * as Crypto from 'expo-crypto';
import React from 'react';
import { App } from '../../App';
import {
    canonicalJson,
    MemoryOutboxRepository,
} from '../storage/outboxRepository';
import type {
    OutboxCommand,
    OutboxCommandState,
    SosIncident,
    User,
} from '../types/index';

jest.setTimeout(30_000);

const operator: User = {
    id: 101,
    name: 'Mobile Operator',
    username: 'operator.one',
    email: 'operator@example.com',
    role: 'crane_operator',
    is_active: true,
};

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
    });

const savedSos = (
    state: OutboxCommandState,
    overrides: Partial<OutboxCommand> = {},
): OutboxCommand => {
    const at = new Date(Date.now() - 60 * 60_000).toISOString();

    return {
        id: 'old-sos',
        type: 'activate_sos',
        actorId: operator.id,
        jobId: null,
        assignmentId: null,
        payload: {
            category: 'site_accident',
            device_activated_at: at,
            location: null,
        },
        payloadHash: 'hash-old-sos',
        expectedVersion: null,
        priority: 'emergency',
        attempts: 5,
        state,
        createdAt: at,
        updatedAt: at,
        expiresAt: new Date(Date.parse(at) + 15 * 60_000).toISOString(),
        error:
            state === 'expired'
                ? {
                      code: 'SOS_EXPIRED',
                      message: 'Expired',
                      retryable: false,
                  }
                : state === 'unresolved'
                  ? {
                        code: 'OUTCOME_UNRESOLVED',
                        message: 'Unknown outcome',
                        retryable: false,
                    }
                  : null,
        ...overrides,
    } as OutboxCommand;
};

const openIncident = (overrides: Partial<SosIncident> = {}): SosIncident => ({
    id: 'incident-1',
    category: 'unclassified',
    status: 'acknowledged',
    delivery_state: 'acknowledged',
    device_activated_at: new Date(Date.now() - 10 * 60_000)
        .toISOString()
        .replace(/\.\d+Z$/, 'Z'),
    location: {
        latitude: 14.6,
        longitude: 121,
        captured_at: '2026-12-31T06:00:00Z',
    },
    responder: { name: 'Maria Santos' },
    ...overrides,
});

interface Server {
    triggers: { command_id?: string; device_activated_at: string }[];
    cancels: string[];
    incident: SosIncident | null;
    onTrigger?: () => Promise<Response> | Response;
}

const startApp = async (
    server: Server,
    saved: OutboxCommand[] = [],
    isOnline = true,
) => {
    const repository = new MemoryOutboxRepository();

    for (const command of saved) {
        await repository.save(command);
    }

    const fetchFn = async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = input.toString();
        const method = init?.method ?? 'GET';

        if (url.endsWith('/auth/me')) {
            return json({ data: operator });
        }

        if (url.endsWith('/sos-incidents/active')) {
            return json({ data: server.incident });
        }

        if (method === 'POST' && url.endsWith('/sos-incidents')) {
            server.triggers.push(JSON.parse(init?.body as string));

            return server.onTrigger
                ? server.onTrigger()
                : json({ data: server.incident }, 201);
        }

        if (method === 'POST' && url.endsWith('/cancel')) {
            server.cancels.push(url);

            return json({ data: { ...server.incident, status: 'cancelled' } });
        }

        if (url.includes('/safety/sos/configuration')) {
            return json({
                data: {
                    enabled: true,
                    automatic_retry_window_minutes: 15,
                    actions: [],
                },
            });
        }

        return json({ data: [] });
    };

    const view = await render(
        <App
            baseUrl="https://operations.core2.test"
            fetchFn={fetchFn as typeof fetch}
            networkMonitor={{
                fetchIsOnline: async () => isOnline,
                subscribe: (listener) => {
                    listener(isOnline);

                    return () => undefined;
                },
            }}
            outboxHasher={{ hash: async (envelope) => canonicalJson(envelope) }}
            outboxRepository={repository}
            showLaunch={false}
            tokenStorage={{
                getToken: async () => 'token',
                setToken: async () => undefined,
                clearToken: async () => undefined,
                getOfflineSession: async () => ({
                    user: operator,
                    verifiedAt: Date.now(),
                    allowanceHours: 24,
                    lastObservedTime: Date.now(),
                }),
                setOfflineSession: async () => undefined,
                clearOfflineSession: async () => undefined,
                stageTokenForRevocation: async () => undefined,
                getPendingRevocationToken: async () => null,
                clearPendingRevocationToken: async () => undefined,
            }}
        />,
    );
    const sosButton = await view.findByTestId('open-emergency-sos');
    await act(async () => {
        fireEvent.press(sosButton);
    });

    return { repository, view };
};

type View = Awaited<ReturnType<typeof startApp>>['view'];

const hold = async (view: View) => {
    await act(async () => {
        fireEvent(view.getByTestId('activate-emergency-sos'), 'pressIn');
    });
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 2_150));
    });
};

describe('An operator can always raise a new SOS', () => {
    let nextId = 0;

    beforeEach(() => {
        (Crypto.randomUUID as jest.Mock).mockImplementation(() => {
            nextId += 1;

            return `157849b3-e318-4892-88e6-${String(nextId).padStart(12, '0')}`;
        });
    });

    afterEach(async () => {
        await cleanup();
    });

    it.each([
        ['expired', 'Emergency not delivered'],
        ['unresolved', 'Emergency not confirmed'],
    ] as const)(
        'says an old alert is %s and still offers the hold, which sends a new one and keeps the old record',
        async (state, eyebrow) => {
            const server: Server = {
                triggers: [],
                cancels: [],
                incident: null,
            };
            const { repository, view } = await startApp(server, [
                savedSos(state),
            ]);

            await waitFor(() => expect(view.getByText(eyebrow)).toBeTruthy());
            expect(view.getByTestId('activate-emergency-sos')).toBeTruthy();

            server.onTrigger = () => {
                server.incident = openIncident({
                    status: 'active',
                    delivery_state: 'delivered',
                    responder: null,
                });

                return json({ data: server.incident }, 201);
            };
            await hold(view);

            await waitFor(() =>
                expect(view.getByText('Emergency alert active')).toBeTruthy(),
            );
            expect(server.triggers).toHaveLength(1);
            const saved = await repository.listForActor(operator.id);
            expect(saved.find((item) => item.id === 'old-sos')?.state).toBe(
                state,
            );
        },
    );

    it('stops promising to send an alert when its time runs out with no signal', async () => {
        const server: Server = { triggers: [], cancels: [], incident: null };
        const pressedAt = new Date(Date.now() - 15 * 60_000 + 6_000);
        const { repository, view } = await startApp(
            server,
            [
                savedSos('queued', {
                    attempts: 0,
                    createdAt: pressedAt.toISOString(),
                    updatedAt: pressedAt.toISOString(),
                    expiresAt: new Date(Date.now() + 6_000).toISOString(),
                }),
            ],
            false,
        );

        await waitFor(() =>
            expect(view.getByText('Emergency saved offline')).toBeTruthy(),
        );
        await waitFor(
            () =>
                expect(view.getByText('Emergency not delivered')).toBeTruthy(),
            { timeout: 10_000 },
        );
        expect(view.queryByText(/send automatically/)).toBeNull();
        expect(view.getByTestId('activate-emergency-sos')).toBeTruthy();
        expect((await repository.listForActor(operator.id))[0].state).toBe(
            'expired',
        );
    });

    it('checks again when the phone looks just before the alert runs out of time', async () => {
        const server: Server = { triggers: [], cancels: [], incident: null };
        const expiresAt = Date.now() + 6_000;
        const pressedAt = new Date(expiresAt - 15 * 60_000).toISOString();
        // The timer is set from Date.now(), so this makes it fire 100 ms early.
        // The time limit itself is checked with new Date(), which stays right.
        const realNow = Date.now.bind(Date);
        const clock = jest
            .spyOn(Date, 'now')
            .mockImplementation(() => realNow() + 100);

        try {
            const { view } = await startApp(
                server,
                [
                    savedSos('queued', {
                        attempts: 0,
                        createdAt: pressedAt,
                        updatedAt: pressedAt,
                        expiresAt: new Date(expiresAt).toISOString(),
                    }),
                ],
                false,
            );

            await waitFor(() =>
                expect(view.getByText('Emergency saved offline')).toBeTruthy(),
            );
            await waitFor(
                () =>
                    expect(
                        view.getByText('Emergency not delivered'),
                    ).toBeTruthy(),
                { timeout: 10_000 },
            );
            expect(server.triggers).toHaveLength(0);
        } finally {
            clock.mockRestore();
        }
    });

    it('can press SOS again while a manager is already responding', async () => {
        const server: Server = {
            triggers: [],
            cancels: [],
            incident: openIncident(),
        };
        const { view } = await startApp(server);

        await waitFor(() =>
            expect(view.getByText('A manager is responding')).toBeTruthy(),
        );
        expect(view.getByText('Hold to alert again')).toBeTruthy();

        server.onTrigger = () => {
            server.incident = {
                ...openIncident(),
                status: 'active',
                delivery_state: 'delivered',
                responder: null,
            };

            return json({ data: server.incident }, 201);
        };
        await hold(view);

        await waitFor(() => expect(server.triggers).toHaveLength(1));
        await waitFor(() =>
            expect(view.getByText(/^Pressed again .* sent$/)).toBeTruthy(),
        );
    });

    it('never cancels the first alert when a repeat press is called off', async () => {
        const server: Server = {
            triggers: [],
            cancels: [],
            incident: openIncident(),
        };
        let answer: (response: Response) => void = () => {};
        server.onTrigger = () =>
            new Promise<Response>((resolve) => {
                answer = resolve;
            });
        const { view } = await startApp(server);
        await waitFor(() =>
            expect(view.getByText('A manager is responding')).toBeTruthy(),
        );

        await hold(view);
        await act(async () => {
            fireEvent.press(view.getByTestId('sos-cancel-alert-btn'));
        });
        await act(async () => {
            answer(json({ data: server.incident }, 201));
            await new Promise((resolve) => setTimeout(resolve, 100));
        });

        expect(server.cancels).toEqual([]);
        expect(view.getByText(/could not be cancelled/)).toBeTruthy();
    });
});
