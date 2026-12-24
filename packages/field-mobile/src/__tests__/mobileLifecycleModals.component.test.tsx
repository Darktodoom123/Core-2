import {
    cleanup,
    fireEvent,
    render,
    within,
} from '@testing-library/react-native/pure';
import '@testing-library/react-native/matchers';
import React from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FuelSheet } from '../components/fuel/fuel-pickers';
import {
    OnSiteConfirmationModal,
    PreTripDefectFallbackModal,
    ReplacementRequestSheet,
} from '../components/index';
import { DigitalSignatureModal } from '../components/signature/DigitalSignatureModal';
import { AssignedJobsListScreen } from '../screens/AssignedJobsListScreen';
import { DispatchOrdersScreen } from '../screens/DispatchOrdersScreen';
import { DocumentViewerSheet } from '../screens/documents/document-viewer-sheet';
import { DvirScreen } from '../screens/DvirScreen';
import { HosScreen } from '../screens/HosScreen';
import { lightThemeColors } from '../theme/tokens';
import type { DispatchJob } from '../types/index';

describe('Mobile Lifecycle Modals & Operational Safeguards', () => {
    afterEach(async () => {
        await cleanup();
        jest.clearAllMocks();
    });

    const mockAcceptedJob: DispatchJob = {
        id: 101,
        reference: 'DISP-LIFECYCLE-101',
        title: 'C-5 Station Foundation Lift',
        status: {
            value: 'accepted',
            label: 'Accepted by Operator',
        },
        priority: {
            value: 'priority',
            label: 'Priority',
        },
        scheduled_start: '2026-09-04T08:00:00Z',
        site: 'C-5 Ortigas Ext. Northbound',
        client: 'Metro Manila Subway Consortium',
        version: 2,
        capabilities: {
            can_respond: true,
            can_update_status: true,
            can_share_location: true,
        },
        my_assignment: {
            id: 201,
            response_status: 'accepted',
            response_status_label: 'Accepted',
        },
        asset_assignments: [
            {
                id: 1,
                operational_asset_id: 101,
                asset_name: '100T Liebherr All-Terrain Crane',
                asset_code: 'CRN-101',
                asset_kind: 'crane',
            },
        ],
    };

    describe('OnSiteConfirmationModal', () => {
        it('prompts operator for physical arrival and confirms telemetry activation', async () => {
            const onConfirm = jest.fn();
            const onCancel = jest.fn();

            const view = await render(
                <OnSiteConfirmationModal
                    assetCode="CRN-101"
                    onCancel={onCancel}
                    onConfirm={onConfirm}
                    visible={true}
                />,
            );

            expect(view.getByTestId('on-site-confirmation-modal')).toBeTruthy();
            // "On site" means the jobsite only; this modal starts the unit.
            expect(view.getByText('Start CRN-101?')).toBeTruthy();
            expect(
                view.getByText(/Confirm you're at.*CRN-101.*Location sharing/),
            ).toBeTruthy();
            expect(view.getByText('Start unit')).toBeTruthy();
            expect(view.queryByText(/on.site|physically/i)).toBeNull();

            await fireEvent.press(view.getByTestId('confirm-on-site-btn'));
            expect(onConfirm).toHaveBeenCalledTimes(1);

            await fireEvent.press(view.getByTestId('cancel-on-site-btn'));
            expect(onCancel).toHaveBeenCalledTimes(1);
        });

        it('rises as a bottom sheet with a gold 56dp Start unit (frame 25)', async () => {
            const view = await render(
                <OnSiteConfirmationModal
                    assetCode="CRN-2504"
                    onCancel={jest.fn()}
                    onConfirm={jest.fn()}
                    visible
                />,
            );
            const style = (id: string) =>
                StyleSheet.flatten(view.getByTestId(id).props.style);

            expect(style('on-site-confirmation-modal').justifyContent).toBe(
                'flex-end',
            );
            expect(style('confirm-on-site-btn').backgroundColor).toBe(
                lightThemeColors.brandAmber,
            );
            expect(style('confirm-on-site-btn').minHeight).toBe(56);
            expect(style('cancel-on-site-btn').minHeight).toBe(48);
            expect(view.getByTestId('on-site-privacy-note')).toBeTruthy();
        });
    });

    describe('ReplacementRequestSheet', () => {
        it('asks dispatch for a replacement in the operator’s own words, never picking a unit', async () => {
            const onSend = jest.fn();
            const onClose = jest.fn();

            const view = await render(
                <ReplacementRequestSheet
                    assetCode="CRN-101"
                    canSend
                    jobReference="DSP-2026-0104"
                    onClose={onClose}
                    onSend={onSend}
                    visible
                />,
            );

            // Frame 27: a full screen with the shared header and strip.
            expect(view.getByText('Ask for a replacement unit')).toBeTruthy();
            expect(view.getByTestId('tile-screen-context')).toHaveTextContent(
                'CRN-101 · DSP-2026-0104',
            );
            expect(
                view.getByText(
                    'Only dispatch can assign another unit. You stay on CRN-101 until they do, and your job updates when they reassign it.',
                ),
            ).toBeTruthy();
            expect(view.getByText('Required')).toBeTruthy();
            const send = StyleSheet.flatten(
                view.getByTestId('replacement-request-send').props.style,
            );
            expect(send.backgroundColor).toBe(lightThemeColors.brandAmber);
            expect(send.minHeight).toBe(56);
            expect(view.getByTestId('replacement-request-cancel')).toBeTruthy();
            expect(view.queryByTestId(/unit-option-/)).toBeNull();
            expect(
                view.getByTestId('replacement-request-send').props
                    .accessibilityState,
            ).toMatchObject({ disabled: true });

            await fireEvent.changeText(
                view.getByTestId('replacement-request-note'),
                '  Hoist brake slipping  ',
            );
            await fireEvent.press(view.getByTestId('replacement-request-send'));

            expect(onSend).toHaveBeenCalledWith('Hoist brake slipping');
            expect(onClose).toHaveBeenCalled();
        });

        it('explains what to do when there is no job to send it with', async () => {
            const view = await render(
                <ReplacementRequestSheet
                    assetCode="CRN-101"
                    canSend={false}
                    onClose={jest.fn()}
                    onSend={jest.fn()}
                    visible
                />,
            );

            expect(view.getByTestId('replacement-request-no-job')).toBeTruthy();
            expect(view.queryByTestId('replacement-request-send')).toBeNull();
        });
    });

    describe('PreTripDefectFallbackModal', () => {
        it('renders safety lockout alert, HoS On Duty preservation, and offers replacement/standby', async () => {
            const onRequestReplacement = jest.fn();
            const onStandby = jest.fn();
            const onClose = jest.fn();

            const view = await render(
                <PreTripDefectFallbackModal
                    assetCode="CRN-101"
                    onClose={onClose}
                    onStandby={onStandby}
                    onRequestReplacement={onRequestReplacement}
                    visible={true}
                />,
            );

            expect(
                view.getByTestId('pre-trip-defect-fallback-modal'),
            ).toBeTruthy();
            // Frame 32: header, red band, then what happens next.
            expect(view.getByText('Safety lockout')).toBeTruthy();
            expect(view.getByText('Pre-trip safety lockout')).toBeTruthy();
            expect(
                view.getByText(
                    'Unit CRN-101 failed its pre-trip inspection. It is locked out of dispatch once your inspection reaches the server.',
                ),
            ).toBeTruthy();
            expect(view.getByText('You stay On Duty')).toBeTruthy();
            expect(view.getByText('Unit stays out of dispatch')).toBeTruthy();
            expect(view.getByText('Dispatch assigns a new unit')).toBeTruthy();
            expect(view.getByText('Switch to Standby')).toBeTruthy();

            await fireEvent.press(
                view.getByTestId('fallback-request-replacement-btn'),
            );
            expect(onRequestReplacement).toHaveBeenCalledTimes(1);

            // Tap Standby / Await Dispatch
            await fireEvent.press(view.getByTestId('fallback-standby-btn'));
            expect(onStandby).toHaveBeenCalledTimes(1);

            const container = view.getByTestId(
                'pre-trip-defect-fallback-modal',
            );
            expect(container.props.edges).toMatchObject({
                top: 'additive',
                bottom: 'additive',
            });
            expect(
                view.getByTestId('pre-trip-defect-fallback-scroll'),
            ).toBeTruthy();
        });
    });

    describe('Modal safe-area and keyboard wrappers', () => {
        const metrics = {
            frame: { x: 0, y: 0, width: 390, height: 844 },
            insets: { top: 24, left: 0, right: 0, bottom: 34 },
        };

        it('applies SafeAreaView and KeyboardAvoidingView in DigitalSignatureModal', async () => {
            const view = await render(
                <SafeAreaProvider initialMetrics={metrics}>
                    <DigitalSignatureModal
                        jobReference="DSP-101"
                        onClose={jest.fn()}
                        onConfirmSignature={jest.fn()}
                        visible
                    />
                </SafeAreaProvider>,
            );

            expect(
                view.getByTestId('digital-signature-modal').props.edges,
            ).toMatchObject({
                top: 'additive',
                bottom: 'additive',
            });
            expect(
                view.getByTestId('digital-signature-modal-keyboard-view'),
            ).toBeTruthy();
        });

        it('applies bottom safe-area insets and ScrollView in OnSiteConfirmationModal', async () => {
            const view = await render(
                <SafeAreaProvider initialMetrics={metrics}>
                    <OnSiteConfirmationModal
                        assetCode="CRN-101"
                        onCancel={jest.fn()}
                        onConfirm={jest.fn()}
                        visible
                    />
                </SafeAreaProvider>,
            );

            expect(
                view.getByTestId('on-site-confirmation-scroll'),
            ).toBeTruthy();
            const modal = view.getByTestId('on-site-confirmation-modal');
            const sheet = modal.children[0] as unknown as {
                props: { style: unknown };
            };
            expect(
                StyleSheet.flatten(sheet.props.style as never),
            ).toMatchObject({
                paddingBottom: 34,
                maxHeight: '90%',
            });
        });

        it('applies top and bottom safe-area insets in DocumentViewerSheet and FuelSheet', async () => {
            const docView = await render(
                <SafeAreaProvider initialMetrics={metrics}>
                    <DocumentViewerSheet
                        doc={{
                            id: 'doc-1',
                            title: 'Crane Permit',
                            category: 'road_permits',
                            documentNumber: 'DOC-001',
                            issuingAuthority: 'LTO',
                            issuedDate: '2026-01-01',
                            status: 'valid',
                        }}
                        isDownloading={false}
                        onClose={jest.fn()}
                        onMakeOffline={jest.fn()}
                        onRemoveOffline={jest.fn()}
                    />
                </SafeAreaProvider>,
            );
            expect(
                StyleSheet.flatten(
                    docView.getByTestId('doc-viewer-sheet').props.style,
                ),
            ).toMatchObject({ marginTop: 24, paddingBottom: 34 });
            await cleanup();

            const fuelView = await render(
                <SafeAreaProvider initialMetrics={metrics}>
                    <FuelSheet
                        onClose={jest.fn()}
                        testID="fuel-picker-sheet"
                        title="Select unit"
                        visible
                    >
                        <></>
                    </FuelSheet>
                </SafeAreaProvider>,
            );
            expect(
                StyleSheet.flatten(
                    fuelView.getByTestId('fuel-picker-sheet').props.style,
                ),
            ).toMatchObject({ marginTop: 24, paddingBottom: 50 });
        });
    });

    describe('AssignedJobsListScreen Lifecycle Integration', () => {
        it('renders DOLE 9.0h warning banner and allows triggering relief handover', async () => {
            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    jobs={[mockAcceptedJob]}
                    onRefresh={jest.fn()}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                    shiftInfo={{
                        status: 'on_shift',
                        dutyStatus: 'operating',
                        startedAt: '06:00 AM',
                        hoursElapsed: 9.2,
                        limitCounterMinutes: 552,
                        doleWarning: true,
                    }}
                />,
            );

            expect(view.getByTestId('dole-shift-limit-banner')).toBeTruthy();
            expect(view.getByText('Close to the 10-hour limit')).toBeTruthy();
            expect(
                view.getByText(
                    'Plan a relief handover or end your shift before 10h.',
                ),
            ).toBeTruthy();
            // A full-width 48dp action, not a small chip inside the warning.
            expect(
                StyleSheet.flatten(
                    view.getByTestId('dole-handover-trigger-btn').props.style,
                ).minHeight,
            ).toBeGreaterThanOrEqual(48);
            expect(
                within(view.getByTestId('dole-shift-limit-banner')).getByText(
                    'Relief handover',
                ),
            ).toBeTruthy();

            // Press Relief Handover button in banner
            await fireEvent.press(
                view.getByTestId('dole-handover-trigger-btn'),
            );
            expect(view.getByTestId('relief-handover-modal')).toBeTruthy();
            expect(view.getByText('Hand over this unit')).toBeTruthy();
        });

        it('opens the hand-over side from the limit banner even after a claim was opened', async () => {
            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    isUnitLinked={false}
                    jobs={[]}
                    onRefresh={jest.fn()}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                />,
            );

            await fireEvent.press(
                view.getByTestId('incoming-handover-claim-btn'),
            );
            expect(view.getByText('Claim a unit')).toBeTruthy();
            await fireEvent.press(view.getByTestId('relief-handover-close'));

            await view.rerender(
                <AssignedJobsListScreen
                    isLoading={false}
                    jobs={[mockAcceptedJob]}
                    onRefresh={jest.fn()}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                    shiftInfo={{
                        status: 'on_shift',
                        dutyStatus: 'operating',
                        startedAt: '06:00 AM',
                        hoursElapsed: 9.2,
                        limitCounterMinutes: 552,
                        doleWarning: true,
                    }}
                />,
            );

            await fireEvent.press(
                view.getByTestId('dole-handover-trigger-btn'),
            );
            expect(view.getByText('Hand over this unit')).toBeTruthy();
            expect(view.queryByText('Claim a unit')).toBeNull();
        });

        it('states only what the server enforces once the 10h cap is reached', async () => {
            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    jobs={[mockAcceptedJob]}
                    onRefresh={jest.fn()}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                    shiftInfo={{
                        status: 'on_shift',
                        dutyStatus: 'standby',
                        startedAt: '06:00 AM',
                        hoursElapsed: 10.1,
                        limitCounterMinutes: 606,
                        doleWarning: true,
                    }}
                />,
            );

            expect(view.getByText('10-hour limit reached')).toBeTruthy();
            expect(
                view.getByText(
                    "You can't switch to Operating or Driving this shift. Hand over the unit or end your shift.",
                ),
            ).toBeTruthy();
            expect(view.queryByText(/Mandatory Rest/)).toBeNull();
        });

        it('renders assigned vehicle card locked to dispatch assignment without self-serve unit change button', async () => {
            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    jobs={[mockAcceptedJob]}
                    onRefresh={jest.fn()}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                />,
            );

            expect(view.getByTestId('hero-vehicle-card')).toBeTruthy();
            // The next job sits above the tiles, not under seven of them.
            const order = view
                .getAllByTestId(
                    /^(home-assignment-summary-card|industrial-tile-grid)$/,
                )
                .map((node) => node.props.testID);
            expect(order).toEqual([
                'home-assignment-summary-card',
                'industrial-tile-grid',
            ]);
            expect(view.getByText('CRN-101')).toBeTruthy();
            expect(view.getByText('Your unit')).toBeTruthy();
            expect(
                view.queryByTestId('vehicle-card-change-unit-btn'),
            ).toBeNull();
        });

        it('keeps the home dashboard free of full dispatch job cards', async () => {
            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    jobs={[mockAcceptedJob]}
                    onRefresh={jest.fn()}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                />,
            );

            expect(view.queryByTestId('job-card-101')).toBeNull();
            expect(view.queryByTestId('report-delay-btn-101')).toBeNull();
            // The job ref leads the context strip; the title heads the job row.
            expect(view.getByTestId('home-context-label')).toHaveTextContent(
                /DISP-LIFECYCLE-101$/,
            );
            expect(view.getByText('C-5 Station Foundation Lift')).toBeTruthy();
        });

        it('keeps delay evidence visible when the parent cannot enqueue it', async () => {
            const onSubmitDelay = jest
                .fn()
                .mockRejectedValue(new Error('Outbox unavailable.'));

            const view = await render(
                <DispatchOrdersScreen
                    jobs={[mockAcceptedJob]}
                    onSubmitDelay={onSubmitDelay}
                />,
            );

            await fireEvent.press(view.getByTestId('report-delay-btn-101'));
            await fireEvent.press(
                view.getByTestId('delay-reason-site_not_ready'),
            );
            await fireEvent.press(view.getByTestId('submit-delay-btn'));

            expect(onSubmitDelay).toHaveBeenCalledTimes(1);
            expect(view.getByTestId('report-delay-modal')).toBeTruthy();
            expect(view.getByText('Outbox unavailable.')).toBeTruthy();
        });

        it('renders I am On Site button on accepted jobs and triggers OnSiteConfirmationModal', async () => {
            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    jobs={[mockAcceptedJob]}
                    onRefresh={jest.fn()}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                />,
            );

            expect(view.getByTestId('start-unit-on-site-btn')).toBeTruthy();
            await fireEvent.press(view.getByTestId('start-unit-on-site-btn'));
            expect(view.getByTestId('on-site-confirmation-modal')).toBeTruthy();
        });

        it('shows an accessible tracking message when the device cannot provide a location fix', async () => {
            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    isUnitLinked
                    jobs={[mockAcceptedJob]}
                    locationTrackingError="No GPS fix is available yet. Check device Location Services; telemetry will retry automatically."
                    onRefresh={jest.fn()}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                />,
            );

            expect(view.getByTestId('location-tracking-error')).toBeTruthy();
            expect(view.getByText(/No GPS fix is available yet/)).toBeTruthy();
        });

        it('transitions from "I\'m On Site" button to "Start Pre-Trip DVIR Inspection" CTA after confirming link', async () => {
            const onLinkUnit = jest.fn();
            const onOpenDvir = jest.fn();

            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    jobs={[mockAcceptedJob]}
                    onLinkUnit={onLinkUnit}
                    onOpenDvir={onOpenDvir}
                    onRefresh={jest.fn()}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                />,
            );

            // Step 1: Unlinked state shows "I'm On Site" button, and pre-trip CTA does not exist yet
            expect(view.getByTestId('start-unit-on-site-btn')).toBeTruthy();
            expect(view.getByText("I'm at CRN-101 — start unit")).toBeTruthy();
            expect(view.queryByTestId('dvir-pending-banner')).toBeNull();
            expect(view.queryByTestId('start-pre-trip-dvir-btn')).toBeNull();

            // Step 2: Tap "I'm On Site" to open confirmation modal
            await fireEvent.press(view.getByTestId('start-unit-on-site-btn'));
            expect(view.getByTestId('on-site-confirmation-modal')).toBeTruthy();

            // Step 3: Confirm physical arrival
            await fireEvent.press(view.getByTestId('confirm-on-site-btn'));
            expect(onLinkUnit).toHaveBeenCalledWith('CRN-101');

            // Step 4: Verify "I'm On Site" button is GONE and replaced by Pre-Trip banner + CTA
            expect(view.queryByTestId('start-unit-on-site-btn')).toBeNull();
            expect(view.getByTestId('dvir-pending-banner')).toBeTruthy();
            expect(view.getByText('Pre-trip due')).toBeTruthy();
            expect(
                view.getByText(
                    'Do the walkaround inspection before you operate.',
                ),
            ).toBeTruthy();
            expect(view.getByTestId('start-pre-trip-dvir-btn')).toBeTruthy();

            // Step 5: Tapping "Start Pre-Trip DVIR Inspection" CTA calls onOpenDvir
            await fireEvent.press(view.getByTestId('start-pre-trip-dvir-btn'));
            expect(onOpenDvir).toHaveBeenCalledTimes(1);
        });

        it('shows the in-service unit with telemetry and release controls, and no Drive Mode, when pre-trip DVIR has passed', async () => {
            const onToggleLocationSharing = jest.fn();
            const onReleaseUnit = jest.fn();

            const view = await render(
                <AssignedJobsListScreen
                    dvirStatus="cleared"
                    isLoading={false}
                    isUnitLinked={true}
                    jobs={[mockAcceptedJob]}
                    locationSharingActive={true}
                    onRefresh={jest.fn()}
                    onReleaseUnit={onReleaseUnit}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    onToggleLocationSharing={onToggleLocationSharing}
                    outboxCommands={[]}
                />,
            );

            // Unlinked and pre-trip pending buttons are not rendered
            expect(view.queryByTestId('start-unit-on-site-btn')).toBeNull();
            expect(view.queryByTestId('dvir-pending-banner')).toBeNull();
            expect(view.queryByTestId('start-pre-trip-dvir-btn')).toBeNull();

            // Operating container and active badge are rendered
            expect(view.getByTestId('operating-mode-container')).toBeTruthy();
            expect(view.getByText('In service')).toBeTruthy();

            // Drive Mode was removed: nothing on home leads to it
            expect(view.queryByTestId('operating-drive-mode-btn')).toBeNull();
            expect(view.queryByText(/Drive Mode/)).toBeNull();

            // Tap Pause Telemetry
            const pauseBtn = view.getByTestId(
                'quick-action-pause-telemetry-btn',
            );
            expect(view.getByText('Pause location sharing')).toBeTruthy();
            await fireEvent.press(pauseBtn);
            expect(onToggleLocationSharing).toHaveBeenCalledTimes(1);

            // Tap Release Unit
            await fireEvent.press(
                view.getByTestId('quick-action-release-unit-btn'),
            );
            expect(onReleaseUnit).toHaveBeenCalledWith('CRN-101');
        });

        it('asks dispatch for a replacement from the lockout banner and stays on the locked unit', async () => {
            const onRequestReplacement = jest.fn();

            const view = await render(
                <AssignedJobsListScreen
                    canRequestReplacement
                    isLoading={false}
                    isUnitLinked={true}
                    jobs={[mockAcceptedJob]}
                    onChangeDutyStatus={jest.fn()}
                    onRefresh={jest.fn()}
                    onRequestReplacement={onRequestReplacement}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                    preTripDefectLockout={true}
                />,
            );

            expect(view.getByText('SAFETY LOCKOUT')).toBeTruthy();
            expect(view.queryByTestId('start-unit-on-site-btn')).toBeNull();

            await fireEvent.press(
                view.getByTestId('home-request-replacement-btn'),
            );
            await fireEvent.changeText(
                view.getByTestId('replacement-request-note'),
                'Outrigger cylinder leaking',
            );
            await fireEvent.press(view.getByTestId('replacement-request-send'));

            expect(onRequestReplacement).toHaveBeenCalledWith(
                'Outrigger cylinder leaking',
            );
            // Still locked out: only dispatch can assign another unit.
            expect(
                view.getByTestId('pre-trip-defect-lockout-banner'),
            ).toBeTruthy();
            expect(view.getByText(/Replacement requested/)).toBeTruthy();
            expect(view.queryByTestId('start-pre-trip-dvir-btn')).toBeNull();
        });

        it('switches to standby from pre-trip defect lockout banner preserving operator On Duty status', async () => {
            const onChangeDutyStatus = jest.fn();

            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    isUnitLinked={true}
                    jobs={[mockAcceptedJob]}
                    onChangeDutyStatus={onChangeDutyStatus}
                    onRefresh={jest.fn()}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                    preTripDefectLockout={true}
                />,
            );

            expect(
                view.getByTestId('pre-trip-defect-lockout-banner'),
            ).toBeTruthy();

            // Press Standby / Await Dispatch
            await fireEvent.press(view.getByTestId('fallback-standby-btn'));
            expect(onChangeDutyStatus).toHaveBeenCalledWith(
                'standby',
                'inspection_hold',
                'Pre-trip DVIR defect lockout',
            );
            // Duty status bar immediately reflects standby
            expect(view.getByText('SBY')).toBeTruthy();
            expect(view.getByText('On duty · Standby / delay')).toBeTruthy();
        });

        it('allows tapping the defect lockout banner header to open PreTripDefectFallbackModal and dismissing it', async () => {
            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    isUnitLinked={true}
                    jobs={[mockAcceptedJob]}
                    onRefresh={jest.fn()}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                    preTripDefectLockout={true}
                />,
            );

            expect(
                view.getByTestId('pre-trip-defect-lockout-banner'),
            ).toBeTruthy();
            expect(
                view.queryByTestId('pre-trip-defect-fallback-modal'),
            ).toBeNull();

            // Tap banner header to inspect lockout details modal
            await fireEvent.press(
                view.getByTestId('view-defect-lockout-details-btn'),
            );
            expect(
                view.getByTestId('pre-trip-defect-fallback-modal'),
            ).toBeTruthy();
            expect(view.getByText('Pre-trip safety lockout')).toBeTruthy();

            // Dismiss modal
            await fireEvent.press(view.getByTestId('close-fallback-modal-btn'));
            expect(
                view.queryByTestId('pre-trip-defect-fallback-modal'),
            ).toBeNull();
        });

        it('shows an honest duty line with no shift, never Unavailable', async () => {
            const view = await render(
                <AssignedJobsListScreen
                    isLoading={false}
                    jobs={[]}
                    onRefresh={jest.fn()}
                    onSelectJob={jest.fn()}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                    shiftInfo={{
                        status: 'off_shift',
                        dutyStatus: 'off_duty',
                        startedAt: null,
                        hoursElapsed: null,
                    }}
                />,
            );

            expect(view.getByTestId('hero-duty-status-bar')).toHaveTextContent(
                /No shift running/,
            );
            expect(view.queryByText(/Unavailable/)).toBeNull();
            expect(view.queryByText(/UNASSIGNED/)).toBeNull();
        });
    });

    describe('HosScreen DOLE & Safeguard Integration', () => {
        it('shows the DOLE warning banner near the 10h limit', async () => {
            const view = await render(
                <HosScreen
                    shiftInfo={{
                        status: 'on_shift',
                        dutyStatus: 'operating',
                        startedAt: '06:00 AM',
                        hoursElapsed: 9.5,
                        limitCounterMinutes: 570,
                        doleWarning: true,
                    }}
                />,
            );

            expect(view.getByTestId('dole-shift-limit-banner')).toBeTruthy();
            expect(
                view.getByText(
                    'Plan a relief handover or end your shift before 10h.',
                ),
            ).toBeTruthy();
        });

        it('sends a linked operator to the post-trip inspection before ending the shift', async () => {
            const onStartPostTrip = jest.fn();
            const onUpdateDutyStatus = jest.fn();
            const onReleaseUnit = jest.fn();

            const view = await render(
                <HosScreen
                    linkedAssetCode="CRN-101"
                    linkedAssetType="mobile_crane"
                    onReleaseUnit={onReleaseUnit}
                    onStartPostTrip={onStartPostTrip}
                    onUpdateDutyStatus={onUpdateDutyStatus}
                    shiftInfo={{
                        status: 'on_shift',
                        dutyStatus: 'operating',
                        startedAt: '06:00 AM',
                        hoursElapsed: 8,
                        limitCounterMinutes: 420,
                    }}
                />,
            );

            await fireEvent.press(view.getByTestId('duty-option-off_duty'));

            expect(view.getByTestId('hos-end-shift-notice')).toHaveTextContent(
                /You're linked to CRN-101/,
            );
            expect(view.getByText('Do post-trip inspection')).toBeTruthy();
            // Opening the inspection needs no certification tick.
            expect(
                view.getByTestId('confirm-hos-btn').props.accessibilityState,
            ).toMatchObject({ disabled: false });

            await fireEvent.press(view.getByTestId('confirm-hos-btn'));

            expect(onStartPostTrip).toHaveBeenCalled();
            expect(onUpdateDutyStatus).not.toHaveBeenCalled();
            expect(onReleaseUnit).not.toHaveBeenCalled();
            expect(view.queryByTestId('end-shift-safeguard-modal')).toBeNull();
        });

        it('releases the unit and ends the shift in one step once the post-trip is done', async () => {
            const onUpdateDutyStatus = jest.fn();
            const onReleaseUnit = jest.fn();
            const onEndShift = jest.fn();

            const view = await render(
                <HosScreen
                    linkedAssetCode="CRN-101"
                    linkedAssetType="mobile_crane"
                    onEndShift={onEndShift}
                    onReleaseUnit={onReleaseUnit}
                    onUpdateDutyStatus={onUpdateDutyStatus}
                    postTripDone
                    shiftInfo={{
                        status: 'on_shift',
                        dutyStatus: 'standby',
                        startedAt: '06:00 AM',
                        hoursElapsed: 8,
                        limitCounterMinutes: 420,
                    }}
                />,
            );

            await fireEvent.press(view.getByTestId('duty-option-off_duty'));

            expect(view.getByTestId('hos-end-shift-notice')).toHaveTextContent(
                /Post-trip inspection done/,
            );
            await fireEvent.press(view.getByTestId('hos-cert-check'));
            expect(view.getByText('Release CRN-101 & end shift')).toBeTruthy();

            await fireEvent.press(view.getByTestId('confirm-hos-btn'));

            expect(onReleaseUnit).toHaveBeenCalledWith('CRN-101');
            expect(onUpdateDutyStatus).toHaveBeenCalledWith(
                'off_duty',
                undefined,
                undefined,
            );
            expect(onEndShift).toHaveBeenCalled();
        });

        it('ends shift directly without safeguard modal in HosScreen when confirming off_duty from duty options and linkedAssetCode is null', async () => {
            const onUpdateDutyStatus = jest.fn();
            const onToggleShift = jest.fn();
            const onEndShift = jest.fn();

            const view = await render(
                <HosScreen
                    linkedAssetCode={null}
                    onEndShift={onEndShift}
                    onToggleShift={onToggleShift}
                    onUpdateDutyStatus={onUpdateDutyStatus}
                    shiftInfo={{
                        status: 'on_shift',
                        dutyStatus: 'operating',
                        startedAt: '08:00 AM',
                        hoursElapsed: 4.5,
                    }}
                />,
            );

            await fireEvent.press(view.getByTestId('duty-option-off_duty'));
            await fireEvent.press(view.getByTestId('hos-cert-check'));
            await fireEvent.press(view.getByTestId('confirm-hos-btn'));

            // No modal appears; completes directly
            expect(view.queryByTestId('end-shift-safeguard-modal')).toBeNull();
            expect(onUpdateDutyStatus).toHaveBeenCalledWith(
                'off_duty',
                undefined,
                undefined,
            );
            expect(onToggleShift).toHaveBeenCalledWith('off_shift');
            expect(onEndShift).toHaveBeenCalled();
        });

        it('renders linked UnitCard, Release unit, and allows post-trip DVIR when linked with 0 live jobs (P0-1)', async () => {
            const onReleaseUnit = jest.fn();
            const onOpenDvir = jest.fn();

            const view = await render(
                <AssignedJobsListScreen
                    dvirStatus="cleared"
                    isLoading={false}
                    isUnitLinked={true}
                    jobs={[]}
                    linkedAssetCode="CRN-101"
                    linkedAssetName="50T Crane"
                    onOpenDvir={onOpenDvir}
                    onRefresh={jest.fn()}
                    onReleaseUnit={onReleaseUnit}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                />,
            );

            expect(view.queryByTestId('no-unit-card')).toBeNull();
            expect(view.getByText('CRN-101')).toBeTruthy();
            expect(view.getByText('50T Crane')).toBeTruthy();
            expect(
                view.getByTestId('quick-action-release-unit-btn'),
            ).toBeTruthy();

            await fireEvent.press(
                view.getByTestId('quick-action-release-unit-btn'),
            );
            expect(onReleaseUnit).toHaveBeenCalledWith('CRN-101');

            const dvirView = await render(
                <DvirScreen
                    assetCode="CRN-101"
                    assetName="50T Crane"
                    initialMode="post_trip"
                    operationalAssetId={42}
                />,
            );
            expect(dvirView.queryByTestId('dvir-unassigned-banner')).toBeNull();
        });

        it('offers Release unit during pre_trip_due and avoids forcing post-trip when pre-trip never cleared (P1-14)', async () => {
            const onReleaseUnit = jest.fn();
            const onUpdateDutyStatus = jest.fn();
            const onStartPostTrip = jest.fn();
            const onEndShift = jest.fn();

            const homeView = await render(
                <AssignedJobsListScreen
                    dvirStatus="pending"
                    isLoading={false}
                    isUnitLinked={true}
                    jobs={[]}
                    linkedAssetCode="CRN-101"
                    linkedAssetName="50T Crane"
                    onRefresh={jest.fn()}
                    onReleaseUnit={onReleaseUnit}
                    onSosHoldComplete={jest.fn()}
                    outboxCommands={[]}
                />,
            );
            expect(homeView.getByTestId('dvir-pending-banner')).toBeTruthy();
            await fireEvent.press(
                homeView.getByTestId('quick-action-release-unit-btn'),
            );
            expect(onReleaseUnit).toHaveBeenCalledWith('CRN-101');

            // Without pre-trip cleared, HosScreen skips post-trip and releases directly.
            const hosNoPreTrip = await render(
                <HosScreen
                    linkedAssetCode="CRN-101"
                    onEndShift={onEndShift}
                    onReleaseUnit={onReleaseUnit}
                    onStartPostTrip={onStartPostTrip}
                    onUpdateDutyStatus={onUpdateDutyStatus}
                    preTripCleared={false}
                    shiftInfo={{
                        status: 'on_shift',
                        dutyStatus: 'operating',
                        startedAt: '06:00 AM',
                        hoursElapsed: 2,
                    }}
                />,
            );
            await fireEvent.press(
                hosNoPreTrip.getByTestId('duty-option-off_duty'),
            );
            expect(
                hosNoPreTrip.getByTestId('hos-end-shift-notice'),
            ).toHaveTextContent(/No pre-trip recorded for CRN-101/);
            await fireEvent.press(hosNoPreTrip.getByTestId('hos-cert-check'));
            await fireEvent.press(hosNoPreTrip.getByTestId('confirm-hos-btn'));
            expect(onStartPostTrip).not.toHaveBeenCalled();
            expect(onReleaseUnit).toHaveBeenCalledWith('CRN-101');
            expect(onEndShift).toHaveBeenCalled();

            // Even with pre-trip cleared, operator can release without post-trip (FR-DVR-004 escape hatch).
            const onReleaseDeferred = jest.fn();
            const onEndDeferred = jest.fn();
            const hosDeferred = await render(
                <HosScreen
                    linkedAssetCode="CRN-101"
                    onEndShift={onEndDeferred}
                    onReleaseUnit={onReleaseDeferred}
                    onUpdateDutyStatus={jest.fn().mockResolvedValue(true)}
                    preTripCleared={true}
                    shiftInfo={{
                        status: 'on_shift',
                        dutyStatus: 'operating',
                        startedAt: '06:00 AM',
                        hoursElapsed: 8,
                    }}
                />,
            );
            await fireEvent.press(
                hosDeferred.getByTestId('duty-option-off_duty'),
            );
            await fireEvent.press(
                hosDeferred.getByTestId('hos-release-without-post-trip-btn'),
            );
            expect(onReleaseDeferred).toHaveBeenCalledWith('CRN-101');
            expect(onEndDeferred).toHaveBeenCalled();
        });
    });
});
