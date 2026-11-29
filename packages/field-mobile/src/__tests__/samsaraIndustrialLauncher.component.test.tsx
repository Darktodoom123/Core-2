import {
    cleanup,
    fireEvent,
    render,
    within,
} from '@testing-library/react-native/pure';
import '@testing-library/react-native/matchers';
import React from 'react';
import { StyleSheet } from 'react-native';
import { AssignedJobsListScreen } from '../screens/AssignedJobsListScreen';
import { DocumentsWalletScreen } from '../screens/DocumentsWalletScreen';

const mockAuthUser = { id: 1, name: 'Alex Rivera' };
const mockApiClient = {};
jest.mock('../auth/AuthContext', () => ({
    useAuth: () => ({
        apiClient: mockApiClient,
        user: mockAuthUser,
    }),
}));

jest.mock('../services/walletService', () => ({
    WalletService: {
        getDocuments: jest.fn().mockResolvedValue([
            {
                id: 'doc-permit-01',
                category: 'road_permits',
                title: 'DPWH Special Heavy-Load Road Transit Permit',
                documentNumber: 'DPWH-NCR-2026-SP-8821',
                issuingAuthority:
                    'Department of Public Works and Highways (DPWH)',
                isExpired: false,
                status: 'valid',
                fileUri: 'test.pdf',
                isAvailableOffline: true,
            },
            {
                id: '2',
                category: 'load_test_certs',
                title: 'DOLE-OSHC 3rd-Party Annual Crane Load Test Certificate',
                documentNumber: 'DOLE-OSHC-2026',
                issuingAuthority: 'DOLE-OSHC',
                isExpired: false,
                status: 'valid',
                fileUri: 'test2.pdf',
                isAvailableOffline: false,
            },
        ]),
        makeAvailableOffline: jest
            .fn()
            .mockImplementation((doc) =>
                Promise.resolve({ ...doc, isAvailableOffline: true }),
            ),
        removeOfflineCopy: jest
            .fn()
            .mockImplementation((doc) =>
                Promise.resolve({ ...doc, isAvailableOffline: false }),
            ),
    },
}));
import { DvirScreen } from '../screens/DvirScreen';
import { lightThemeColors } from '../theme/tokens';
import type { DispatchJob } from '../types/index';
import { odometerInput } from './dvir-more-details';
import { takeWalkaroundPhotos } from './dvir-test-photos';

describe('Samsara-Style Heavy Equipment Launcher & Safety Gauntlets', () => {
    afterEach(async () => {
        await cleanup();
        jest.clearAllMocks();
    });

    const mockJob: DispatchJob = {
        id: 101,
        reference: 'DISP-2026-0891',
        title: '50T Crane Dual Pick & Set',
        status: {
            value: 'arrived',
            label: 'Arrived at Site',
        },
        priority: {
            value: 'priority',
            label: 'Priority',
        },
        scheduled_start: '2026-08-31T08:00:00Z',
        site: 'DMCI Power Plant Block B',
        client: 'DMCI Power & Infra Corp',
        version: 1,
        capabilities: {
            can_respond: true,
            can_update_status: true,
            can_share_location: true,
        },
        asset_assignments: [
            {
                id: 1,
                operational_asset_id: 50,
                asset_name: '50T Tadano All-Terrain Crane',
                asset_code: 'ALB-CRN-050',
                asset_kind: 'mobile_crane',
            },
        ],
    };

    describe('AssignedJobsListScreen Persistent Duty Bar', () => {
        it('opens Hours of Service from the duty bar; there is no second picker on home', async () => {
            const onOpenHos = jest.fn();

            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    jobs={[mockJob]}
                    onOpenHos={onOpenHos}
                    onRefresh={jest.fn()}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                    shiftInfo={{
                        status: 'on_shift',
                        dutyStatus: 'operating',
                        hoursElapsed: 4.0,
                        limitCounterMinutes: 180,
                    }}
                />,
            );

            expect(view.getByText('On duty · Crane operating')).toBeTruthy();
            expect(view.getByTestId('shift-hours')).toHaveTextContent('3h 00m');
            expect(view.getByText('of 10h operating + driving')).toBeTruthy();

            await fireEvent.press(view.getByTestId('hero-duty-status-bar'));
            expect(onOpenHos).toHaveBeenCalled();
            expect(view.queryByTestId('duty-status-sheet')).toBeNull();
        });

        it('renders neutral launcher tiles in a non-scrolling grid with user-friendly text', async () => {
            const onOpenHos = jest.fn();
            const onOpenDvir = jest.fn();
            const onOpenDocs = jest.fn();
            const onOpenVehicle = jest.fn();
            const onOpenRental = jest.fn();
            const onOpenFuel = jest.fn();

            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    jobs={[
                        {
                            ...mockJob,
                            // Waiting for a reply, so Dispatch is badged.
                            my_assignment: {
                                id: 1,
                                response_status: 'pending',
                                response_status_label: 'Pending',
                            },
                        } as DispatchJob,
                    ]}
                    onOpenDocuments={onOpenDocs}
                    onOpenDvir={onOpenDvir}
                    onOpenFuel={onOpenFuel}
                    onOpenHos={onOpenHos}
                    onOpenRental={onOpenRental}
                    onOpenVehicle={onOpenVehicle}
                    onRefresh={jest.fn()}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                    shiftInfo={{
                        status: 'on_shift',
                        dutyStatus: 'operating',
                        hoursElapsed: 4.0,
                    }}
                />,
            );

            // Verify friendly text labels
            expect(view.getByText('Hours of\nService')).toBeTruthy();
            expect(view.getByText('Vehicle\nInspection')).toBeTruthy();
            expect(view.queryByText('Drive\nRoutes')).toBeNull();
            expect(view.getAllByText('Documents').length).toBeGreaterThan(0);
            expect(view.getByText('Machine\nProfile')).toBeTruthy();
            expect(view.getByText('Dispatch')).toBeTruthy();
            // Tiles show titles only; the detail is read out, not drawn.
            expect(view.queryByText('Intake & Orders')).toBeNull();
            expect(
                view.getByLabelText(/Dispatch tile, Intake & Orders/),
            ).toBeTruthy();
            expect(view.getByText('Rental\nHandover')).toBeTruthy();
            expect(view.getByText('Fuel')).toBeTruthy();

            // The grid wraps instead of scrolling sideways (Docs/design/mobile.md).
            const grid = view.getByTestId('industrial-tile-grid');
            expect(grid.props.horizontal).toBeFalsy();
            expect(view.queryByTestId('tile-routes')).toBeNull();

            // Row layout: lifecycle actions first, then supporting tools.
            const row1 = view.getByTestId('tile-row-1');
            const row2 = view.getByTestId('tile-row-2');
            expect(within(row1).getByTestId('tile-hos')).toBeTruthy();
            expect(within(row1).getByTestId('tile-dvir')).toBeTruthy();
            expect(within(row1).getByTestId('tile-forms')).toBeTruthy();
            expect(within(row2).getByTestId('tile-documents')).toBeTruthy();
            expect(within(row2).getByTestId('tile-vehicle')).toBeTruthy();
            expect(within(row2).getByTestId('tile-rental')).toBeTruthy();
            expect(within(grid).getByTestId('tile-fuel')).toBeTruthy();

            // Tiles are navigation, not status: neutral surface, hairline
            // border, no per-tile hue and no resting shadow.
            for (const id of [
                'hos',
                'dvir',
                'forms',
                'documents',
                'vehicle',
                'rental',
                'fuel',
            ]) {
                const tileStyle = StyleSheet.flatten(
                    view.getByTestId(`tile-${id}`).props.style,
                );
                expect(tileStyle).toEqual(
                    expect.objectContaining({
                        backgroundColor: lightThemeColors.surface,
                        borderColor: lightThemeColors.border,
                        borderWidth: 1,
                        borderRadius: 12,
                    }),
                );
                expect(tileStyle.elevation).toBe(1);
                expect(tileStyle.boxShadow).toBeUndefined();
            }

            // State appears only as a badge; a pending dispatch is an action,
            // so its count badge uses Signal Gold.
            const badgeStyle = StyleSheet.flatten(
                view.getByTestId('tile-forms-badge').props.style,
            );
            expect(badgeStyle.backgroundColor).toBe(
                lightThemeColors.brandAmber,
            );

            // Text respects the 12sp floor.
            for (const label of ['Dispatch', 'Fuel']) {
                const textStyle = StyleSheet.flatten(
                    view.getByText(label).props.style,
                );
                expect(textStyle.fontSize).toBeGreaterThanOrEqual(12);
            }

            await fireEvent.press(view.getByTestId('tile-hos'));
            expect(onOpenHos).toHaveBeenCalled();

            await fireEvent.press(view.getByTestId('tile-dvir'));
            expect(onOpenDvir).toHaveBeenCalled();

            await fireEvent.press(view.getByTestId('tile-documents'));
            expect(onOpenDocs).toHaveBeenCalled();

            await fireEvent.press(view.getByTestId('tile-vehicle'));
            expect(onOpenVehicle).toHaveBeenCalled();

            await fireEvent.press(view.getByTestId('tile-rental'));
            expect(onOpenRental).toHaveBeenCalled();

            await fireEvent.press(view.getByTestId('tile-fuel'));
            expect(onOpenFuel).toHaveBeenCalled();
        });

        it('opens DispatchIntakeSheet from Dispatch tile to inspect orders and accept assignment', async () => {
            const onAccept = jest.fn();
            const onOpenForms = jest.fn();

            const pendingJob: DispatchJob = {
                ...mockJob,
                id: 202,
                version: 3,
                status: {
                    value: 'dispatched',
                    label: 'Dispatched',
                },
                my_assignment: {
                    id: 77,
                    response_status: 'pending',
                    response_status_label: 'Pending Response',
                    assigned_at: '2026-08-31T08:00:00Z',
                },
            };

            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    jobs={[pendingJob]}
                    onAcceptAssignment={onAccept}
                    onOpenForms={onOpenForms}
                    onRefresh={jest.fn()}
                    onRejectAssignment={jest.fn()}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                    shiftInfo={{
                        status: 'on_shift',
                        dutyStatus: 'operating',
                        hoursElapsed: 4.5,
                    }}
                />,
            );

            // Press Dispatch tile
            await fireEvent.press(view.getByTestId('tile-forms'));
            expect(onOpenForms).toHaveBeenCalled();

            // Sheet opens on the pending assignment
            expect(view.getByTestId('dispatch-intake-sheet')).toBeTruthy();
            expect(view.getByTestId('intake-tab-pending')).toHaveTextContent(
                'Respond1',
            );
            expect(view.getByTestId('dispatch-intake-job-202')).toBeTruthy();

            // Accept assignment
            await fireEvent.press(
                view.getByTestId('accept-assignment-btn-202'),
            );
            expect(onAccept).toHaveBeenCalledWith(202, 77, 3);

            // Close sheet
            await fireEvent.press(
                view.getByTestId('close-dispatch-intake-btn'),
            );
            expect(view.queryByTestId('dispatch-intake-sheet')).toBeNull();
        });

        it('opens DispatchIntakeSheet from Dispatch tile and allows rejecting assignment with reason', async () => {
            const onAccept = jest.fn();
            const onReject = jest.fn();

            const pendingJob: DispatchJob = {
                ...mockJob,
                id: 303,
                version: 2,
                status: {
                    value: 'dispatched',
                    label: 'Dispatched',
                },
                my_assignment: {
                    id: 99,
                    response_status: 'pending',
                    response_status_label: 'Pending Response',
                    assigned_at: '2026-08-31T08:00:00Z',
                },
            };

            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    jobs={[pendingJob]}
                    onAcceptAssignment={onAccept}
                    onRefresh={jest.fn()}
                    onRejectAssignment={onReject}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                    shiftInfo={{
                        status: 'on_shift',
                        dutyStatus: 'operating',
                        hoursElapsed: 4.0,
                    }}
                />,
            );

            // The tile's detail is in its accessibility label
            expect(
                view.getByLabelText(/Dispatch tile, Intake & Orders/),
            ).toBeTruthy();

            // Press Dispatch tile
            await fireEvent.press(view.getByTestId('tile-forms'));

            // Sheet opens and displays pending assignment
            expect(view.getByTestId('dispatch-intake-sheet')).toBeTruthy();
            expect(view.getByText('Dispatch orders')).toBeTruthy();
            expect(view.getByTestId('dispatch-intake-job-303')).toBeTruthy();
            expect(view.getByTestId('decline-assignment-btn-303')).toBeTruthy();

            // Decline opens the reason sheet; Other needs a written reason
            await fireEvent.press(
                view.getByTestId('decline-assignment-btn-303'),
            );
            await fireEvent.press(view.getByTestId('decline-reason-Other'));
            await fireEvent.changeText(
                view.getByTestId('decline-reason-note'),
                'Boom extension not rated for 50T lift at DMCI site.',
            );
            await fireEvent.press(view.getByTestId('decline-reason-confirm'));

            expect(onReject).toHaveBeenCalledWith(
                303,
                99,
                'Boom extension not rated for 50T lift at DMCI site.',
                2,
            );

            // Close sheet
            await fireEvent.press(
                view.getByTestId('close-dispatch-intake-btn'),
            );
            expect(view.queryByTestId('dispatch-intake-sheet')).toBeNull();
        });

        it('auto-selects the Active tab in DispatchIntakeSheet when opened with zero pending orders and allows selecting a job', async () => {
            const onSelectJob = jest.fn();

            const acceptedJob: DispatchJob = {
                ...mockJob,
                id: 404,
                version: 4,
                status: {
                    value: 'working',
                    label: 'Working On Site',
                },
                my_assignment: {
                    id: 112,
                    response_status: 'accepted',
                    response_status_label: 'Accepted',
                    assigned_at: '2026-08-31T08:00:00Z',
                },
            };

            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    jobs={[acceptedJob]}
                    onRefresh={jest.fn()}
                    onSelectJob={onSelectJob}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                    shiftInfo={{
                        status: 'on_shift',
                        dutyStatus: 'operating',
                        hoursElapsed: 4.0,
                    }}
                />,
            );

            // Open Dispatch tile
            await fireEvent.press(view.getByTestId('tile-forms'));

            // Sheet opens on the Active tab since there are 0 pending orders
            expect(view.getByTestId('dispatch-intake-sheet')).toBeTruthy();
            expect(view.getByTestId('intake-tab-active')).toHaveTextContent(
                'Active1',
            );
            expect(view.getByTestId('dispatch-intake-job-404')).toBeTruthy();

            // Select job closes sheet and invokes callback
            await fireEvent.press(
                within(view.getByTestId('dispatch-intake-sheet')).getByTestId(
                    'job-card-404',
                ),
            );
            expect(onSelectJob).toHaveBeenCalledWith(404);
            expect(view.queryByTestId('dispatch-intake-sheet')).toBeNull();
        });
    });

    describe('DvirScreen Pre-Trip & Post-Trip Engine', () => {
        it('renders pre-trip walkaround, updates meter values, and completes sign-off', async () => {
            const onBack = jest.fn();
            const onSave = jest.fn();

            const view = await render(
                <DvirScreen
                    activeJobReference="DISP-2026-0891"
                    assetCode="ALB-CRN-050"
                    assetName="50T Tadano All-Terrain Crane"
                    inspectorName="Alex Rivera (Certified Crane Operator)"
                    onBack={onBack}
                    onSaveInspectionRecord={onSave}
                />,
            );
            await takeWalkaroundPhotos(view);

            expect(view.getByText('Vehicle inspection')).toBeTruthy();
            expect(view.getByText('Pre-trip')).toBeTruthy();
            expect(view.getByText('Post-trip')).toBeTruthy();
            expect(await odometerInput(view)).toBeTruthy();

            // Enter odometer & hour meter
            await fireEvent.changeText(await odometerInput(view), '42180');
            await fireEvent.changeText(
                view.getByTestId('input-engine-hours'),
                '1850.0',
            );

            // Complete DVIR
            await fireEvent.press(view.getByTestId('dvir-attestation'));
            await fireEvent.press(view.getByTestId('complete-dvir-button'));
            expect(onSave).toHaveBeenCalledWith(
                expect.objectContaining({
                    assetCode: 'ALB-CRN-050',
                    type: 'pre_trip',
                    startingOdometerKm: 42180,
                    engineHours: 1850.0,
                    signatureCaptured: true,
                }),
            );
        });

        it('supports Post-Trip parked & secured shutdown checklists', async () => {
            const view = await render(
                <DvirScreen
                    assetCode="ALB-CRN-050"
                    assetKind="crane"
                    initialMode="post_trip"
                />,
            );

            // Switch to Post-Trip tab
            await fireEvent.press(view.getByTestId('tab-post-trip'));
            expect(view.getByText('PARKED & SECURED')).toBeTruthy();
            expect(
                view.getByTestId('post-trip-check-post-trip-parking-brake'),
            ).toBeTruthy();
            expect(
                view.getByTestId('post-trip-check-post-trip-wheel-chocks'),
            ).toBeTruthy();
            expect(
                view.getByTestId('post-trip-check-post-trip-outriggers'),
            ).toBeTruthy();
        });
    });

    describe('DocumentsWalletScreen In-Cab Digital Cache', () => {
        it('renders road permits, load certs, licenses, and permits previewing certificate', async () => {
            const onBack = jest.fn();

            const view = await render(
                <DocumentsWalletScreen
                    assetCode="ALB-CRN-050"
                    onBack={onBack}
                    operatorName="Alex Rivera"
                />,
            );

            expect(view.getByText('Documents & permits')).toBeTruthy();
            expect(
                await view.findByText(
                    'DPWH Special Heavy-Load Road Transit Permit',
                ),
            ).toBeTruthy();
            expect(
                await view.findByText(
                    'DOLE-OSHC 3rd-Party Annual Crane Load Test Certificate',
                ),
            ).toBeTruthy();

            // Filter by road permits
            await fireEvent.press(view.getByTestId('filter-road_permits'));
            expect(
                await view.findByText(
                    'DPWH Special Heavy-Load Road Transit Permit',
                ),
            ).toBeTruthy();

            // Open source document modal
            await fireEvent.press(
                view.getByTestId('view-doc-btn-doc-permit-01'),
            );
            expect(await view.findByTestId('certificate-modal')).toBeTruthy();
            // The viewer leads with the reported status and the real record,
            // never an imitation certificate.
            expect(await view.findByTestId('doc-viewer-status')).toBeTruthy();
            expect(
                view.getAllByText('DPWH-NCR-2026-SP-8821').length,
            ).toBeGreaterThanOrEqual(1);
            expect(view.queryByText('CORE-2 OPERATIONS')).toBeNull();
        });
    });
});
