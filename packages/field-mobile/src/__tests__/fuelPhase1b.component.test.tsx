import {
    act,
    cleanup,
    fireEvent,
    render,
    waitFor,
} from '@testing-library/react-native/pure';
import * as ImagePicker from 'expo-image-picker';
import React from 'react';
import { StyleSheet } from 'react-native';
import { FuelLogForm } from '../components/fuel/fuel-log-form';
import {
    FuelAuthorizationCard,
    FuelRequestDetail,
    isFuelPoExpired,
} from '../components/fuel/fuel-request-detail';
import type { FuelDraftStore, FuelLogDraft } from '../storage/fuelDraftStore';
import { lightThemeColors } from '../theme/tokens';
import { fuelNoReceiptReasons } from '../types/fuel';
import type {
    FuelReceiptUpload,
    MobileFuelRequest,
    RecordFuelPayload,
} from '../types/fuel';

jest.mock('expo-image-picker', () => ({
    requestCameraPermissionsAsync: jest
        .fn()
        .mockResolvedValue({ status: 'granted' }),
    requestMediaLibraryPermissionsAsync: jest
        .fn()
        .mockResolvedValue({ status: 'granted' }),
    launchCameraAsync: jest.fn().mockResolvedValue({
        canceled: false,
        assets: [
            {
                uri: 'file:///petron-slip.jpg',
                fileName: 'petron-slip.jpg',
                fileSize: 2048,
            },
        ],
    }),
    launchImageLibraryAsync: jest.fn().mockResolvedValue({
        canceled: false,
        assets: [
            {
                uri: 'file:///retail-or.jpg',
                fileName: 'retail-or.jpg',
                fileSize: 1500,
            },
        ],
    }),
}));

const baseRequest: MobileFuelRequest = {
    id: 101,
    reference: 'FUEL-2026-0101',
    client_request_id: 'req-101',
    quantity_litres: '120.00',
    fuel_type: 'diesel',
    purpose: 'Crane full shift operation',
    status: 'verified',
    decision_reason: null,
    operational_asset_id: 14,
    dispatch_job_id: 22,
    asset: {
        id: 14,
        code: 'CRN-2504',
        name: 'Tadano 50T Crane',
        meter_type: 'odometer_km',
        meter_value: 45200,
        registration_number: 'ABC-1234',
    },
    job: { id: 22, reference: 'JOB-2026-022', title: 'Pier erection' },
    logs: [],
    can_record: true,
    fuel_source: 'petron_partner',
    fuel_source_label: 'Petron partner (PO)',
    fuel_source_short_label: 'Petron PO',
    authorized_station_code: 'PETRON-C5-TAGUIG',
    authorized_station_name: 'Petron C-5 Diego Silang / Taguig',
    po_number: 'FPO-2026-0043',
    external_po_number: 'PET-EXT-88',
    po_issued_at: '2026-12-01T08:00:00Z',
    po_expires_at: '2026-12-02T08:00:00Z',
    is_po_expired: false,
    approved_by_name: 'Maria Santos',
    verified_by_name: 'Maria Santos',
    superseded_from_request_id: 100,
    superseded_from_po_number: 'FPO-2026-0042',
    created_at: '2026-12-01T07:30:00Z',
    approved_at: '2026-12-01T08:00:00Z',
    verified_at: '2026-12-01T08:00:00Z',
};

function makeMemoryDraftStore(initial?: Map<string, FuelLogDraft>) {
    const logDrafts = initial ?? new Map<string, FuelLogDraft>();
    const store: FuelDraftStore = {
        read: jest.fn(async () => null),
        write: jest.fn(async () => undefined),
        remove: jest.fn(async () => undefined),
        readOfflineSnapshot: jest.fn(async () => null),
        writeOfflineSnapshot: jest.fn(async () => undefined),
        saveFuelLogDraft: jest.fn(async (actorId, requestId, draft) => {
            logDrafts.set(`${actorId}:${requestId}`, structuredClone(draft));
        }),
        loadFuelLogDraft: jest.fn(
            async (actorId, requestId) =>
                logDrafts.get(`${actorId}:${requestId}`) ?? null,
        ),
        clearFuelLogDraft: jest.fn(async (actorId, requestId) => {
            logDrafts.delete(`${actorId}:${requestId}`);
        }),
    };

    return { store, logDrafts };
}

afterEach(async () => {
    await cleanup();
    jest.clearAllMocks();
});

describe('FuelAuthorizationCard and FuelRequestDetail PO Pass', () => {
    it('renders the active Petron PO pass with offline synced footer, reissue cue, and Record refueling directly beneath', async () => {
        const onRecord = jest.fn();
        const syncedDate = new Date(2026, 11, 1, 9, 45, 0);
        const screen = await render(
            <FuelRequestDetail
                request={{
                    ...baseRequest,
                    po_expires_at: new Date(
                        Date.now() + 6 * 60 * 60 * 1000,
                    ).toISOString(),
                }}
                busy={false}
                withdrawPending={false}
                logPending={false}
                isOnline={false}
                syncedAt={syncedDate.toISOString()}
                onRecord={onRecord}
                onWithdraw={jest.fn()}
                onResubmit={jest.fn()}
                onBack={jest.fn()}
            />,
        );

        expect(screen.getByTestId('fuel-po-active-header')).toHaveTextContent(
            /PETRON PURCHASE ORDER/,
        );
        expect(
            StyleSheet.flatten(
                screen.getByTestId('fuel-authorization-card').props.style,
            ).borderColor,
        ).toBe(lightThemeColors.successEmerald);

        const poText = screen.getByTestId('fuel-po-number');
        expect(poText).toHaveTextContent('FPO-2026-0043');
        expect(poText.props.selectable).toBe(true);
        expect(StyleSheet.flatten(poText.props.style).fontSize).toBe(26);

        expect(screen.getByText('External PO: PET-EXT-88')).toBeTruthy();
        expect(screen.getByTestId('fuel-po-quantity')).toHaveTextContent(
            'Up to 120.00 L · Diesel',
        );
        expect(screen.getByTestId('fuel-po-equipment')).toHaveTextContent(
            'CRN-2504 · Plate ABC-1234',
        );
        expect(screen.getByTestId('fuel-po-station')).toHaveTextContent(
            'Petron C-5 Diego Silang / Taguig',
        );
        expect(screen.getByText('Approved by Maria Santos')).toBeTruthy();
        expect(screen.getByText(/Valid until/)).toBeTruthy();
        expect(screen.getByTestId('fuel-po-replaces')).toHaveTextContent(
            'Replaces FPO-2026-0042',
        );
        expect(screen.getByTestId('fuel-po-offline-footer')).toHaveTextContent(
            /Saved on this device · Synced 09:45/,
        );

        // Verify the authorization card and Record refueling CTA are ordered together at the top.
        const topNodes = screen.getAllByTestId(
            /^(fuel-authorization-card|fuel-record-refueling-button)$/,
        );
        expect(topNodes.map((n) => n.props.testID)).toEqual([
            'fuel-authorization-card',
            'fuel-record-refueling-button',
        ]);

        const recordBtn = screen.getByTestId('fuel-record-refueling-button');
        expect(recordBtn).toBeEnabled();
        await fireEvent.press(recordBtn);
        expect(onRecord).toHaveBeenCalledTimes(1);
    });

    it('flips to EXPIRED — DO NOT DISPENSE offline when po_expires_at is in the past while keeping Record refueling enabled', async () => {
        const onRecord = jest.fn();
        const pastExpiry = new Date(Date.now() - 60 * 60 * 1000).toISOString();

        const screen = await render(
            <FuelRequestDetail
                request={{
                    ...baseRequest,
                    is_po_expired: false,
                    po_expires_at: pastExpiry,
                    can_record: true,
                }}
                busy={false}
                withdrawPending={false}
                logPending={false}
                isOnline={false}
                syncedAt={new Date().toISOString()}
                onRecord={onRecord}
                onWithdraw={jest.fn()}
                onResubmit={jest.fn()}
                onBack={jest.fn()}
            />,
        );

        expect(screen.getByTestId('fuel-po-expired-banner')).toHaveTextContent(
            /EXPIRED — DO NOT DISPENSE/,
        );
        expect(
            screen.getByTestId('fuel-expired-po-record-guidance'),
        ).toHaveTextContent(
            /This PO has expired — do not dispense new fuel\. If you already refuelled before expiry while offline, record your receipt below\./,
        );
        expect(
            StyleSheet.flatten(
                screen.getByTestId('fuel-authorization-card').props.style,
            ).borderColor,
        ).toBe(lightThemeColors.hazardRed);

        const recordBtn = screen.getByRole('button', {
            name: 'Record refueling',
        });
        expect(recordBtn).toBeEnabled();
        expect(recordBtn.props.accessibilityHint).toBe(
            'Only if you already refuelled before expiry (flagged for office review)',
        );
        await fireEvent.press(recordBtn);
        expect(onRecord).toHaveBeenCalledTimes(1);
    });

    it('treats exact expiry timestamp (expiresAt === nowMs) as expired', () => {
        const expiryIso = '2026-12-02T08:00:00.000Z';
        const expiryMs = Date.parse(expiryIso);

        expect(
            isFuelPoExpired(
                {
                    ...baseRequest,
                    is_po_expired: false,
                    po_expires_at: expiryIso,
                },
                expiryMs - 1,
            ),
        ).toBe(false);
        expect(
            isFuelPoExpired(
                {
                    ...baseRequest,
                    is_po_expired: false,
                    po_expires_at: expiryIso,
                },
                expiryMs,
            ),
        ).toBe(true);
    });

    it('prefers po_issued_by_name over verified_by_name and approved_by_name, and flips open PO pass to EXPIRED on live tick', async () => {
        jest.useFakeTimers();
        const startMs = Date.parse('2026-12-03T08:00:00.000Z');
        jest.setSystemTime(startMs);

        try {
            const screen = await render(
                <FuelAuthorizationCard
                    request={{
                        ...baseRequest,
                        is_po_expired: false,
                        po_expires_at: '2026-12-03T08:00:25.000Z',
                        approved_by_name: 'Approver One',
                        verified_by_name: 'Verifier Two',
                        po_issued_by_name: 'Issuer Three',
                    }}
                />,
            );

            expect(screen.getByText('Approved by Issuer Three')).toBeTruthy();
            expect(screen.getByTestId('fuel-po-active-header')).toBeTruthy();

            await act(async () => {
                jest.advanceTimersByTime(30_000);
            });

            expect(
                screen.getByTestId('fuel-po-expired-banner'),
            ).toHaveTextContent(/EXPIRED — DO NOT DISPENSE/);
        } finally {
            jest.useRealTimers();
        }
    });

    it('shows VOID / CANCELLED — DO NOT DISPENSE with cancellation reason and hides Record refueling for cancelled requests', async () => {
        const screen = await render(
            <FuelRequestDetail
                request={{
                    ...baseRequest,
                    status: 'cancelled',
                    can_record: false,
                    cancelled_at: '2026-12-01T08:45:00Z',
                    cancellation_reason: 'Driver rerouted to South yard',
                    superseded_by_po_number: 'FPO-2026-0099',
                }}
                busy={false}
                withdrawPending={false}
                logPending={false}
                onRecord={jest.fn()}
                onWithdraw={jest.fn()}
                onResubmit={jest.fn()}
                onBack={jest.fn()}
            />,
        );

        expect(
            screen.getByTestId('fuel-po-cancelled-banner'),
        ).toHaveTextContent(/VOID \/ CANCELLED — DO NOT DISPENSE/);
        expect(screen.getByTestId('fuel-po-number')).toHaveTextContent(
            'FPO-2026-0043',
        );
        expect(screen.getByTestId('fuel-po-replaced-by')).toHaveTextContent(
            'Replaced by FPO-2026-0099',
        );
        expect(screen.getByTestId('fuel-po-cancel-reason')).toHaveTextContent(
            'Driver rerouted to South yard',
        );
        expect(
            screen.queryByRole('button', { name: 'Record refueling' }),
        ).toBeNull();
    });

    it('renders source-specific headers for on_site_bowser and other_retail passes', async () => {
        const bowser = await render(
            <FuelAuthorizationCard
                request={{
                    ...baseRequest,
                    fuel_source: 'on_site_bowser',
                    po_number: null,
                    authorized_station_name: 'Taguig Yard Bowser #1',
                    po_expires_at: null,
                }}
            />,
        );
        expect(bowser.getByTestId('fuel-po-active-header')).toHaveTextContent(
            /ON-SITE BOWSER/,
        );
        await cleanup();

        const retail = await render(
            <FuelAuthorizationCard
                request={{
                    ...baseRequest,
                    fuel_source: 'other_retail',
                    po_number: null,
                    authorized_station_name: 'Shell C-5',
                    po_expires_at: null,
                }}
            />,
        );
        expect(retail.getByTestId('fuel-po-active-header')).toHaveTextContent(
            /OTHER RETAIL STATION/,
        );
    });

    it('shows calm bowser no-receipt state, PO number, slip #, and display burn rate on logged records', async () => {
        const screen = await render(
            <FuelRequestDetail
                request={{
                    ...baseRequest,
                    status: 'logged',
                    can_record: false,
                    fuel_source: 'on_site_bowser',
                    po_number: 'FPO-2026-0055',
                    logs: [
                        {
                            id: 501,
                            quantity_litres: '80.00',
                            odometer_km: 45600,
                            hour_meter: null,
                            total_cost: null,
                            fuel_station: 'Taguig Yard Bowser #1',
                            recorded_at: '2026-12-01T10:00:00Z',
                            is_anomaly: false,
                            anomaly_reason: null,
                            has_receipt: false,
                            receipt_state: 'not_required',
                            receipt_state_label: 'Not required (bowser)',
                            receipt_number: 'BWS-2026-041',
                            no_receipt_reason: 'on_site_bowser',
                            requires_receipt_review: false,
                            display_burn_rate: '5.00',
                            display_burn_rate_unit: 'km/L',
                        },
                    ],
                }}
                busy={false}
                withdrawPending={false}
                logPending={false}
                onRecord={jest.fn()}
                onWithdraw={jest.fn()}
                onResubmit={jest.fn()}
                onBack={jest.fn()}
            />,
        );

        expect(screen.getByText('FPO-2026-0055')).toBeTruthy();
        expect(screen.getByText('External PO')).toBeTruthy();
        expect(screen.getByText('PET-EXT-88')).toBeTruthy();
        expect(screen.getByText('5.00 km/L')).toBeTruthy();
        expect(screen.getByText('BWS-2026-041')).toBeTruthy();
        expect(
            screen.getByText('On-site bowser — no retail receipt required'),
        ).toBeTruthy();
        expect(
            screen.queryByText(
                'The office will review why there is no receipt.',
            ),
        ).toBeNull();
        expect(screen.queryByText('Office proxy')).toBeNull();
    });

    it('displays calm read-only office proxy attribution and proxy note when log.is_proxy_recorded is true', async () => {
        const screen = await render(
            <FuelRequestDetail
                request={{
                    ...baseRequest,
                    status: 'logged',
                    can_record: false,
                    logs: [
                        {
                            id: 502,
                            quantity_litres: '118.00',
                            odometer_km: 45520,
                            hour_meter: null,
                            total_cost: '7670.00',
                            fuel_station: 'Petron C-5 Diego Silang / Taguig',
                            recorded_at: '2026-12-01T11:15:00Z',
                            is_anomaly: false,
                            anomaly_reason: null,
                            has_receipt: true,
                            receipt_state: 'receipt_attached',
                            receipt_number: 'CS-7710',
                            requires_receipt_review: false,
                            is_proxy_recorded: true,
                            proxy_reason:
                                'Operator phone battery died at Petron C-5; OR received via dispatch',
                        },
                    ],
                }}
                busy={false}
                withdrawPending={false}
                logPending={false}
                onRecord={jest.fn()}
                onWithdraw={jest.fn()}
                onResubmit={jest.fn()}
                onBack={jest.fn()}
            />,
        );

        expect(screen.getByText('Recorded by')).toBeTruthy();
        expect(screen.getByText('Office proxy')).toBeTruthy();
        expect(screen.getByText('Proxy note')).toBeTruthy();
        expect(
            screen.getByText(
                'Operator phone battery died at Petron C-5; OR received via dispatch',
            ),
        ).toBeTruthy();
    });
});

describe('Station-aware <30s FuelLogForm', () => {
    it('adapts for petron_partner: PO header, pre-filled station summary, over-cap & low-meter soft warnings, Charge slip # inline, optional cost, and dispensed_at', async () => {
        const onSave = jest.fn<
            Promise<boolean>,
            [RecordFuelPayload, FuelReceiptUpload?]
        >(async () => true);
        const screen = await render(
            <FuelLogForm
                request={baseRequest}
                busy={false}
                isOnline
                outboxReady
                onSave={onSave}
                onCancel={jest.fn()}
            />,
        );

        expect(screen.getByTestId('fuel-log-context-header')).toHaveTextContent(
            'FPO-2026-0043 · Petron C-5 Diego Silang / Taguig',
        );
        expect(screen.getByTestId('fuel-log-context-cap')).toHaveTextContent(
            /Up to 120\.00 L diesel · CRN-2504/,
        );
        expect(
            screen.getByText('PO cap: 120.00 L. Enter litres dispensed.'),
        ).toBeTruthy();
        expect(screen.getByText('Charge slip total')).toBeTruthy();
        expect(
            screen.getByText(
                'Leave blank if your Petron slip shows litres only.',
            ),
        ).toBeTruthy();
        expect(screen.getByText('Petron charge slip photo')).toBeTruthy();
        expect(
            screen.getByTestId('fuel-more-details-station-summary'),
        ).toHaveTextContent('Station: Petron C-5 Diego Silang / Taguig');

        // Enter litres above PO cap and odometer below last recorded (45200): both warn without blocking!
        await fireEvent.changeText(
            screen.getByLabelText('Actual quantity'),
            '130',
        );
        await fireEvent.changeText(
            screen.getByLabelText('Odometer (km)'),
            '45100',
        );
        expect(
            screen.getByTestId('fuel-quantity-over-cap-warning'),
        ).toBeTruthy();
        expect(
            screen.getByTestId('fuel-meter-below-last-warning'),
        ).toBeTruthy();

        // Charge slip / Invoice # is directly below the photo card without opening More details.
        await fireEvent.changeText(
            screen.getByTestId('fuel-receipt-number-input'),
            'CS-9910',
        );

        await fireEvent.press(
            screen.getByTestId('fuel-receipt-picker-take-photo'),
        );
        await waitFor(() =>
            expect(ImagePicker.launchCameraAsync).toHaveBeenCalledTimes(1),
        );

        // Leave cost blank and save — allowed for Petron slips showing litres only.
        await fireEvent.press(screen.getByTestId('fuel-save-log-button'));

        await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
        expect(onSave).toHaveBeenCalledWith(
            expect.objectContaining({
                quantity_litres: 130,
                odometer_km: 45100,
                fuel_station: 'Petron C-5 Diego Silang / Taguig',
                receipt_number: 'CS-9910',
                dispensed_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
            }),
            expect.objectContaining({
                uri: 'file:///petron-slip.jpg',
                name: 'petron-slip.jpg',
                type: 'image/jpeg',
            }),
        );
        expect(onSave.mock.calls[0]?.[0].total_cost).toBeUndefined();
    });

    it('adapts for on_site_bowser: auto-selects on_site_bowser calm card, moves Total cost to More details, and saves without a photo', async () => {
        const onSave = jest.fn(async () => true);
        const bowserRequest: MobileFuelRequest = {
            ...baseRequest,
            id: 102,
            fuel_source: 'on_site_bowser',
            fuel_source_short_label: 'On-site bowser',
            authorized_station_name: 'Taguig Yard Bowser #1',
            po_number: null,
            po_expires_at: null,
        };

        const screen = await render(
            <FuelLogForm
                request={bowserRequest}
                busy={false}
                isOnline
                outboxReady
                onSave={onSave}
                onCancel={jest.fn()}
            />,
        );

        expect(screen.getByTestId('fuel-log-context-header')).toHaveTextContent(
            'On-site bowser · Taguig Yard Bowser #1',
        );
        expect(
            screen.getByTestId('fuel-bowser-no-receipt-card'),
        ).toHaveTextContent(/On-site bowser — no retail receipt required/);
        expect(
            screen.getByRole('button', {
                name: 'Attach bowser slip photo (optional)',
            }),
        ).toBeTruthy();

        // Total cost is tucked inside More details for rapid bowser logging.
        expect(screen.queryByLabelText('Total cost')).toBeNull();
        await fireEvent.press(screen.getByTestId('fuel-log-more-details'));
        expect(screen.getByLabelText('Total cost')).toBeTruthy();

        await fireEvent.changeText(
            screen.getByLabelText('Actual quantity'),
            '85',
        );
        await fireEvent.changeText(
            screen.getByLabelText('Odometer (km)'),
            '45500',
        );
        await fireEvent.changeText(
            screen.getByTestId('fuel-bowser-sheet-input'),
            'BWS-041',
        );

        await fireEvent.press(screen.getByTestId('fuel-save-log-button'));

        await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
        expect(onSave).toHaveBeenCalledWith(
            expect.objectContaining({
                quantity_litres: 85,
                odometer_km: 45500,
                fuel_station: 'Taguig Yard Bowser #1',
                receipt_number: 'BWS-041',
                no_receipt_reason: 'on_site_bowser',
                dispensed_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
            }),
            undefined,
        );
    });

    it('adapts for other_retail: surfaces Total cost (OR), Official Receipt (OR) photo, OR number, and inline Station name when blank', async () => {
        const onSave = jest.fn(async () => true);
        const retailRequest: MobileFuelRequest = {
            ...baseRequest,
            id: 103,
            fuel_source: 'other_retail',
            fuel_source_short_label: 'Other retail',
            authorized_station_name: null,
            po_number: null,
            po_expires_at: null,
        };

        const screen = await render(
            <FuelLogForm
                request={retailRequest}
                busy={false}
                isOnline
                outboxReady
                onSave={onSave}
                onCancel={jest.fn()}
            />,
        );

        expect(screen.getByText('Total cost (OR)')).toBeTruthy();
        expect(screen.getByText('Official Receipt (OR) photo')).toBeTruthy();
        expect(screen.getByTestId('fuel-receipt-number-input')).toBeTruthy();
        expect(screen.getByTestId('fuel-station-inline-input')).toBeTruthy();

        await fireEvent.changeText(
            screen.getByLabelText('Actual quantity'),
            '60',
        );
        await fireEvent.changeText(
            screen.getByLabelText('Odometer (km)'),
            '45400',
        );
        await fireEvent.changeText(
            screen.getByLabelText('Total cost (OR)'),
            '3600',
        );
        await fireEvent.changeText(
            screen.getByTestId('fuel-receipt-number-input'),
            'OR-7722',
        );
        await fireEvent.changeText(
            screen.getByTestId('fuel-station-inline-input'),
            'Shell C-5 Southbound',
        );
        await fireEvent.press(
            screen.getByTestId('fuel-receipt-picker-choose-gallery'),
        );
        await waitFor(() =>
            expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(
                1,
            ),
        );
        await fireEvent.press(screen.getByTestId('fuel-save-log-button'));

        await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
        expect(onSave).toHaveBeenCalledWith(
            expect.objectContaining({
                quantity_litres: 60,
                odometer_km: 45400,
                total_cost: 3600,
                receipt_number: 'OR-7722',
                fuel_station: 'Shell C-5 Southbound',
                dispensed_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
            }),
            expect.objectContaining({
                uri: 'file:///retail-or.jpg',
                name: 'retail-or.jpg',
                type: 'image/jpeg',
            }),
        );
    });

    it('flushes draft before camera launch, restores after remount, and clears after successful save', async () => {
        const { store, logDrafts } = makeMemoryDraftStore();
        const onSave = jest.fn(async () => true);

        const firstMount = await render(
            <FuelLogForm
                request={baseRequest}
                actorId={9}
                draftStore={store}
                busy={false}
                isOnline
                outboxReady
                onSave={onSave}
                onCancel={jest.fn()}
            />,
        );

        await fireEvent.changeText(
            firstMount.getByLabelText('Actual quantity'),
            '112',
        );
        await fireEvent.changeText(
            firstMount.getByLabelText('Odometer (km)'),
            '45450',
        );
        await fireEvent.changeText(
            firstMount.getByTestId('fuel-receipt-number-input'),
            'CS-4411',
        );

        // Immediately tap camera before debounce fires — draft must flush!
        await fireEvent.press(
            firstMount.getByTestId('fuel-receipt-picker-take-photo'),
        );
        await waitFor(() =>
            expect(store.saveFuelLogDraft).toHaveBeenCalledWith(
                9,
                101,
                expect.objectContaining({
                    quantity: '112',
                    meter: '45450',
                    receiptNumber: 'CS-4411',
                }),
            ),
        );

        // Simulate Android killing the screen and remounting FuelLogForm.
        await cleanup();

        const secondMount = await render(
            <FuelLogForm
                request={baseRequest}
                actorId={9}
                draftStore={store}
                busy={false}
                isOnline
                outboxReady
                onSave={onSave}
                onCancel={jest.fn()}
            />,
        );

        await waitFor(() =>
            expect(
                secondMount.getByLabelText('Actual quantity').props.value,
            ).toBe('112'),
        );
        expect(secondMount.getByLabelText('Odometer (km)').props.value).toBe(
            '45450',
        );
        expect(
            secondMount.getByTestId('fuel-receipt-number-input').props.value,
        ).toBe('CS-4411');
        expect(
            secondMount.getByText('Photo attached · petron-slip.jpg'),
        ).toBeTruthy();

        await fireEvent.press(secondMount.getByTestId('fuel-save-log-button'));
        await waitFor(() =>
            expect(store.clearFuelLogDraft).toHaveBeenCalledWith(9, 101),
        );
        expect(logDrafts.has('9:101')).toBe(false);
    });

    it('keeps the saved receipt and readings when typing starts before the draft loads', async () => {
        const { store } = makeMemoryDraftStore();
        let load: (value: unknown) => void = () => {};
        store.loadFuelLogDraft = jest.fn(
            () =>
                new Promise((resolve) => {
                    load = resolve as never;
                }),
        );
        const view = await render(
            <FuelLogForm
                request={baseRequest}
                actorId={9}
                draftStore={store}
                busy={false}
                isOnline
                outboxReady
                onSave={jest.fn(async () => true)}
                onCancel={jest.fn()}
            />,
        );

        await fireEvent.changeText(view.getByLabelText('Actual quantity'), '7');
        await act(async () => {
            load({
                quantity: '112',
                meter: '45450',
                cost: '',
                station: '',
                receiptNumber: 'CS-4411',
                remarks: '',
                noReceiptReason: null,
                noReceiptNote: '',
                receipt: { uri: 'file:///slip.jpg', fileName: 'slip.jpg' },
                savedAt: '2026-12-26T00:00:00Z',
            });
        });

        expect(view.getByLabelText('Actual quantity').props.value).toBe('7');
        expect(view.getByLabelText('Odometer (km)').props.value).toBe('45450');
        expect(view.getByText('Photo attached \u00b7 slip.jpg')).toBeTruthy();
    });

    it('drops the "explain" error once the reason no longer needs one', async () => {
        const view = await render(
            <FuelLogForm
                request={baseRequest}
                busy={false}
                isOnline
                outboxReady
                onSave={jest.fn(async () => true)}
                onCancel={jest.fn()}
            />,
        );
        const pick = async (id: string) => {
            await fireEvent.press(view.getByTestId('fuel-no-receipt-toggle'));
            await fireEvent.press(view.getByTestId(`fuel-no-receipt-${id}`));
        };
        await pick('other');
        await fireEvent.press(view.getByTestId('fuel-save-log-button'));
        expect(view.getByText('Explain why there is no receipt.')).toBeTruthy();

        await pick(
            fuelNoReceiptReasons.find((reason) => reason.value !== 'other')!
                .value,
        );
        expect(view.queryByText('Explain why there is no receipt.')).toBeNull();
    });

    it('opens one camera for a double tap', async () => {
        const { store } = makeMemoryDraftStore();
        const view = await render(
            <FuelLogForm
                request={baseRequest}
                actorId={9}
                draftStore={store}
                busy={false}
                isOnline
                outboxReady
                onSave={jest.fn(async () => true)}
                onCancel={jest.fn()}
            />,
        );
        await fireEvent.changeText(view.getByLabelText('Actual quantity'), '7');
        const launch = jest.mocked(ImagePicker.launchCameraAsync);
        launch.mockClear();
        const button = view.getByTestId('fuel-receipt-picker-take-photo');

        await act(async () => {
            void fireEvent.press(button);
            void fireEvent.press(button);
        });

        await waitFor(() => expect(launch).toHaveBeenCalled());
        expect(launch).toHaveBeenCalledTimes(1);
    });

    it('shows expired PO warning banner and Expired PO pill inside FuelLogForm when PO is expired', async () => {
        const screen = await render(
            <FuelLogForm
                request={{
                    ...baseRequest,
                    is_po_expired: true,
                    po_expires_at: '2026-12-02T08:00:00Z',
                }}
                busy={false}
                isOnline
                outboxReady
                onSave={jest.fn(async () => true)}
                onCancel={jest.fn()}
            />,
        );

        expect(
            screen.getByTestId('fuel-log-expired-po-warning'),
        ).toHaveTextContent(
            /PO expired - recording will be flagged for office review unless dispensed before expiry\./,
        );
        expect(screen.getByTestId('fuel-expired-po-pill')).toHaveTextContent(
            /Expired PO/,
        );
        expect(screen.queryByTestId('fuel-status-verified')).toBeNull();
    });
});
