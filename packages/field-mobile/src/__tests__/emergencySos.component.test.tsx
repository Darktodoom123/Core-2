import {
    act,
    cleanup,
    fireEvent,
    render,
} from '@testing-library/react-native/pure';
import React from 'react';
import { StyleSheet } from 'react-native';
import { FieldBottomNav } from '../components/layout/field-bottom-nav';
import { EmergencySosButton } from '../components/sos/emergency-sos-button';
import { EmergencySosSheet } from '../components/sos/emergency-sos-sheet';
import { SosCancelWindow } from '../components/sos/sos-cancel-window';
import { ThemeProvider } from '../theme';
import type { DispatchJob } from '../types/index';

const job: DispatchJob = {
    id: 7,
    reference: 'DISP-007',
    client: 'North Harbor',
    title: 'Move crane',
    site: 'Pier 7',
    priority: { value: 'routine', label: 'Routine' },
    status: { value: 'dispatched', label: 'Dispatched' },
    version: 1,
    asset_assignments: [
        {
            id: 8,
            operational_asset_id: 9,
            asset_code: 'CRANE-9',
            asset_name: 'Mobile crane',
            asset_kind: 'mobile_crane',
        },
    ],
    capabilities: {
        can_respond: false,
        can_update_status: true,
        can_share_location: true,
    },
};

describe('Emergency SOS sheet', () => {
    afterEach(() => {
        cleanup();
        jest.useRealTimers();
    });

    it('does not activate on a normal tap', async () => {
        const onActivate = jest.fn().mockResolvedValue(undefined);

        const view = await render(
            <EmergencySosSheet
                actions={[]}
                deliveryState="preparing"
                isOnline={true}
                jobs={[job]}
                onActivate={onActivate}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={jest.fn()}
                visible
            />,
        );

        await act(async () => {
            fireEvent.press(view.getByTestId('activate-emergency-sos'));
        });

        expect(onActivate).not.toHaveBeenCalled();
    });

    it('activates only after the full two-second hold and sends no required location', async () => {
        jest.useFakeTimers();
        const onActivate = jest.fn().mockResolvedValue(undefined);

        const view = await render(
            <EmergencySosSheet
                actions={[]}
                deliveryState="preparing"
                isOnline={true}
                jobs={[job]}
                onActivate={onActivate}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={jest.fn()}
                visible
            />,
        );

        const button = view.getByTestId('activate-emergency-sos');
        await act(async () => {
            fireEvent(button, 'pressIn');
        });
        await act(async () => {
            jest.advanceTimersByTime(1_999);
        });
        expect(onActivate).not.toHaveBeenCalled();

        await act(async () => {
            jest.advanceTimersByTime(1);
        });

        // The completed hold sends at once: there is no second confirmation.
        expect(onActivate).toHaveBeenCalledTimes(1);
        expect(onActivate.mock.calls[0][0]).toMatchObject({
            category: 'unclassified',
            dispatch_job_id: 7,
            operational_asset_id: 9,
            location: null,
        });

        jest.clearAllTimers();
        jest.useRealTimers();
    });

    it('renders the floating SOS button with light theme cradle bezel', async () => {
        const view = await render(
            <ThemeProvider initialMode="light">
                <EmergencySosButton onHoldComplete={jest.fn()} />
            </ThemeProvider>,
        );
        const btn = view.getByTestId('open-emergency-sos');
        const styles = Array.isArray(btn.props.style)
            ? Object.assign({}, ...btn.props.style.filter(Boolean))
            : btn.props.style;
        expect(styles.borderColor).toBe('#FFFFFF');
        expect(styles.borderWidth).toBe(3.5);
        expect(styles.borderRadius).toBe(28);
    });

    it('renders the floating SOS button with dark HUD cradle bezel', async () => {
        const view = await render(
            <ThemeProvider initialMode="dark_hud">
                <EmergencySosButton onHoldComplete={jest.fn()} />
            </ThemeProvider>,
        );
        const btn = view.getByTestId('open-emergency-sos');
        const styles = Array.isArray(btn.props.style)
            ? Object.assign({}, ...btn.props.style.filter(Boolean))
            : btn.props.style;
        expect(styles.borderColor).toBe('#2A3950');
        expect(styles.shadowColor).toBe('#000000');
    });

    it('renders FieldBottomNav with clean SOS dock without artificial cutout background disc', async () => {
        const navView = await render(
            <FieldBottomNav
                activeItem="today"
                onSelect={jest.fn()}
                onSosHoldComplete={jest.fn()}
            />,
        );

        expect(navView.getByTestId('bottom-nav-bar')).toBeVisible();
        expect(navView.getByTestId('open-emergency-sos')).toBeVisible();
        expect(navView.queryByTestId('cradle-cutout')).toBeNull();

        const dock = navView.getByTestId('field-bottom-nav-dock');
        const dockStyle = Array.isArray(dock.props.style)
            ? Object.assign({}, ...dock.props.style.filter(Boolean))
            : dock.props.style;
        expect(dockStyle.position).not.toBe('absolute');
    });

    it('opens emergency SOS immediately on a simple tap without any hold state or delay', async () => {
        const onOpen = jest.fn();
        const view = await render(
            <EmergencySosButton onHoldComplete={onOpen} />,
        );
        const btn = view.getByTestId('open-emergency-sos');

        // Simple instantaneous tap
        await act(async () => {
            fireEvent.press(btn);
        });

        expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it('allows selecting emergency category, toggling situational chips, and entering situation notes in preparing state', async () => {
        const onActivate = jest.fn().mockResolvedValue(undefined);

        const view = await render(
            <EmergencySosSheet
                actions={[]}
                deliveryState="preparing"
                isOnline={true}
                jobs={[job]}
                onActivate={onActivate}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={jest.fn()}
                visible
            />,
        );

        await act(async () => {
            fireEvent.press(view.getByTestId('sos-add-details'));
        });
        // Select Equipment / Asset Failure category
        await act(async () => {
            fireEvent.press(
                view.getByTestId('sos-category-critical_asset_malfunction'),
            );
        });
        expect(
            view.getByTestId('sos-category-critical_asset_malfunction').props
                .accessibilityState.selected,
        ).toBe(true);

        // Toggle situational hazard chips
        await act(async () => {
            fireEvent.press(view.getByTestId('sos-chip-tipping_risk'));
        });
        expect(
            view.getByTestId('sos-chip-tipping_risk').props.accessibilityState
                .checked,
        ).toBe(true);

        // Enter freeform notes
        await act(async () => {
            fireEvent.changeText(
                view.getByTestId('sos-notes-input'),
                'Boom stuck at 45 degrees, hydraulic pressure drop.',
            );
        });

        expect(view.getByText('50/200')).toBeVisible();
    });

    it('displays humanized safety desk card and classifies emergency in real-time during active incident', async () => {
        const onClassify = jest.fn().mockResolvedValue(undefined);

        const activeIncident = {
            id: 'sos-uuid-1234',
            category: 'unclassified' as const,
            status: 'acknowledged' as const,
            delivery_state: 'acknowledged' as const,
            device_activated_at: new Date().toISOString(),
            responder: {
                name: 'Elena Ramos (Safety Desk 1)',
                acknowledged_at: new Date().toISOString(),
            },
            worker_note: null,
        };

        const view = await render(
            <EmergencySosSheet
                actions={[
                    {
                        kind: 'call',
                        label: 'Call Safety Desk',
                        uri: 'tel:+15551234567',
                    },
                ]}
                activeIncident={activeIncident}
                deliveryState="acknowledged"
                isOnline={true}
                jobs={[job]}
                onActivate={jest.fn().mockResolvedValue(undefined)}
                onClassify={onClassify}
                onClose={jest.fn()}
                visible
            />,
        );

        // Desk card with responder information is rendered
        expect(view.getByText('Operations desk')).toBeVisible();
        expect(
            view.getByText('Assigned responder: Elena Ramos (Safety Desk 1)'),
        ).toBeVisible();
        expect(view.getByText('Call Safety Desk')).toBeVisible();
        await act(async () => {
            fireEvent.press(view.getByTestId('sos-add-details'));
        });

        // Switch emergency category to Site Incident / Worker Injured
        const injuryCategoryBtn = view.getByTestId(
            'sos-category-site_accident',
        );
        await act(async () => {
            fireEvent.press(injuryCategoryBtn);
        });

        expect(onClassify).toHaveBeenCalledWith('site_accident', undefined);

        // Toggle situational hazard chip
        const workerInjuredChip = view.getByTestId('sos-chip-worker_injured');
        await act(async () => {
            fireEvent.press(workerInjuredChip);
        });

        expect(onClassify).toHaveBeenCalledWith(
            'site_accident',
            '[Worker Injured]',
        );

        // Add detailed notes and submit via the Send update button
        const notesInput = view.getByTestId('sos-notes-input');
        await act(async () => {
            fireEvent.changeText(
                notesInput,
                '[Worker Injured] Rigger sustained foot injury near outrigger pad.',
            );
        });

        const sendNotesBtn = view.getByTestId('sos-send-notes-btn');
        await act(async () => {
            fireEvent.press(sendNotesBtn);
        });

        expect(onClassify).toHaveBeenCalledWith(
            'site_accident',
            '[Worker Injured] Rigger sustained foot injury near outrigger pad.',
        );
    });

    it('renders category selector with dark HUD styling in dark mode', async () => {
        const view = await render(
            <ThemeProvider initialMode="dark_hud">
                <EmergencySosSheet
                    actions={[]}
                    deliveryState="preparing"
                    isOnline={true}
                    jobs={[job]}
                    onActivate={jest.fn().mockResolvedValue(undefined)}
                    onClassify={jest.fn().mockResolvedValue(undefined)}
                    onClose={jest.fn()}
                    visible
                />
            </ThemeProvider>,
        );

        const sheetRoot = view.getByTestId('emergency-sos-sheet');
        const sheetStyles = Array.isArray(sheetRoot.props.style)
            ? Object.assign({}, ...sheetRoot.props.style.filter(Boolean))
            : sheetRoot.props.style;
        expect(sheetStyles.backgroundColor).toBe('#090D16');

        await act(async () => {
            fireEvent.press(view.getByTestId('sos-add-details'));
        });
        expect(
            StyleSheet.flatten(
                view.getByTestId('sos-category-radio-vehicular_accident').props
                    .style,
            ).borderColor,
        ).toBe('#94A3B8');
    });

    it('transmits selected emergency category and notes to Operations Manager upon completing 2-second hold', async () => {
        jest.useFakeTimers();
        const onActivate = jest.fn().mockResolvedValue(undefined);

        const view = await render(
            <EmergencySosSheet
                actions={[]}
                deliveryState="preparing"
                isOnline={true}
                jobs={[job]}
                onActivate={onActivate}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={jest.fn()}
                visible
            />,
        );

        expect(view.getByText('Hold to send alert')).toBeVisible();
        await act(async () => {
            fireEvent.press(view.getByTestId('sos-add-details'));
        });
        expect(view.getByText('Sent with your alert.')).toBeVisible();

        // Operator selects Equipment / Asset Failure
        await act(async () => {
            fireEvent.press(
                view.getByTestId('sos-category-critical_asset_malfunction'),
            );
        });

        // Operator selects situational chip
        await act(async () => {
            fireEvent.press(view.getByTestId('sos-chip-tipping_risk'));
        });

        // Operator enters notes
        await act(async () => {
            fireEvent.changeText(
                view.getByTestId('sos-notes-input'),
                '[Tipping / Instability] Outrigger sinking into soft asphalt.',
            );
        });

        // Operator holds the activate button for full 2 seconds
        const button = view.getByTestId('activate-emergency-sos');
        await act(async () => {
            fireEvent(button, 'pressIn');
        });
        await act(async () => {
            jest.advanceTimersByTime(2_000);
        });

        expect(onActivate).toHaveBeenCalledTimes(1);
        expect(onActivate.mock.calls[0][0]).toMatchObject({
            category: 'critical_asset_malfunction',
            dispatch_job_id: 7,
            operational_asset_id: 9,
            note: '[Tipping / Instability] Outrigger sinking into soft asphalt.',
            location: null,
        });

        jest.clearAllTimers();
        jest.useRealTimers();
    });

    it('keeps emergency categories, hazard chips, and notes visible and accessible during retrying state (prevents empty screen bug)', async () => {
        const view = await render(
            <EmergencySosSheet
                actions={[
                    {
                        kind: 'call',
                        label: 'Call Operations Desk',
                        uri: 'tel:+15559876543',
                    },
                ]}
                activeIncident={null}
                deliveryState="retrying"
                isOnline={false}
                jobs={[job]}
                onActivate={jest.fn().mockResolvedValue(undefined)}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={jest.fn()}
                visible
            />,
        );

        // Beacon banner shows queued/retrying state with Operations Manager context
        expect(view.getByText('Not sent yet · retrying')).toBeVisible();
        expect(view.getByText('Retrying to send your alert')).toBeVisible();

        // Delivery status summary is rendered
        expect(view.getByTestId('sos-delivery-status')).toBeVisible();

        await act(async () => {
            fireEvent.press(view.getByTestId('sos-add-details'));
        });
        // CRITICAL BUG FIX: Category selector, chips, and notes are NOT hidden!
        expect(
            view.getByTestId('sos-category-vehicular_accident'),
        ).toBeVisible();
        expect(
            view.getByTestId('sos-category-critical_asset_malfunction'),
        ).toBeVisible();
        expect(view.getByTestId('sos-category-site_accident')).toBeVisible();
        expect(
            view.getByTestId('sos-category-other_immediate_danger'),
        ).toBeVisible();
        expect(view.getByTestId('sos-chip-tipping_risk')).toBeVisible();
        expect(view.getByTestId('sos-notes-input')).toBeVisible();
    });

    it('offers Cancel alert for five seconds after sending, then hides it', async () => {
        jest.useFakeTimers();
        const onActivate = jest.fn().mockResolvedValue(undefined);
        const onCancelAlert = jest.fn().mockResolvedValue(undefined);

        const view = await render(
            <EmergencySosSheet
                actions={[]}
                deliveryState="preparing"
                isOnline={true}
                jobs={[job]}
                onActivate={onActivate}
                onCancelAlert={onCancelAlert}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={jest.fn()}
                visible
            />,
        );

        await act(async () => {
            fireEvent(view.getByTestId('activate-emergency-sos'), 'pressIn');
        });
        await act(async () => {
            jest.advanceTimersByTime(2_000);
        });

        expect(onActivate).toHaveBeenCalledTimes(1);
        expect(view.getByTestId('sos-cancel-alert-btn')).toBeVisible();
        expect(view.getByText('5 s')).toBeVisible();
        expect(view.getByText('left to cancel')).toBeVisible();

        await act(async () => {
            jest.advanceTimersByTime(5_250);
        });

        expect(view.queryByTestId('sos-cancel-alert-btn')).toBeNull();
        expect(onCancelAlert).not.toHaveBeenCalled();

        jest.clearAllTimers();
        jest.useRealTimers();
    });

    it.each([
        [true, /The alert sends when signal returns/, /already on its way/],
        [false, /already on its way/, /sends when signal returns/],
    ])(
        'says truthfully where the alert is (saved offline: %s)',
        async (isSavedOffline, shown, hidden) => {
            jest.useFakeTimers();
            const view = await render(
                <SosCancelWindow
                    isSavedOffline={isSavedOffline}
                    onCancel={jest.fn()}
                    onExpire={jest.fn()}
                    until={Date.now() + 5_000}
                />,
            );

            expect(view.getByText(shown)).toBeVisible();
            expect(view.queryByText(hidden)).toBeNull();

            jest.clearAllTimers();
            jest.useRealTimers();
        },
    );

    it('calls off a false alarm when Cancel alert is pressed in the window', async () => {
        jest.useFakeTimers();
        const onCancelAlert = jest.fn().mockResolvedValue(undefined);

        const view = await render(
            <EmergencySosSheet
                actions={[]}
                deliveryState="preparing"
                isOnline={true}
                jobs={[job]}
                onActivate={jest.fn().mockResolvedValue(undefined)}
                onCancelAlert={onCancelAlert}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={jest.fn()}
                visible
            />,
        );

        await act(async () => {
            fireEvent(view.getByTestId('activate-emergency-sos'), 'pressIn');
        });
        await act(async () => {
            jest.advanceTimersByTime(2_000);
        });
        await act(async () => {
            fireEvent.press(view.getByTestId('sos-cancel-alert-btn'));
        });

        expect(onCancelAlert).toHaveBeenCalledTimes(1);
        expect(view.queryByTestId('sos-cancel-alert-btn')).toBeNull();

        jest.clearAllTimers();
        jest.useRealTimers();
    });

    it('shows offline readiness, pins the send control, and hides the no-op note button before activation', async () => {
        const view = await render(
            <EmergencySosSheet
                actions={[]}
                deliveryState="preparing"
                isOnline={false}
                jobs={[job]}
                onActivate={jest.fn().mockResolvedValue(undefined)}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={jest.fn()}
                visible
            />,
        );

        expect(view.getByText('Offline')).toBeVisible();
        expect(view.getByText('No GPS fix')).toBeVisible();
        expect(view.getByText('DISP-007 · CRANE-9')).toBeVisible();
        expect(
            view.getByText(
                'No signal. The alert will be saved and sent automatically when you reconnect.',
            ),
        ).toBeVisible();
        await act(async () => {
            fireEvent.press(view.getByTestId('sos-add-details'));
        });
        expect(view.queryByTestId('sos-send-notes-btn')).toBeNull();
        expect(view.getByText('Sent with your alert.')).toBeVisible();
    });

    it('offers a manual 911 call when no company contact is configured, and promises no more than Core-2 does', async () => {
        const view = await render(
            <EmergencySosSheet
                actions={[]}
                deliveryState="escalated"
                isOnline={true}
                jobs={[job]}
                onActivate={jest.fn().mockResolvedValue(undefined)}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={jest.fn()}
                visible
            />,
        );

        expect(
            view.getByText('No one has acknowledged your alert'),
        ).toBeVisible();
        expect(view.getByText('Call 911')).toBeVisible();
        expect(view.getByText('Have your alert · no reply yet')).toBeVisible();
        expect(
            view.queryByText(
                /Senior Safety Staff|monitoring 24\/7|Response Team/,
            ),
        ).toBeNull();
    });

    it('keeps configured company contacts instead of the 911 fallback', async () => {
        const view = await render(
            <EmergencySosSheet
                actions={[
                    {
                        kind: 'call',
                        label: 'Call Safety Desk',
                        uri: 'tel:+639171234567',
                    },
                ]}
                deliveryState="retrying"
                isOnline={true}
                jobs={[job]}
                onActivate={jest.fn().mockResolvedValue(undefined)}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={jest.fn()}
                visible
            />,
        );

        expect(view.getByText('Call Safety Desk')).toBeVisible();
        expect(view.queryByText('Call 911')).toBeNull();
    });

    it('labels the ambulance tag as a need, and colours a pending alert orange, not gold', async () => {
        const view = await render(
            <EmergencySosSheet
                actions={[]}
                deliveryState="sending"
                isOnline={true}
                jobs={[job]}
                onActivate={jest.fn().mockResolvedValue(undefined)}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={jest.fn()}
                visible
            />,
        );

        await act(async () => {
            fireEvent.press(view.getByTestId('sos-add-details'));
        });
        expect(view.getByText('Needs ambulance')).toBeVisible();
        expect(view.queryByText('Ambulance')).toBeNull();
        const banner = view.getByTestId('sos-delivery-status');
        const flat = Object.assign(
            {},
            ...[banner.props.style].flat(Infinity).filter(Boolean),
        );
        expect(flat.backgroundColor).toBe('#9A3412');
    });

    it('renders explicit copy for an expired alert and a Done action once resolved', async () => {
        const onClose = jest.fn();
        const view = await render(
            <EmergencySosSheet
                actions={[]}
                deliveryState="expired"
                isOnline={true}
                jobs={[job]}
                onActivate={jest.fn().mockResolvedValue(undefined)}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={onClose}
                visible
            />,
        );

        expect(view.getByText('Emergency not delivered')).toBeVisible();

        await view.rerender(
            <EmergencySosSheet
                actions={[]}
                deliveryState="resolved"
                isOnline={true}
                jobs={[job]}
                onActivate={jest.fn().mockResolvedValue(undefined)}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={onClose}
                visible
            />,
        );

        expect(view.getByText('Incident resolved')).toBeVisible();
        await act(async () => {
            fireEvent.press(view.getByTestId('sos-done-btn'));
        });
        expect(onClose).toHaveBeenCalledTimes(1);
    });
    it('tells the operator that details added after sending go out as an update', async () => {
        const view = await render(
            <EmergencySosSheet
                actions={[]}
                deliveryState="delivered"
                isOnline={true}
                jobs={[job]}
                onActivate={jest.fn()}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={jest.fn()}
                visible
            />,
        );

        expect(view.getByText('Sent as an update')).toBeVisible();
        await act(async () => {
            fireEvent.press(view.getByTestId('sos-add-details'));
        });
        expect(
            view.getByText('Sent to the operations desk as an update.'),
        ).toBeVisible();
        expect(view.queryByText(/before sending/i)).toBeNull();
        expect(view.queryByText(/Server context/)).toBeNull();
    });
    it('marks the chosen category with an ink check, not white on gold', async () => {
        const view = await render(
            <EmergencySosSheet
                actions={[]}
                deliveryState="preparing"
                isOnline={true}
                jobs={[job]}
                onActivate={jest.fn()}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={jest.fn()}
                visible
            />,
        );

        await act(async () => {
            fireEvent.press(view.getByTestId('sos-add-details'));
        });
        await act(async () => {
            fireEvent.press(
                view.getByTestId('sos-category-critical_asset_malfunction'),
            );
        });

        // A radio list: the chosen row is highlighted with an ink ring.
        const radio = StyleSheet.flatten(
            view.getByTestId('sos-category-radio-critical_asset_malfunction')
                .props.style,
        );
        expect(radio.borderColor).toBe('#0F172A');
        expect(radio.backgroundColor).not.toBe('#FFBF00');
        expect(
            StyleSheet.flatten(
                view.getByTestId('sos-category-critical_asset_malfunction')
                    .props.style,
            ).backgroundColor,
        ).toBe('#F8FAFC');
    });

    it('keeps the Dark HUD alert eyebrow readable on the dark banner', async () => {
        const view = await render(
            <ThemeProvider initialMode="dark_hud">
                <EmergencySosSheet
                    actions={[]}
                    deliveryState="delivered"
                    isOnline={true}
                    jobs={[job]}
                    onActivate={jest.fn()}
                    onClassify={jest.fn().mockResolvedValue(undefined)}
                    onClose={jest.fn()}
                    visible
                />
            </ThemeProvider>,
        );

        // White on the deep red band reads well past 4.5:1.
        expect(
            StyleSheet.flatten(
                view.getByText('Emergency alert active').props.style,
            ).color,
        ).toBe('#FFFFFF');
        expect(
            StyleSheet.flatten(
                view.getByTestId('sos-delivery-status').props.style,
            ).backgroundColor,
        ).toBe('#7F1D1D');
    });

    it('shows inline error inside the modal, reverts chip toggle, and keeps typed note when classification fails', async () => {
        const onClassify = jest
            .fn()
            .mockRejectedValue(new Error('Network unavailable'));
        const activeIncident = {
            id: 'sos-active-err',
            category: 'unclassified' as const,
            status: 'active' as const,
            delivery_state: 'delivered' as const,
            device_activated_at: new Date().toISOString(),
            worker_note: null,
        };

        const view = await render(
            <EmergencySosSheet
                actions={[]}
                activeIncident={activeIncident}
                deliveryState="delivered"
                isOnline={true}
                jobs={[job]}
                onActivate={jest.fn().mockResolvedValue(undefined)}
                onClassify={onClassify}
                onClose={jest.fn()}
                visible
            />,
        );

        await act(async () => {
            fireEvent.press(view.getByTestId('sos-add-details'));
        });

        await act(async () => {
            fireEvent.changeText(
                view.getByTestId('sos-notes-input'),
                'Operator safe near pier',
            );
        });

        await act(async () => {
            fireEvent.press(view.getByTestId('sos-chip-worker_injured'));
        });

        expect(await view.findByTestId('sos-details-error')).toBeTruthy();
        expect(view.getByText('Network unavailable')).toBeTruthy();
        expect(
            view.getByTestId('sos-chip-worker_injured').props.accessibilityState
                .checked,
        ).toBe(false);
        expect(view.getByTestId('sos-notes-input').props.value).toBe(
            'Operator safe near pier',
        );

        await act(async () => {
            fireEvent.press(view.getByTestId('sos-send-notes-btn'));
        });

        expect(await view.findByTestId('sos-details-error')).toBeTruthy();
        expect(view.getByTestId('sos-notes-input').props.value).toBe(
            'Operator safe near pier',
        );
    });
});
