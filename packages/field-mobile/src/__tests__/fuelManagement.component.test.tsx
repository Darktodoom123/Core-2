import {
    act,
    cleanup,
    fireEvent,
    render,
    renderHook,
    waitFor,
    within,
} from '@testing-library/react-native/pure';
import * as ImagePicker from 'expo-image-picker';
import React from 'react';
import { StyleSheet } from 'react-native';
import { QueuedFuelRequestItem } from '../components/fuel/fuel-request-detail';
import {
    fuelErrorMessage,
    useFuelManagement,
} from '../hooks/useFuelManagement';
import type { FuelCommandQueue } from '../hooks/useFuelManagement';
import { FuelScreen } from '../screens/FuelScreen';
import type { FieldApiClient } from '../services/apiClient';
import { ApiClientError } from '../services/apiClient';
import {
    CommandOutboxManager,
    OutboxCommandError,
} from '../services/commandOutbox';
import { durableAttachmentStorage } from '../services/durableAttachmentStorage';
import { emptyFuelDraft } from '../storage/fuelDraftStore';
import type {
    FuelDraft,
    FuelDraftStore,
    FuelLogDraft,
} from '../storage/fuelDraftStore';
import {
    canonicalJson,
    MemoryOutboxRepository,
} from '../storage/outboxRepository';
import { lightThemeColors } from '../theme/tokens';
import type {
    FuelApi,
    FuelOfflineSnapshot,
    MobileFuelRequest,
} from '../types/fuel';
import type { OutboxCommand } from '../types/index';

jest.mock('expo-image-picker', () => ({
    requestCameraPermissionsAsync: jest
        .fn()
        .mockResolvedValue({ status: 'granted' }),
    requestMediaLibraryPermissionsAsync: jest
        .fn()
        .mockResolvedValue({ status: 'granted' }),
    launchCameraAsync: jest
        .fn()
        .mockResolvedValue({ canceled: true, assets: [] }),
    launchImageLibraryAsync: jest.fn().mockResolvedValue({
        canceled: false,
        assets: [
            {
                uri: 'file:///fuel-receipt.jpg',
                fileName: 'fuel-receipt.jpg',
                fileSize: 1024,
            },
        ],
    }),
}));

const request: MobileFuelRequest = {
    id: 10,
    reference: 'FUEL-10',
    client_request_id: null,
    quantity_litres: '50.00',
    fuel_type: 'diesel',
    purpose: 'Site work',
    status: 'submitted',
    decision_reason: null,
    operational_asset_id: 2,
    dispatch_job_id: null,
    asset: { id: 2, code: 'CRN-2', name: 'Crane', meter_type: 'engine_hours' },
    job: null,
    logs: [],
    can_record: false,
    created_at: '2026-09-07T04:00:00Z',
};

function setup(initial: MobileFuelRequest[] = []) {
    let serverRequests = [...initial];
    const api: jest.Mocked<FuelApi> = {
        fetchFuelOptions: jest.fn().mockResolvedValue({
            can_request: true,
            assets: [request.asset],
            jobs: [],
        }),
        fetchFuelRequests: jest.fn(async () => ({
            items: [...serverRequests],
            nextPage: null,
        })),
        fetchFuelRequest: jest.fn(
            async (id) =>
                serverRequests.find((item) => item.id === id) ?? request,
        ),
        createFuelRequest: jest.fn(async (payload) => {
            const created = {
                ...request,
                client_request_id: payload.client_request_id,
            };
            serverRequests = [created, ...serverRequests];

            return created;
        }),
        recordFuel: jest.fn(async (id, _payload, receipt) => {
            const updated = {
                ...(serverRequests.find((item) => item.id === id) ?? request),
                status: 'logged' as const,
                can_record: false,
                logs: [
                    {
                        id: 1,
                        quantity_litres: '49.00',
                        recorded_at: '2026-09-07T04:00:00Z',
                        total_cost: '2500',
                        odometer_km: null,
                        hour_meter: '100.5',
                        fuel_station: 'Station',
                        is_anomaly: false,
                        anomaly_reason: null,
                        has_receipt: !!receipt,
                    },
                ],
            };
            serverRequests = serverRequests.map((item) =>
                item.id === id ? updated : item,
            );

            return updated;
        }),
    };
    const drafts = new Map<number, FuelDraft>();
    const logDrafts = new Map<string, FuelLogDraft>();
    const offlineCache = new Map<number, FuelOfflineSnapshot>();
    const store: FuelDraftStore = {
        read: jest.fn(async (id) => drafts.get(id) ?? null),
        write: jest.fn(async (id, value) => {
            drafts.set(id, structuredClone(value));
        }),
        remove: jest.fn(async (id) => {
            drafts.delete(id);
        }),
        readOfflineSnapshot: jest.fn(
            async (id) =>
                offlineCache.get(id) ?? {
                    options: {
                        can_request: true,
                        assets: [request.asset!],
                        jobs: [],
                    },
                    requests: [...initial],
                    nextPage: null,
                    syncedAt: '2026-09-07T04:15:00Z',
                },
        ),
        writeOfflineSnapshot: jest.fn(async (id, snapshot) => {
            offlineCache.set(id, structuredClone(snapshot));
        }),
        saveFuelLogDraft: jest.fn(async (actorId, requestId, value) => {
            logDrafts.set(`${actorId}:${requestId}`, structuredClone(value));
        }),
        loadFuelLogDraft: jest.fn(
            async (actorId, requestId) =>
                logDrafts.get(`${actorId}:${requestId}`) ?? null,
        ),
        clearFuelLogDraft: jest.fn(async (actorId, requestId) => {
            logDrafts.delete(`${actorId}:${requestId}`);
        }),
    };

    const commands: OutboxCommand[] = [];
    const listeners = new Set<(items: OutboxCommand[]) => void>();
    let commandSequence = 0;
    const publish = () => {
        for (const listener of listeners) {
            listener([...commands]);
        }
    };
    const addCommand = async (
        type: 'submit_fuel_request' | 'record_fuel_log',
        payload: Record<string, unknown>,
    ): Promise<OutboxCommand> => {
        const existing = commands.find(
            (item) =>
                item.type === type &&
                item.state !== 'completed' &&
                JSON.stringify(item.payload) === JSON.stringify(payload),
        );

        if (existing) {
            return existing;
        }

        commandSequence += 1;
        const id = `00000000-0000-4000-8000-${String(commandSequence).padStart(12, '0')}`;
        const command: OutboxCommand = {
            id,
            actorId: 3,
            type,
            payload,
            payloadHash: JSON.stringify(payload),
            state: 'queued',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            attempts: 0,
        };
        commands.push(command);
        publish();

        return command;
    };
    const commandOutbox: FuelCommandQueue = {
        enqueueSubmitFuelRequest: jest.fn((payload) =>
            addCommand(
                'submit_fuel_request',
                payload as unknown as Record<string, unknown>,
            ),
        ),
        enqueueRecordFuelLog: jest.fn((payload) =>
            addCommand(
                'record_fuel_log',
                payload as unknown as Record<string, unknown>,
            ),
        ),
        getCommand: jest.fn((id) => commands.find((item) => item.id === id)),
        getCommands: jest.fn(() => [...commands]),
        subscribe: jest.fn((listener) => {
            listeners.add(listener);
            listener([...commands]);

            return () => listeners.delete(listener);
        }),
    };
    const syncQueue = jest.fn(async () => {
        for (const command of commands) {
            if (command.state !== 'queued' && command.state !== 'failed') {
                continue;
            }

            command.state = 'syncing';
            command.attempts += 1;
            publish();

            try {
                if (command.type === 'submit_fuel_request') {
                    await api.createFuelRequest(
                        command.payload as unknown as Parameters<
                            FuelApi['createFuelRequest']
                        >[0],
                        command.id,
                    );
                } else {
                    const log = command.payload as unknown as {
                        fuel_request_id: number;
                        details: Parameters<FuelApi['recordFuel']>[1];
                        receipt?: Parameters<FuelApi['recordFuel']>[2];
                    };
                    await api.recordFuel(
                        log.fuel_request_id,
                        log.details,
                        log.receipt,
                        command.id,
                    );
                }

                command.state = 'completed';
                command.completedAt = new Date().toISOString();
                command.error = null;
            } catch (error) {
                command.state = 'failed';
                command.error = {
                    message:
                        error instanceof ApiClientError
                            ? Object.values(error.validationErrors ?? {})
                                  .flat()
                                  .join('\n') || error.message
                            : error instanceof Error
                              ? error.message
                              : 'Sync failed.',
                    code:
                        error instanceof ApiClientError
                            ? `HTTP_${error.status}`
                            : 'NETWORK_ERROR',
                    retryable: true,
                };
            }

            command.updatedAt = new Date().toISOString();
            publish();
        }
    });

    return { api, store, drafts, logDrafts, commandOutbox, syncQueue };
}

async function renderFuelScreen({
    api,
    store,
    commandOutbox,
    syncQueue,
    isOnline,
}: {
    api: jest.Mocked<FuelApi>;
    store: FuelDraftStore;
    commandOutbox: FuelCommandQueue;
    syncQueue: () => Promise<unknown>;
    isOnline: boolean;
}) {
    return render(
        <FuelScreen
            actorId={3}
            apiClient={api}
            commandOutbox={commandOutbox}
            draftStore={store}
            isOnline={isOnline}
            isOutboxReady
            onBack={jest.fn()}
            syncQueue={syncQueue}
        />,
    );
}

afterEach(async () => {
    await cleanup();
});

it('submits a mobile request only after persisting its retry identity', async () => {
    const { api, store, commandOutbox, syncQueue } = setup();
    const screen = await renderFuelScreen({
        api,
        store,
        commandOutbox,
        syncQueue,
        isOnline: true,
    });
    await waitFor(() =>
        expect(
            screen.getByRole('button', { name: 'Request fuel' }),
        ).toBeEnabled(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Request fuel' }));
    await fireEvent.changeText(
        screen.getByLabelText('Requested quantity (liters)'),
        '50',
    );
    await fireEvent.changeText(screen.getByLabelText('Purpose'), 'Site work');
    await fireEvent.press(
        screen.getByRole('button', { name: 'Submit fuel request' }),
    );
    await waitFor(() =>
        expect(
            screen.getByText('FUEL-10 submitted to the office.'),
        ).toBeTruthy(),
    );
    expect(api.createFuelRequest).toHaveBeenCalledWith(
        expect.objectContaining({
            quantity_litres: 50,
            purpose: 'Site work',
            client_request_id: expect.any(String),
        }),
        expect.any(String),
    );
    expect(store.write).toHaveBeenCalledWith(
        3,
        expect.objectContaining({
            pending: expect.objectContaining({ quantity_litres: 50 }),
        }),
    );
    expect(store.remove).toHaveBeenCalledWith(3);
});

it('keeps an uncertain fuel request in the outbox and reuses its command id on retry', async () => {
    const { api, store, commandOutbox, syncQueue } = setup();
    api.createFuelRequest.mockRejectedValueOnce(
        new TypeError('Network failed'),
    );
    const screen = await renderFuelScreen({
        api,
        store,
        commandOutbox,
        syncQueue,
        isOnline: true,
    });
    await waitFor(() =>
        expect(
            screen.getByRole('button', { name: 'Request fuel' }),
        ).toBeEnabled(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Request fuel' }));
    await fireEvent.changeText(
        screen.getByLabelText('Requested quantity (liters)'),
        '50',
    );
    await fireEvent.changeText(screen.getByLabelText('Purpose'), 'Site work');
    await fireEvent.press(
        screen.getByRole('button', { name: 'Submit fuel request' }),
    );
    await waitFor(() => expect(api.createFuelRequest).toHaveBeenCalledTimes(1));
    const queued = commandOutbox.getCommands()[0];
    expect(queued?.type).toBe('submit_fuel_request');
    expect(queued?.state).toBe('failed');
    expect(queued?.payload).toEqual(
        expect.objectContaining({ quantity_litres: 50, purpose: 'Site work' }),
    );
    await act(async () => {
        await syncQueue();
    });
    await waitFor(() => expect(api.createFuelRequest).toHaveBeenCalledTimes(2));
    expect(api.createFuelRequest.mock.calls[0][0]).toEqual(
        api.createFuelRequest.mock.calls[1][0],
    );
    expect(api.createFuelRequest.mock.calls[0][1]).toBe(
        api.createFuelRequest.mock.calls[1][1],
    );
    expect(commandOutbox.getCommand(queued!.id)?.state).toBe('completed');
});

it('restores an offline draft and queues the request without a network call', async () => {
    const { api, store, drafts, commandOutbox, syncQueue } = setup();
    drafts.set(3, {
        ...emptyFuelDraft(),
        quantity: '25',
        purpose: 'Offline work',
    });
    const screen = await renderFuelScreen({
        api,
        store,
        commandOutbox,
        syncQueue,
        isOnline: false,
    });
    await waitFor(() =>
        expect(
            screen.getByRole('button', { name: 'Continue fuel draft' }),
        ).toBeEnabled(),
    );
    await fireEvent.press(
        screen.getByRole('button', { name: 'Continue fuel draft' }),
    );
    expect(screen.getByLabelText('Purpose').props.value).toBe('Offline work');
    expect(
        screen.getByRole('button', { name: 'Submit fuel request' }),
    ).toBeEnabled();
    await fireEvent.press(
        screen.getByRole('button', { name: 'Submit fuel request' }),
    );
    await waitFor(() =>
        expect(
            screen.getByText(
                'Fuel request saved on this device. It will sync when the connection returns.',
            ),
        ).toBeTruthy(),
    );
    expect(commandOutbox.enqueueSubmitFuelRequest).toHaveBeenCalledTimes(1);
    expect(commandOutbox.getCommands()[0]?.state).toBe('queued');
    expect(api.createFuelRequest).not.toHaveBeenCalled();
    expect(store.read).toHaveBeenCalledWith(3);
});

it('keeps the office list when the saved copy is read later', async () => {
    const harness = setup([request]);
    let readSnapshot: (value: FuelOfflineSnapshot) => void = () => {};
    harness.store.readOfflineSnapshot = jest.fn(
        () =>
            new Promise<FuelOfflineSnapshot>((resolve) => {
                readSnapshot = resolve;
            }),
    );
    const { result } = await renderHook(() =>
        useFuelManagement(
            harness.api,
            3,
            true,
            harness.commandOutbox,
            true,
            harness.syncQueue,
            harness.store,
        ),
    );
    await waitFor(() => expect(result.current.requests).toHaveLength(1));

    await act(async () => {
        readSnapshot({
            options: null,
            requests: [{ ...request, id: 9, reference: 'FUEL-OLD' }],
            nextPage: null,
            syncedAt: '2026-01-01T00:00:00Z',
        });
    });

    expect(result.current.requests.map((item) => item.reference)).toEqual([
        'FUEL-10',
    ]);
});

it('does not call a queued request failed because its draft would not delete', async () => {
    const harness = setup();
    harness.drafts.set(3, {
        ...emptyFuelDraft(),
        quantity: '40',
        purpose: 'Boom work',
        savedAt: '2026-12-26T00:00:00Z',
    });
    harness.store.remove = jest.fn().mockRejectedValue(new Error('locked'));
    const { result } = await renderHook(() =>
        useFuelManagement(
            harness.api,
            3,
            false,
            harness.commandOutbox,
            true,
            harness.syncQueue,
            harness.store,
        ),
    );
    await waitFor(() => expect(result.current.draft.quantity).toBe('40'));

    await act(async () => {
        await result.current.submit();
    });

    expect(harness.commandOutbox.enqueueSubmitFuelRequest).toHaveBeenCalled();
    expect(result.current.error).toBeNull();
    expect(result.current.notice).toMatch(/saved on this device/);
    expect(harness.drafts.get(3)?.pending).toBeNull();
});

it('surfaces server validation feedback and keeps the rejected payload in Sync status', async () => {
    const { api, store, commandOutbox, syncQueue } = setup();
    api.createFuelRequest.mockRejectedValue(
        new ApiClientError('Invalid', 422, {
            validationErrors: { purpose: ['Explain the fuel purpose.'] },
        }),
    );
    const screen = await renderFuelScreen({
        api,
        store,
        commandOutbox,
        syncQueue,
        isOnline: true,
    });
    await waitFor(() =>
        expect(
            screen.getByRole('button', { name: 'Request fuel' }),
        ).toBeEnabled(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Request fuel' }));
    await fireEvent.changeText(
        screen.getByLabelText('Requested quantity (liters)'),
        '50',
    );
    await fireEvent.changeText(screen.getByLabelText('Purpose'), 'Site work');
    await fireEvent.press(
        screen.getByRole('button', { name: 'Submit fuel request' }),
    );
    await waitFor(() =>
        expect(screen.getByText('Explain the fuel purpose.')).toBeTruthy(),
    );
    expect(commandOutbox.getCommands()[0]?.state).toBe('failed');
    expect(commandOutbox.getCommands()[0]?.payload).toEqual(
        expect.objectContaining({ purpose: 'Site work' }),
    );
});

it('records actual liters and engine hours only for a verified request', async () => {
    const { api, store, commandOutbox, syncQueue } = setup([
        { ...request, status: 'verified', can_record: true },
    ]);
    const screen = await renderFuelScreen({
        api,
        store,
        commandOutbox,
        syncQueue,
        isOnline: true,
    });
    await waitFor(() =>
        expect(
            screen.getByRole('button', { name: 'View FUEL-10' }),
        ).toBeTruthy(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'View FUEL-10' }));
    await fireEvent.press(
        screen.getByRole('button', { name: 'Record refueling' }),
    );
    // The log form replaces the detail, so the entry action is not repeated,
    // and cancelling returns to the same request.
    expect(
        screen.queryByRole('button', { name: 'Record refueling' }),
    ).toBeNull();
    expect(screen.getByText(/Up to 50\.00 L diesel · CRN-2/)).toBeTruthy();
    // Plain title fallback when no PO/station is assigned; server reference is a small detail line.
    expect(screen.getByText('Approved request')).toBeTruthy();
    // Frame 39: what was received first; the rest behind More details.
    expect(screen.getByText('What you received')).toBeTruthy();
    expect(
        screen.getByText(
            'Requested 50.00 L. Enter what was actually dispensed.',
        ),
    ).toBeTruthy();
    expect(screen.queryByText('Fuel source')).toBeNull();
    await fireEvent.press(screen.getByTestId('fuel-log-more-details'));
    expect(screen.getByText('Fuel source')).toBeTruthy();
    expect(screen.getByText('Receipt number')).toBeTruthy();
    expect(
        screen.getByPlaceholderText('Anything the office should know'),
    ).toBeTruthy();
    expect(screen.getByTestId('fuel-log-request-reference')).toHaveTextContent(
        'FUEL-10',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    await fireEvent.press(
        screen.getByRole('button', { name: 'Record refueling' }),
    );
    await fireEvent.changeText(screen.getByLabelText('Actual quantity'), '49');
    await fireEvent.changeText(screen.getByLabelText('Engine hours'), '100.5');
    await fireEvent.press(
        screen.getByRole('button', { name: 'Save refueling' }),
    );
    // A receipt (or a stated reason for not having one) is required.
    expect(
        screen.getByText(
            'Attach the receipt photo, or choose why there is no receipt.',
        ),
    ).toBeTruthy();
    expect(api.recordFuel).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('fuel-no-receipt-toggle'));
    await fireEvent.press(screen.getByTestId('fuel-no-receipt-on_site_bowser'));
    await fireEvent.press(
        screen.getByRole('button', { name: 'Save refueling' }),
    );
    await waitFor(() =>
        expect(
            screen.getByText('Refueling saved to Fuel Management.'),
        ).toBeTruthy(),
    );
    expect(api.recordFuel).toHaveBeenCalledWith(
        10,
        {
            quantity_litres: 49,
            dispensed_at: expect.any(String),
            hour_meter: 100.5,
            no_receipt_reason: 'on_site_bowser',
        },
        undefined,
        expect.any(String),
    );
    expect(
        screen.queryByRole('button', { name: 'Record refueling' }),
    ).toBeNull();
});

it('uploads a selected receipt from the canonical Fuel Management screen', async () => {
    const { api, store, commandOutbox, syncQueue } = setup([
        { ...request, status: 'verified', can_record: true },
    ]);
    const screen = await renderFuelScreen({
        api,
        store,
        commandOutbox,
        syncQueue,
        isOnline: true,
    });
    await waitFor(() =>
        expect(
            screen.getByRole('button', { name: 'View FUEL-10' }),
        ).toBeTruthy(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'View FUEL-10' }));
    await fireEvent.press(
        screen.getByRole('button', { name: 'Record refueling' }),
    );
    await fireEvent.press(
        screen.getByTestId('fuel-receipt-picker-choose-gallery'),
    );
    await waitFor(() =>
        expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalled(),
    );
    await fireEvent.changeText(screen.getByLabelText('Actual quantity'), '49');
    await fireEvent.changeText(screen.getByLabelText('Engine hours'), '100.5');
    await fireEvent.press(screen.getByTestId('fuel-save-log-button'));
    await waitFor(() =>
        expect(api.recordFuel).toHaveBeenCalledWith(
            10,
            {
                quantity_litres: 49,
                dispensed_at: expect.any(String),
                hour_meter: 100.5,
            },
            expect.objectContaining({
                uri: expect.stringContaining('/attachments/actor_3/'),
                name: expect.stringContaining('fuel-receipt.jpg'),
                type: 'image/jpeg',
            }),
            expect.any(String),
        ),
    );
    const logCommand = commandOutbox
        .getCommands()
        .find((item) => item.type === 'record_fuel_log');
    expect(logCommand?.state).toBe('completed');
    expect(
        durableAttachmentStorage.isDurableUri(
            String((logCommand?.payload.receipt as { uri: string }).uri),
        ),
    ).toBe(true);
});

it('shows an attached receipt with retake and remove, and requires a note for "Other"', async () => {
    const { api, store, commandOutbox, syncQueue } = setup([
        { ...request, status: 'verified', can_record: true },
    ]);
    const screen = await renderFuelScreen({
        api,
        store,
        commandOutbox,
        syncQueue,
        isOnline: true,
    });
    await waitFor(() =>
        expect(
            screen.getByRole('button', { name: 'View FUEL-10' }),
        ).toBeTruthy(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'View FUEL-10' }));
    await fireEvent.press(
        screen.getByRole('button', { name: 'Record refueling' }),
    );
    await fireEvent.press(
        screen.getByTestId('fuel-receipt-picker-choose-gallery'),
    );
    await waitFor(() =>
        expect(
            screen.getByText('Photo attached · fuel-receipt.jpg'),
        ).toBeTruthy(),
    );
    expect(screen.getByTestId('fuel-receipt-retake')).toBeTruthy();
    // The no-receipt path is hidden while a photo is attached.
    expect(screen.queryByTestId('fuel-no-receipt-toggle')).toBeNull();

    await fireEvent.press(screen.getByTestId('fuel-receipt-remove'));
    await fireEvent.press(screen.getByTestId('fuel-no-receipt-toggle'));
    await fireEvent.press(screen.getByTestId('fuel-no-receipt-other'));
    expect(screen.getByText('No receipt: Other')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Actual quantity'), '49');
    await fireEvent.changeText(screen.getByLabelText('Engine hours'), '100.5');
    await fireEvent.press(screen.getByTestId('fuel-save-log-button'));

    expect(screen.getByText('Explain why there is no receipt.')).toBeTruthy();
    expect(api.recordFuel).not.toHaveBeenCalled();

    await fireEvent.changeText(
        screen.getByLabelText('Explain (required)'),
        'Pump printer offline',
    );
    await fireEvent.press(screen.getByTestId('fuel-save-log-button'));
    await waitFor(() =>
        expect(api.recordFuel).toHaveBeenCalledWith(
            10,
            {
                quantity_litres: 49,
                dispensed_at: expect.any(String),
                hour_meter: 100.5,
                no_receipt_reason: 'other',
                no_receipt_note: 'Pump printer offline',
            },
            undefined,
            expect.any(String),
        ),
    );
});

it('keeps an offline fuel log and its receipt in the durable outbox', async () => {
    const { api, store, commandOutbox, syncQueue } = setup([
        { ...request, status: 'verified', can_record: true },
    ]);
    const screen = await renderFuelScreen({
        api,
        store,
        commandOutbox,
        syncQueue,
        isOnline: false,
    });
    await waitFor(() =>
        expect(
            screen.getByRole('button', { name: 'View FUEL-10' }),
        ).toBeTruthy(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'View FUEL-10' }));
    await fireEvent.press(
        screen.getByRole('button', { name: 'Record refueling' }),
    );
    await fireEvent.press(
        screen.getByTestId('fuel-receipt-picker-choose-gallery'),
    );
    await waitFor(() =>
        expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalled(),
    );
    await fireEvent.changeText(screen.getByLabelText('Actual quantity'), '49');
    await fireEvent.changeText(screen.getByLabelText('Engine hours'), '100.5');
    await fireEvent.press(screen.getByTestId('fuel-save-log-button'));
    await waitFor(() =>
        expect(
            screen.getByText(
                'Fuel log and receipt saved on this device. They will sync when the connection returns.',
            ),
        ).toBeTruthy(),
    );

    const command = commandOutbox
        .getCommands()
        .find((item) => item.type === 'record_fuel_log');
    expect(command?.state).toBe('queued');
    expect(
        durableAttachmentStorage.isDurableUri(
            String((command?.payload.receipt as { uri: string }).uri),
        ),
    ).toBe(true);
    expect(api.recordFuel).not.toHaveBeenCalled();
});

it('defaults a new request to the current unit and job', async () => {
    const { api, store, commandOutbox, syncQueue } = setup();
    const otherAsset = {
        id: 7,
        code: 'CRN-7',
        name: 'Crane 7',
        meter_type: null,
    };
    api.fetchFuelOptions.mockResolvedValue({
        can_request: true,
        assets: [request.asset!, otherAsset],
        jobs: [
            {
                id: 40,
                reference: 'JOB-40',
                title: 'Lift',
                operational_asset_ids: [7],
            },
            {
                id: 41,
                reference: 'JOB-41',
                title: 'Haul',
                operational_asset_ids: [2],
            },
        ],
        defaults: { operational_asset_id: 7, dispatch_job_id: 40 },
    });
    const screen = await renderFuelScreen({
        api,
        store,
        commandOutbox,
        syncQueue,
        isOnline: true,
    });
    await waitFor(() =>
        expect(
            screen.getByRole('button', { name: 'Request fuel' }),
        ).toBeEnabled(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Request fuel' }));

    await waitFor(() =>
        expect(
            screen.getByRole('button', {
                name: 'Equipment: CRN-7 · Crane 7',
            }),
        ).toBeTruthy(),
    );
    // Frame 74: the row's grey line names the field and why it was picked.
    expect(screen.getByText('Equipment · Your current unit')).toBeTruthy();
    expect(screen.getByText('Job · Current job')).toBeTruthy();
    expect(
        screen.getByRole('button', { name: 'Job: JOB-40 · Lift' }),
    ).toBeTruthy();

    // The job sheet only offers jobs linked to the selected unit.
    await fireEvent.press(screen.getByTestId('fuel-job-picker'));
    expect(
        screen.getByRole('button', { name: 'JOB-40' }).props.accessibilityState
            ?.selected,
    ).toBe(true);
    expect(screen.queryByRole('button', { name: 'JOB-41' })).toBeNull();
});

it('marks the chosen needed-by quick pick as selected', async () => {
    const { api, store, commandOutbox, syncQueue } = setup();
    const screen = await renderFuelScreen({
        api,
        store,
        commandOutbox,
        syncQueue,
        isOnline: true,
    });
    await waitFor(() =>
        expect(
            screen.getByRole('button', { name: 'Request fuel' }),
        ).toBeEnabled(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Request fuel' }));
    await waitFor(() => screen.getByTestId('fuel-needed-by-picker'));
    await fireEvent.press(screen.getByTestId('fuel-needed-by-picker'));

    expect(
        screen.getByTestId('fuel-needed-by-none').props.accessibilityState
            ?.selected,
    ).toBe(true);

    await fireEvent.press(screen.getByTestId('fuel-needed-by-3h'));

    // The sheet closes and the row shows the chosen time.
    await waitFor(() =>
        expect(screen.queryByTestId('fuel-needed-by-3h')).toBeNull(),
    );
    expect(
        screen.queryByRole('button', {
            name: 'Needed by: Choose date & time',
        }),
    ).toBeNull();

    await fireEvent.press(screen.getByTestId('fuel-needed-by-picker'));
    expect(
        screen.getByTestId('fuel-needed-by-3h').props.accessibilityState
            ?.selected,
    ).toBe(true);
    expect(
        screen.getByTestId('fuel-needed-by-none').props.accessibilityState
            ?.selected,
    ).toBe(false);
});

it('keeps a persistent banner for a restored draft that targets another unit, and can discard it', async () => {
    const { api, store, drafts, commandOutbox, syncQueue } = setup();
    api.fetchFuelOptions.mockResolvedValue({
        can_request: true,
        assets: [
            request.asset!,
            { id: 7, code: 'CRN-7', name: 'Crane 7', meter_type: null },
        ],
        jobs: [],
        defaults: { operational_asset_id: 7, dispatch_job_id: null },
    });
    drafts.set(3, {
        ...emptyFuelDraft(),
        quantity: '40',
        purpose: 'Old draft',
        assetId: 2,
        savedAt: '2026-09-24T08:00:00Z',
    });
    const screen = await renderFuelScreen({
        api,
        store,
        commandOutbox,
        syncQueue,
        isOnline: true,
    });
    await waitFor(() =>
        expect(
            screen.getByRole('button', { name: 'Continue fuel draft' }),
        ).toBeEnabled(),
    );
    await fireEvent.press(
        screen.getByRole('button', { name: 'Continue fuel draft' }),
    );

    await waitFor(() =>
        expect(screen.getByTestId('fuel-restored-draft-banner')).toBeTruthy(),
    );
    expect(screen.getByText(/but your current unit is CRN-7/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('fuel-discard-draft'));
    await waitFor(() =>
        expect(screen.queryByTestId('fuel-restored-draft-banner')).toBeNull(),
    );
    expect(screen.getByLabelText('Purpose').props.value).toBe('');
    expect(
        screen.getByRole('button', { name: 'Equipment: CRN-7 · Crane 7' }),
    ).toBeTruthy();
    expect(store.remove).toHaveBeenCalledWith(3);
});

it('shows field-level errors instead of submitting an incomplete request', async () => {
    const { api, store, commandOutbox, syncQueue } = setup();
    const screen = await renderFuelScreen({
        api,
        store,
        commandOutbox,
        syncQueue,
        isOnline: true,
    });
    await waitFor(() =>
        expect(
            screen.getByRole('button', { name: 'Request fuel' }),
        ).toBeEnabled(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Request fuel' }));
    await fireEvent.press(
        screen.getByRole('button', { name: 'Submit fuel request' }),
    );

    expect(
        screen.getByText('Enter the litres you need (0.01 – 100,000).'),
    ).toBeTruthy();
    expect(screen.getByText('Say what the fuel is for.')).toBeTruthy();
    expect(commandOutbox.enqueueSubmitFuelRequest).not.toHaveBeenCalled();
});

it('lays the request form out as frame 74', async () => {
    const { api, store, commandOutbox, syncQueue } = setup();
    const screen = await renderFuelScreen({
        api,
        store,
        commandOutbox,
        syncQueue,
        isOnline: true,
    });
    await waitFor(() =>
        expect(
            screen.getByRole('button', { name: 'Request fuel' }),
        ).toBeEnabled(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Request fuel' }));

    // The form's name moves into the header; the sections are grey headings.
    expect(screen.getByRole('header', { name: 'Request fuel' })).toBeTruthy();

    for (const heading of ['Equipment and job', 'Fuel needed', 'Details']) {
        expect(screen.getByRole('header', { name: heading })).toBeTruthy();
    }

    expect(screen.getByText('Requested quantity')).toBeTruthy();
    expect(screen.getAllByText('Required')).toHaveLength(2);
    expect(screen.getByTestId('fuel-type-diesel')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(screen.queryByText('Back to requests')).toBeNull();
});

it('shows an offline request in the list as waiting to sync and sends urgency and tank level', async () => {
    const { api, store, commandOutbox, syncQueue } = setup();
    const screen = await renderFuelScreen({
        api,
        store,
        commandOutbox,
        syncQueue,
        isOnline: false,
    });
    await waitFor(() =>
        expect(
            screen.getByRole('button', { name: 'Request fuel' }),
        ).toBeEnabled(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Request fuel' }));
    await fireEvent.changeText(
        screen.getByLabelText('Requested quantity (liters)'),
        '60',
    );
    await fireEvent.changeText(
        screen.getByLabelText('Current fuel level'),
        '10',
    );
    await fireEvent.press(screen.getByTestId('fuel-urgency-critical'));
    await fireEvent.changeText(
        screen.getByLabelText('Purpose'),
        'Crane stopped',
    );
    await fireEvent.press(
        screen.getByRole('button', { name: 'Submit fuel request' }),
    );

    await waitFor(() =>
        expect(screen.getByText('Waiting to sync')).toBeTruthy(),
    );
    expect(commandOutbox.getCommands()[0]?.payload).toEqual(
        expect.objectContaining({
            quantity_litres: 60,
            urgency: 'critical',
            current_fuel_level_percent: 10,
            operational_asset_id: 2,
        }),
    );
    expect(api.createFuelRequest).not.toHaveBeenCalled();
});

it('withdraws a request through the outbox and shows the new status', async () => {
    const { api, store, commandOutbox, syncQueue } = setup([
        { ...request, can_withdraw: true },
    ]);
    const withdrawn: MobileFuelRequest = {
        ...request,
        status: 'withdrawn',
        can_withdraw: false,
        withdrawal_reason: 'Used bowser',
    };
    api.fetchFuelRequest.mockResolvedValue(withdrawn);
    const completed: OutboxCommand = {
        id: '00000000-0000-4000-8000-00000000abcd',
        actorId: 3,
        type: 'withdraw_fuel_request',
        payload: { fuel_request_id: 10, reason: 'Used bowser' },
        payloadHash: 'withdraw',
        state: 'completed',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        attempts: 1,
    };
    const enqueueWithdraw = jest.fn(async () => completed);
    const queue: FuelCommandQueue = {
        ...commandOutbox,
        enqueueWithdrawFuelRequest: enqueueWithdraw,
        getCommand: jest.fn((id: string) =>
            id === completed.id ? completed : commandOutbox.getCommand(id),
        ),
    };
    const screen = await renderFuelScreen({
        api,
        store,
        commandOutbox: queue,
        syncQueue,
        isOnline: true,
    });
    await waitFor(() =>
        expect(
            screen.getByRole('button', { name: 'View FUEL-10' }),
        ).toBeTruthy(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'View FUEL-10' }));
    await fireEvent.press(screen.getByTestId('fuel-withdraw-request'));
    await fireEvent.changeText(
        screen.getByLabelText('Why are you withdrawing? (optional)'),
        'Used bowser',
    );
    await fireEvent.press(screen.getByTestId('fuel-confirm-withdraw'));

    await waitFor(() =>
        expect(screen.getByText('FUEL-10 was withdrawn.')).toBeTruthy(),
    );
    expect(enqueueWithdraw).toHaveBeenCalledWith({
        fuel_request_id: 10,
        reason: 'Used bowser',
    });
    expect(screen.getByText('You withdrew this request')).toBeTruthy();
});

it('opens the request named by a fuel notification', async () => {
    const { api, store, commandOutbox, syncQueue } = setup([
        { ...request, status: 'verified', can_record: true },
    ]);
    const screen = await render(
        <FuelScreen
            actorId={3}
            apiClient={api}
            commandOutbox={commandOutbox}
            draftStore={store}
            isOnline
            isOutboxReady
            onBack={jest.fn()}
            syncQueue={syncQueue}
            initialRequestId={10}
        />,
    );

    await waitFor(() =>
        expect(screen.getByTestId('fuel-request-detail')).toBeTruthy(),
    );
    expect(
        screen.getByRole('button', { name: 'Record refueling' }),
    ).toBeTruthy();
});

it.each([
    ['queued', 'Waiting to sync', 'Saved on this device.'],
    ['syncing', 'Syncing', 'Not yet confirmed.'],
    ['failed', 'Not accepted', 'Purpose is required.'],
    ['conflict', 'Needs attention', 'Saved on this device.'],
] as const)(
    'labels a %s request command without claiming office receipt',
    async (state, label, detail) => {
        const screen = await render(
            <QueuedFuelRequestItem
                queued={{
                    commandId: 'cmd-1',
                    state,
                    payload: {
                        client_request_id: 'client-1',
                        quantity_litres: 40,
                        fuel_type: 'diesel',
                        purpose: 'Lift',
                    },
                    error: state === 'failed' ? 'Purpose is required.' : null,
                    createdAt: '2026-09-25T00:00:00Z',
                }}
            />,
        );

        expect(screen.getByText(label)).toBeTruthy();
        expect(screen.getByText(new RegExp(detail))).toBeTruthy();
        expect(screen.queryByText(/Submitted/)).toBeNull();
    },
);

describe('Fuel landing layout', () => {
    it('shows a real empty state and a two-way Requests / Fuel logs switch', async () => {
        const { api, store, commandOutbox, syncQueue } = setup();
        const screen = await renderFuelScreen({
            api,
            store,
            commandOutbox,
            syncQueue,
            isOnline: true,
        });

        expect(await screen.findByTestId('fuel-empty-state')).toBeTruthy();
        expect(screen.getByText('No fuel requests yet')).toBeTruthy();

        const requestsTab = screen.getByTestId('fuel-tab-requests');

        expect(requestsTab.props.accessibilityState).toMatchObject({
            selected: true,
        });

        await fireEvent.press(screen.getByTestId('fuel-tab-logs'));

        expect(screen.getByText('No refuels recorded yet')).toBeTruthy();
    });

    it('still explains the empty list when loading failed, with the retry inside the banner', async () => {
        const { api, store, commandOutbox, syncQueue } = setup();

        api.fetchFuelRequests.mockRejectedValue(
            new TypeError('Network failed'),
        );

        const screen = await renderFuelScreen({
            api,
            store,
            commandOutbox,
            syncQueue,
            isOnline: true,
        });

        expect(await screen.findByTestId('fuel-empty-state')).toBeTruthy();
        expect(screen.getByText("Fuel records didn't load")).toBeTruthy();
        expect(screen.getByText('Refresh fuel records')).toBeTruthy();
    });
});

describe('Fuel request history', () => {
    const withStatus = (
        id: number,
        status: MobileFuelRequest['status'],
    ): MobileFuelRequest => ({
        ...request,
        id,
        reference: `FUEL-${id}`,
        status,
    });

    const order = (screen: Awaited<ReturnType<typeof renderFuelScreen>>) =>
        screen
            .getAllByTestId(/^(fuel-section-|fuel-view-request-)/)
            .map((node) =>
                String(node.props.testID)
                    .replace('fuel-section-', '')
                    .replace('fuel-view-request-', 'FUEL-'),
            );

    it('keeps finished requests under their own heading, below live ones', async () => {
        const { api, store, commandOutbox, syncQueue } = setup([
            withStatus(31, 'logged'),
            withStatus(32, 'approved'),
            withStatus(33, 'withdrawn'),
            withStatus(34, 'verified'),
            withStatus(35, 'rejected'),
            withStatus(36, 'submitted'),
        ]);
        const screen = await renderFuelScreen({
            api,
            store,
            commandOutbox,
            syncQueue,
            isOnline: true,
        });

        await screen.findByTestId('fuel-view-request-31');

        const sequence = order(screen);
        const at = (text: string) => sequence.indexOf(text);

        expect(at('FUEL-34')).toBeLessThan(at('In progress'));
        expect(at('In progress')).toBeLessThan(at('FUEL-32'));
        expect(at('FUEL-36')).toBeLessThan(at('Finished'));

        for (const done of ['FUEL-31', 'FUEL-33', 'FUEL-35']) {
            expect(at(done)).toBeGreaterThan(at('Finished'));
        }

        expect(screen.queryByText('Other requests')).toBeNull();
    });

    it('shows no live headings when every request is finished', async () => {
        const { api, store, commandOutbox, syncQueue } = setup([
            withStatus(41, 'rejected'),
        ]);
        const screen = await renderFuelScreen({
            api,
            store,
            commandOutbox,
            syncQueue,
            isOnline: true,
        });

        await screen.findByTestId('fuel-view-request-41');

        expect(screen.getByText('Finished')).toBeTruthy();
        expect(screen.queryByText('In progress')).toBeNull();
    });
});

describe('Fuel, UX v2 (frame 9)', () => {
    it('reads as underline tabs with counts, grouped rows with chips, and a pinned Request fuel', async () => {
        const { api, store, commandOutbox, syncQueue } = setup([
            { ...request, id: 51, reference: 'FUEL-51', status: 'verified' },
        ]);
        const screen = await renderFuelScreen({
            api,
            store,
            commandOutbox,
            syncQueue,
            isOnline: true,
        });

        const row = await screen.findByTestId('fuel-view-request-51');
        expect(screen.getByText('Fuel')).toBeTruthy();
        expect(screen.queryByText('Fuel Management')).toBeNull();

        const requests = screen.getByTestId('fuel-tab-requests');
        expect(requests).toHaveTextContent(/Requests\s*1/);
        expect(StyleSheet.flatten(requests.props.style).borderBottomColor).toBe(
            lightThemeColors.textPrimary,
        );

        expect(row).toHaveTextContent(/50\.00 L Diesel · CRN-2/);
        expect(row).toHaveTextContent(/Ready to refuel/);
        expect(
            screen.queryByText('Ready — refuel, then capture the receipt'),
        ).toBeNull();

        expect(
            within(screen.getByTestId('fuel-action-bar')).getByText(
                'Request fuel',
            ),
        ).toBeTruthy();
    });
});

describe('Fuel Phase 1B screen integration', () => {
    it('allows cold-offline fuel requesting without cached options and displays the offline OR tip', async () => {
        const { api, store, commandOutbox, syncQueue } = setup();
        (store.readOfflineSnapshot as jest.Mock).mockResolvedValueOnce(null);

        const screen = await renderFuelScreen({
            api,
            store,
            commandOutbox,
            syncQueue,
            isOnline: false,
        });

        await waitFor(() =>
            expect(
                screen.getByRole('button', { name: 'Request fuel' }),
            ).toBeEnabled(),
        );
        expect(
            screen.getByText(
                'Photograph your OR now; attach from gallery once approved or call dispatch.',
            ),
        ).toBeTruthy();

        await fireEvent.press(
            screen.getByRole('button', { name: 'Request fuel' }),
        );
        await fireEvent.changeText(
            screen.getByLabelText('Requested quantity (liters)'),
            '75',
        );
        await fireEvent.changeText(
            screen.getByLabelText('Purpose'),
            'Cold offline diesel top-up',
        );
        await fireEvent.press(
            screen.getByRole('button', { name: 'Submit fuel request' }),
        );

        await waitFor(() =>
            expect(commandOutbox.enqueueSubmitFuelRequest).toHaveBeenCalledWith(
                expect.objectContaining({
                    quantity_litres: 75,
                    purpose: 'Cold offline diesel top-up',
                }),
            ),
        );
        expect(api.createFuelRequest).not.toHaveBeenCalled();
    });

    it('routes cancelled requests under Finished and displays station, PO, reissue, and expired cues in list items', async () => {
        const { api, store, commandOutbox, syncQueue } = setup([
            {
                ...request,
                id: 61,
                reference: 'FUEL-61',
                status: 'verified',
                can_record: true,
                fuel_source: 'petron_partner',
                fuel_source_short_label: 'Petron PO',
                authorized_station_name: 'Petron C-5 Diego Silang / Taguig',
                po_number: 'FPO-2026-0043',
                superseded_from_po_number: 'FPO-2026-0042',
                is_po_expired: true,
            },
            {
                ...request,
                id: 62,
                reference: 'FUEL-62',
                status: 'cancelled',
                can_record: false,
                po_number: 'FPO-2026-0042',
                cancellation_reason: 'Wrong Petron branch',
            },
        ]);

        const screen = await renderFuelScreen({
            api,
            store,
            commandOutbox,
            syncQueue,
            isOnline: true,
        });

        const verifiedRow = await screen.findByTestId('fuel-view-request-61');
        expect(verifiedRow).toHaveTextContent(
            /Petron C-5 Diego Silang \/ Taguig · FPO-2026-0043/,
        );
        expect(verifiedRow).toHaveTextContent(/Replaces FPO-2026-0042/);
        expect(verifiedRow).toHaveTextContent(/Expired PO/);

        const cancelledRow = screen.getByTestId('fuel-view-request-62');
        expect(cancelledRow).toHaveTextContent(
            /FPO-2026-0042 · Wrong Petron branch/,
        );

        const sequence = screen
            .getAllByTestId(/^(fuel-section-|fuel-view-request-)/)
            .map((node) =>
                String(node.props.testID)
                    .replace('fuel-section-', '')
                    .replace('fuel-view-request-', 'FUEL-'),
            );
        expect(sequence.indexOf('FUEL-61')).toBeLessThan(
            sequence.indexOf('Finished'),
        );
        expect(sequence.indexOf('FUEL-62')).toBeGreaterThan(
            sequence.indexOf('Finished'),
        );
    });

    it('restores a saved fuel log draft on open and clears it after recording', async () => {
        const { api, store, logDrafts, commandOutbox, syncQueue } = setup([
            {
                ...request,
                id: 71,
                reference: 'FUEL-71',
                status: 'verified',
                can_record: true,
                fuel_source: 'on_site_bowser',
                authorized_station_name: 'Taguig Yard Bowser #1',
            },
        ]);
        logDrafts.set('3:71', {
            quantity: '64',
            meter: '210.5',
            cost: '',
            station: 'Taguig Yard Bowser #1',
            receiptNumber: 'BWS-77',
            remarks: '',
            noReceiptReason: 'on_site_bowser',
            noReceiptNote: '',
            receipt: null,
        });

        const screen = await renderFuelScreen({
            api,
            store,
            commandOutbox,
            syncQueue,
            isOnline: true,
        });

        await fireEvent.press(
            await screen.findByTestId('fuel-view-request-71'),
        );
        await fireEvent.press(
            screen.getByRole('button', { name: 'Record refueling' }),
        );

        await waitFor(() =>
            expect(screen.getByLabelText('Actual quantity').props.value).toBe(
                '64',
            ),
        );
        expect(screen.getByLabelText('Engine hours').props.value).toBe('210.5');
        expect(screen.getByTestId('fuel-bowser-sheet-input').props.value).toBe(
            'BWS-77',
        );

        await fireEvent.press(screen.getByTestId('fuel-save-log-button'));

        await waitFor(() =>
            expect(store.clearFuelLogDraft).toHaveBeenCalledWith(3, 71),
        );
        expect(logDrafts.has('3:71')).toBe(false);
    });

    it('shows failed banner and keeps Record refueling enabled when a record_fuel_log outbox command failed or conflicted', async () => {
        const { api, store, commandOutbox, syncQueue } = setup([
            {
                ...request,
                id: 81,
                reference: 'FUEL-81',
                status: 'verified',
                can_record: true,
                fuel_source: 'petron_partner',
                po_number: 'FPO-2026-0081',
            },
        ]);
        api.recordFuel.mockRejectedValueOnce(
            new ApiClientError('PO was already logged by office proxy.', 422, {
                validationErrors: {
                    fuel_request_id: ['PO was already logged by office proxy.'],
                },
            }),
        );

        await commandOutbox.enqueueRecordFuelLog({
            fuel_request_id: 81,
            details: {
                quantity_litres: 48,
                hour_meter: 120,
                no_receipt_reason: 'vendor_no_receipt',
            },
        });
        await syncQueue();

        const screen = await renderFuelScreen({
            api,
            store,
            commandOutbox,
            syncQueue,
            isOnline: true,
        });

        await fireEvent.press(
            await screen.findByTestId('fuel-view-request-81'),
        );

        expect(screen.getByTestId('fuel-log-failed-banner')).toHaveTextContent(
            /PO was already logged by office proxy\./,
        );
        expect(
            screen.queryByText(
                'Your refuel log is saved on this device and will sync automatically.',
            ),
        ).toBeNull();
        expect(
            screen.getByTestId('fuel-record-refueling-button'),
        ).toBeEnabled();
    });

    it.each([
        [
            'failed',
            new ApiClientError('Odometer reading must be higher.', 422, {
                errorCode: 'VALIDATION_FAILED',
            }),
        ],
        [
            'conflict',
            new ApiClientError(
                'Fuel request state conflicted on server.',
                409,
                {
                    errorCode: 'stale_version',
                },
            ),
        ],
    ] as const)(
        'allows recording a corrected fuel log with a real CommandOutboxManager after a %s log without showing a network error',
        async (initialState, initialError) => {
            const { api, store } = setup([
                {
                    ...request,
                    id: 82,
                    reference: 'FUEL-82',
                    status: 'verified',
                    can_record: true,
                    fuel_source: 'petron_partner',
                    po_number: 'FPO-2026-0082',
                },
            ]);
            const repository = new MemoryOutboxRepository();
            const realOutbox = new CommandOutboxManager({
                repository,
                hasher: { hash: async (envelope) => canonicalJson(envelope) },
            });
            await realOutbox.activateActor(3);
            const syncQueue = () =>
                realOutbox.processQueue(api as unknown as FieldApiClient);

            api.recordFuel.mockRejectedValueOnce(initialError);

            const staleCommand = await realOutbox.enqueueRecordFuelLog({
                fuel_request_id: 82,
                details: {
                    quantity_litres: 48,
                    hour_meter: 120,
                    no_receipt_reason: 'vendor_no_receipt',
                },
            });
            await syncQueue();

            expect(realOutbox.getCommand(staleCommand.id)?.state).toBe(
                initialState,
            );

            // Re-record offline first to prove the stale command is replaced by a fresh queued command.
            const screen = await renderFuelScreen({
                api,
                store,
                commandOutbox: realOutbox,
                syncQueue,
                isOnline: false,
            });

            await fireEvent.press(
                await screen.findByTestId('fuel-view-request-82'),
            );
            expect(screen.getByTestId('fuel-log-failed-banner')).toBeTruthy();

            await fireEvent.press(
                screen.getByTestId('fuel-record-refueling-button'),
            );
            await fireEvent.changeText(
                screen.getByLabelText('Actual quantity'),
                '49',
            );
            await fireEvent.changeText(
                screen.getByLabelText('Engine hours'),
                '125',
            );
            await fireEvent.press(screen.getByTestId('fuel-no-receipt-toggle'));
            await fireEvent.press(
                screen.getByTestId('fuel-no-receipt-vendor_no_receipt'),
            );
            await fireEvent.press(screen.getByTestId('fuel-save-log-button'));

            await waitFor(() =>
                expect(
                    realOutbox
                        .getCommands()
                        .filter((cmd) => cmd.type === 'record_fuel_log'),
                ).toHaveLength(1),
            );

            const replacement = realOutbox
                .getCommands()
                .find((cmd) => cmd.type === 'record_fuel_log');
            expect(replacement).toBeDefined();
            expect(replacement?.id).not.toBe(staleCommand.id);
            expect(replacement?.state).toBe('queued');
            expect(realOutbox.getCommand(staleCommand.id)).toBeUndefined();
            expect(
                screen.queryByText(
                    'Could not reach the server. Check your connection and retry.',
                ),
            ).toBeNull();
            expect(screen.queryByTestId('fuel-log-failed-banner')).toBeNull();

            // Drain online and confirm the replacement command completes cleanly.
            let drainResult: Awaited<ReturnType<typeof syncQueue>> | undefined;
            await act(async () => {
                drainResult = await syncQueue();
            });
            expect(drainResult?.completed).toBe(1);
            expect(realOutbox.getCommand(replacement!.id)?.state).toBe(
                'completed',
            );
        },
    );

    it('surfaces OutboxCommandError message directly in fuelErrorMessage while keeping network fallback for unknown errors', async () => {
        const outbox = new CommandOutboxManager({
            repository: new MemoryOutboxRepository(),
            hasher: { hash: async (envelope) => canonicalJson(envelope) },
        });
        await outbox.activateActor(3);
        await outbox.enqueueRecordFuelLog({
            fuel_request_id: 95,
            details: {
                quantity_litres: 40,
                no_receipt_reason: 'on_site_bowser',
            },
        });

        let caught: unknown;

        try {
            await outbox.enqueueRecordFuelLog({
                fuel_request_id: 95,
                details: {
                    quantity_litres: 42,
                    no_receipt_reason: 'on_site_bowser',
                },
            });
        } catch (error) {
            caught = error;
        }

        expect(caught).toBeInstanceOf(OutboxCommandError);
        expect(fuelErrorMessage(caught)).toBe(
            'A fuel log is already queued for this request. Sync or resolve it before changing the details.',
        );
        expect(fuelErrorMessage(new TypeError('Network request failed'))).toBe(
            'Could not reach the server. Check your connection and retry.',
        );
    });

    it('accepts a 2,000-character fuel request purpose (BR-FUL-001) and blocks >2,000 characters', async () => {
        const { api, store, commandOutbox, syncQueue } = setup();
        const screen = await renderFuelScreen({
            api,
            store,
            commandOutbox,
            syncQueue,
            isOnline: true,
        });

        await fireEvent.press(
            await screen.findByRole('button', { name: 'Request fuel' }),
        );

        const purposeInput = screen.getByLabelText('Purpose');
        expect(purposeInput.props.maxLength).toBe(2000);

        const maxPurpose = 'a'.repeat(2000);
        await fireEvent.changeText(
            screen.getByLabelText('Requested quantity (liters)'),
            '50',
        );
        await fireEvent.changeText(purposeInput, maxPurpose);
        expect(screen.getByText('2000/2000')).toBeTruthy();

        await fireEvent.press(screen.getByTestId('fuel-submit-request-button'));
        await waitFor(() =>
            expect(api.createFuelRequest).toHaveBeenCalledWith(
                expect.objectContaining({
                    quantity_litres: 50,
                    purpose: maxPurpose,
                }),
                expect.any(String),
            ),
        );

        // Return to list and verify >2,000 characters is rejected by validation.
        await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
        await fireEvent.press(
            await screen.findByRole('button', { name: 'Request fuel' }),
        );

        await fireEvent.changeText(
            screen.getByLabelText('Requested quantity (liters)'),
            '60',
        );
        await fireEvent.changeText(
            screen.getByLabelText('Purpose'),
            'b'.repeat(2001),
        );
        await fireEvent.press(screen.getByTestId('fuel-submit-request-button'));

        expect(
            screen.getByText('Keep the purpose within 2,000 characters.'),
        ).toBeTruthy();
        expect(api.createFuelRequest).toHaveBeenCalledTimes(1);
    });
});
