import {
    act,
    cleanup,
    fireEvent,
    render,
    within,
} from '@testing-library/react-native/pure';
import React from 'react';
import { StyleSheet } from 'react-native';
import { EmergencySosSheet } from '../components/sos/emergency-sos-sheet';
import {
    ThemeProvider,
    darkHudThemeColors,
    lightThemeColors as theme,
} from '../theme';
import type { DispatchJob, SosDeliveryState } from '../types/index';

const job: DispatchJob = {
    id: 104,
    reference: 'DSP-2026-0104',
    client: 'Mabini Steel Fabricators',
    title: 'Steel truss installation',
    site: 'Mabini Steel Yard',
    priority: { value: 'routine', label: 'Routine' },
    status: { value: 'working', label: 'Working' },
    version: 1,
    asset_assignments: [
        {
            id: 8,
            operational_asset_id: 9,
            asset_code: 'CRN-2504',
            asset_name: 'Zoomlion 25T Truck Crane',
            asset_kind: 'mobile_crane',
        },
    ],
    capabilities: {
        can_respond: false,
        can_update_status: true,
        can_share_location: true,
    },
};

const sheet = (deliveryState: SosDeliveryState, isOnline = true) => (
    <EmergencySosSheet
        actions={[]}
        deliveryState={deliveryState}
        isOnline={isOnline}
        jobs={[job]}
        onActivate={jest.fn().mockResolvedValue(undefined)}
        onClassify={jest.fn().mockResolvedValue(undefined)}
        onClose={jest.fn()}
        visible
    />
);

const flat = (node: { props: { style?: unknown } }) => {
    const raw = node.props.style;

    return StyleSheet.flatten(
        (typeof raw === 'function' ? raw({ pressed: false }) : raw) as never,
    ) as Record<string, unknown>;
};

describe('Emergency SOS, UX v2', () => {
    afterEach(async () => {
        await cleanup();
        jest.useRealTimers();
    });

    it('frame 68: says what the alert carries and who is told, before sending', async () => {
        const view = await render(sheet('preparing'));

        expect(view.getByText('Emergency SOS')).toBeTruthy();
        expect(view.queryByText('EMERGENCY DISPATCH')).toBeNull();
        expect(view.getByText('Sent with your alert')).toBeTruthy();
        expect(view.getByText('Sends right away')).toBeTruthy();
        expect(view.getByTestId('sos-pill-connection')).toHaveTextContent(
            'Online',
        );
        expect(view.getByText('Job and unit')).toBeTruthy();
        expect(view.getByText('DSP-2026-0104 · CRN-2504')).toBeTruthy();
        expect(view.getByText('Who gets told')).toBeTruthy();
        expect(view.getByText('Straight away')).toBeTruthy();
        expect(
            view.getByText(
                'If no manager acknowledges in 3 min, your alert is marked for escalation.',
            ),
        ).toBeTruthy();
        expect(
            view.getByText(
                'Alibaton never calls police, fire or ambulance. Call 911 yourself if you need them.',
            ),
        ).toBeTruthy();
        expect(view.getByText('Optional · type, hazards, a note')).toBeTruthy();
        // Details stay closed until asked for.
        expect(view.queryByTestId('sos-details')).toBeNull();

        const hold = within(view.getByTestId('activate-emergency-sos'));
        expect(hold.getByText('Hold to send alert')).toBeTruthy();
        expect(
            hold.getByText('2 seconds · goes to operations managers'),
        ).toBeTruthy();
        expect(
            flat(view.getByTestId('activate-emergency-sos')).backgroundColor,
        ).toBe(theme.hazardRed);
        expect(
            view.getByText(
                "A quick tap won't send. You can cancel for 5 s after it goes.",
            ),
        ).toBeTruthy();
    });

    it('frame 45: counts down while held, and summarises details once added', async () => {
        jest.useFakeTimers();
        const view = await render(sheet('preparing'));

        await act(async () => {
            fireEvent.press(view.getByTestId('sos-add-details'));
        });
        await act(async () => {
            fireEvent.press(
                view.getByTestId('sos-category-critical_asset_malfunction'),
            );
        });
        const row = within(view.getByTestId('sos-add-details'));
        expect(row.getByText('Details added')).toBeTruthy();
        expect(row.getByText('Equipment failure')).toBeTruthy();

        await act(async () => {
            fireEvent(view.getByTestId('activate-emergency-sos'), 'pressIn');
        });
        await act(async () => {
            jest.advanceTimersByTime(1_100);
        });
        expect(view.getByText('Keep holding…')).toBeTruthy();
        expect(view.getByText('Sending in 1 s · let go to stop')).toBeTruthy();

        await act(async () => {
            fireEvent(view.getByTestId('activate-emergency-sos'), 'pressOut');
        });
        jest.clearAllTimers();
    });

    describe('closing the sheet during the hold', () => {
        const holdable = (
            visible: boolean,
            onActivate: jest.Mock,
            onClose = jest.fn(),
        ) => (
            <EmergencySosSheet
                actions={[]}
                deliveryState="preparing"
                isOnline
                jobs={[job]}
                onActivate={onActivate}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={onClose}
                visible={visible}
            />
        );

        // The sheet closes without the button ever reporting pressOut.
        it.each([
            ['a finger hold', 'pressIn', undefined],
            [
                'a screen-reader activation',
                'accessibilityAction',
                { nativeEvent: { actionName: 'activate' } },
            ],
        ])('never sends after %s is cut short', async (_name, event, data) => {
            jest.useFakeTimers();
            const onActivate = jest.fn().mockResolvedValue(undefined);
            const view = await render(holdable(true, onActivate));

            await act(async () => {
                fireEvent(
                    view.getByTestId('activate-emergency-sos'),
                    event,
                    data,
                );
            });
            await act(async () => {
                jest.advanceTimersByTime(1_000);
            });
            await view.rerender(holdable(false, onActivate));
            await act(async () => {
                jest.advanceTimersByTime(5_000);
            });

            expect(onActivate).not.toHaveBeenCalled();
        });

        it('starts from zero when reopened, and a full hold still sends once', async () => {
            jest.useFakeTimers();
            const onActivate = jest.fn().mockResolvedValue(undefined);
            const view = await render(holdable(true, onActivate));

            await act(async () => {
                fireEvent(
                    view.getByTestId('activate-emergency-sos'),
                    'pressIn',
                );
            });
            await act(async () => {
                jest.advanceTimersByTime(1_500);
            });
            await view.rerender(holdable(false, onActivate));
            await act(async () => {
                jest.advanceTimersByTime(300);
            });
            await view.rerender(holdable(true, onActivate));

            expect(view.getByText('Hold to send alert')).toBeTruthy();
            expect(
                view.getByTestId('activate-emergency-sos').props
                    .accessibilityValue.now,
            ).toBe(0);

            await act(async () => {
                fireEvent(
                    view.getByTestId('activate-emergency-sos'),
                    'pressIn',
                );
            });
            await act(async () => {
                jest.advanceTimersByTime(1_000);
            });
            expect(onActivate).not.toHaveBeenCalled();
            await act(async () => {
                jest.advanceTimersByTime(1_200);
            });
            expect(onActivate).toHaveBeenCalledTimes(1);
        });
    });

    it('sends the GPS fix that arrives while the button is held', async () => {
        jest.useFakeTimers();
        const onActivate = jest.fn().mockResolvedValue(undefined);
        let locate: (value: unknown) => void = () => {};
        const onGetLocation = jest.fn(
            () =>
                new Promise((resolve) => {
                    locate = resolve;
                }),
        );
        const view = await render(
            <EmergencySosSheet
                actions={[]}
                deliveryState="preparing"
                isOnline
                jobs={[job]}
                onActivate={onActivate}
                onClassify={jest.fn().mockResolvedValue(undefined)}
                onClose={jest.fn()}
                onGetLocation={onGetLocation as never}
                visible
            />,
        );

        await act(async () => {
            fireEvent(view.getByTestId('activate-emergency-sos'), 'pressIn');
        });
        await act(async () => {
            jest.advanceTimersByTime(1_000);
        });
        await act(async () => {
            locate({
                latitude: 14.6,
                longitude: 121.0,
                accuracyMetres: 8,
                observedAt: '2026-12-26T00:00:00Z',
            });
        });
        await act(async () => {
            jest.advanceTimersByTime(1_200);
        });

        expect(onActivate).toHaveBeenCalledTimes(1);
        expect(onActivate.mock.calls[0][0].location).toMatchObject({
            latitude: 14.6,
            longitude: 121.0,
        });
    });

    it('starts the next alert without the last one\u2019s details', async () => {
        const view = await render(sheet('preparing'));
        await act(async () => {
            fireEvent.press(view.getByTestId('sos-add-details'));
        });
        await act(async () => {
            fireEvent.press(
                view.getByTestId('sos-category-critical_asset_malfunction'),
            );
        });
        expect(view.getByText('Details added')).toBeTruthy();

        await view.rerender(sheet('delivered'));
        await view.rerender(sheet('preparing'));

        expect(view.queryByText('Details added')).toBeNull();
    });

    it('keeps the typed details when an alert could not be saved', async () => {
        const view = await render(sheet('preparing'));
        await act(async () => {
            fireEvent.press(view.getByTestId('sos-add-details'));
        });
        await act(async () => {
            fireEvent.press(
                view.getByTestId('sos-category-critical_asset_malfunction'),
            );
        });

        await view.rerender(sheet('sending'));
        await view.rerender(sheet('preparing'));

        expect(view.getByText('Details added')).toBeTruthy();
    });

    it('says so when cancelling a false alarm fails', async () => {
        jest.useFakeTimers();
        const props = {
            actions: [],
            isOnline: true,
            jobs: [job],
            onActivate: jest.fn().mockResolvedValue(undefined),
            onCancelAlert: jest.fn().mockRejectedValue(new Error('disk full')),
            onClassify: jest.fn().mockResolvedValue(undefined),
            onClose: jest.fn(),
            visible: true,
        };
        const view = await render(
            <EmergencySosSheet {...props} deliveryState="preparing" />,
        );
        await act(async () => {
            fireEvent(view.getByTestId('activate-emergency-sos'), 'pressIn');
        });
        await act(async () => {
            jest.advanceTimersByTime(2_200);
        });
        await view.rerender(
            <EmergencySosSheet {...props} deliveryState="sending" />,
        );
        await act(async () => {
            fireEvent.press(view.getByTestId('sos-cancel-alert-btn'));
        });

        expect(view.getByText(/could not be cancelled/)).toBeTruthy();
    });

    it('frame 13: a red band, what happens next, your alert and Call 911 pinned below', async () => {
        const view = await render(sheet('delivered'));

        expect(
            flat(view.getByTestId('sos-delivery-status')).backgroundColor,
        ).toBe(theme.hazardRed);
        expect(view.getByText('Emergency alert active')).toBeTruthy();
        expect(view.getByText('What happens next')).toBeTruthy();
        expect(view.getByText('Have your alert · no reply yet')).toBeTruthy();
        expect(view.getByText('Your alert')).toBeTruthy();
        expect(view.getByText('Sent as an update')).toBeTruthy();
        expect(
            view.getByText(
                'Opens your phone app. Alibaton never calls for you.',
            ),
        ).toBeTruthy();
    });

    it('frame 47: once a manager responds, the call button steps back to neutral', async () => {
        const view = await render(sheet('acknowledged'));

        expect(
            flat(view.getByTestId('sos-delivery-status')).backgroundColor,
        ).toBe(theme.successEmeraldText);
        expect(view.getByText('Sent to them as an update')).toBeTruthy();
        expect(flat(view.getByLabelText('Call 911')).backgroundColor).toBe(
            theme.surface,
        );
    });

    it('frame 49: a retrying alert says it is saved here and when escalation starts', async () => {
        const view = await render(sheet('retrying', false));

        expect(view.getByText('Saved on this phone')).toBeTruthy();
        expect(
            view.getByText('Sends by itself when signal returns'),
        ).toBeTruthy();
        expect(view.getByText('See it once it arrives')).toBeTruthy();
        expect(
            view.getByText(
                'After it reaches the server: if no manager acknowledges in 3 min, it is marked for escalation.',
            ),
        ).toBeTruthy();
        expect(view.getByText('Sent with the alert')).toBeTruthy();
    });

    it('frames 75-77: offline, unconfirmed and resolved read in sentence case', async () => {
        const offline = await render(sheet('not_delivered_offline', false));
        expect(offline.getByText('Alert saved on this phone')).toBeTruthy();
        await cleanup();

        const expired = await render(sheet('expired'));
        expect(expired.getByText('Alert could not be confirmed')).toBeTruthy();
        expect(expired.queryByText('What happens next')).toBeNull();
    });

    it('frame 77: a resolved alert ends with a gold Done', async () => {
        const resolved = await render(sheet('resolved'));

        expect(resolved.getByText('Incident resolved')).toBeTruthy();
        expect(flat(resolved.getByTestId('sos-done-btn')).backgroundColor).toBe(
            theme.brandAmber,
        );
    });

    describe('the hold control is always there', () => {
        const states: [SosDeliveryState, string][] = [
            ['preparing', 'Hold to send alert'],
            ['expired', 'Hold to send alert'],
            ['unresolved', 'Hold to send alert'],
            ['failed', 'Hold to send alert'],
            ['resolved', 'Hold to send alert'],
            ['cancelled', 'Hold to send alert'],
            ['sending', 'Hold to alert again'],
            ['retrying', 'Hold to alert again'],
            ['not_delivered_offline', 'Hold to alert again'],
            ['delivered', 'Hold to alert again'],
            ['acknowledged', 'Hold to alert again'],
            ['escalated', 'Hold to alert again'],
        ];

        it.each(states)('while the alert is %s', async (state, label) => {
            const view = await render(sheet(state));

            expect(
                within(view.getByTestId('activate-emergency-sos')).getByText(
                    label,
                ),
            ).toBeTruthy();
        });

        it.each(['expired', 'unresolved'] as const)(
            'keeps the call button beside it when an alert is %s',
            async (state) => {
                const view = await render(sheet(state));

                expect(view.getByLabelText('Call 911')).toBeTruthy();
                expect(view.getByText('Sent with your alert')).toBeTruthy();
            },
        );

        it.each(['preparing', 'expired', 'unresolved', 'delivered'] as const)(
            'but not when operations turned SOS off (%s)',
            async (state) => {
                const view = await render(
                    React.cloneElement(sheet(state), { sosEnabled: false }),
                );

                expect(view.queryByTestId('activate-emergency-sos')).toBeNull();
                expect(view.getByLabelText('Call 911')).toBeTruthy();
            },
        );

        it('comes back after the cancel window even while the send hangs', async () => {
            jest.useFakeTimers();
            const onActivate = jest.fn(() => new Promise<void>(() => {}));
            const props = {
                ...sheet('preparing').props,
                onActivate,
                onCancelAlert: jest.fn(),
            };
            const view = await render(<EmergencySosSheet {...props} />);
            const press = async () => {
                await act(async () => {
                    fireEvent(
                        view.getByTestId('activate-emergency-sos'),
                        'pressIn',
                    );
                });
                await act(async () => {
                    jest.advanceTimersByTime(2_100);
                });
            };

            await press();
            await view.rerender(
                <EmergencySosSheet {...props} deliveryState="sending" />,
            );
            expect(view.getByTestId('sos-cancel-alert-btn')).toBeTruthy();
            expect(view.queryByTestId('activate-emergency-sos')).toBeNull();

            await act(async () => {
                jest.advanceTimersByTime(5_300);
            });
            await press();

            expect(onActivate).toHaveBeenCalledTimes(2);
            expect(view.getByText('Cancel this press')).toBeTruthy();
            expect(
                view.getByText(/Your first alert stays active/),
            ).toBeTruthy();
        });
    });

    it.each(['expired', 'unresolved', 'failed'] as const)(
        'does not carry the details of an alert that ended as %s into the next one',
        async (state) => {
            const view = await render(sheet('preparing'));
            await act(async () => {
                fireEvent.press(view.getByTestId('sos-add-details'));
            });
            await act(async () => {
                fireEvent.press(
                    view.getByTestId('sos-category-critical_asset_malfunction'),
                );
            });

            await view.rerender(sheet('retrying'));
            await view.rerender(sheet(state));
            await view.rerender(sheet('preparing'));

            expect(view.queryByText('Details added')).toBeNull();
        },
    );

    it('keeps details typed under an expired alert when the new one could not be saved', async () => {
        const view = await render(sheet('expired'));
        await act(async () => {
            fireEvent.press(view.getByTestId('sos-add-details'));
        });
        await act(async () => {
            fireEvent.press(
                view.getByTestId('sos-category-critical_asset_malfunction'),
            );
        });

        await view.rerender(sheet('sending'));
        await view.rerender(sheet('expired'));

        expect(view.getByText('Details added')).toBeTruthy();
    });

    it('uses high-contrast hazardRedLight background with textOnDark on SosHoldButton in dark HUD', async () => {
        const view = await render(
            <ThemeProvider initialMode="dark_hud">
                {sheet('preparing')}
            </ThemeProvider>,
        );

        const button = view.getByTestId('activate-emergency-sos');
        expect(flat(button).backgroundColor).toBe(
            darkHudThemeColors.hazardRedLight,
        );
        expect(flat(button).borderColor).toBe(darkHudThemeColors.hazardRed);

        const hold = within(button);
        expect(flat(hold.getByText('Hold to send alert')).color).toBe(
            darkHudThemeColors.textOnDark,
        );
        expect(
            flat(hold.getByText('2 seconds · goes to operations managers'))
                .color,
        ).toBe(darkHudThemeColors.textOnDark);
    });
});
