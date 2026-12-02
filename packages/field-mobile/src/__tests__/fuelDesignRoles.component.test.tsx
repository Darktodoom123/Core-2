import { render } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';
import {
    FuelBanner,
    FuelButton,
    FuelConnectionPill,
    FuelFieldError,
} from '../components/fuel/fuel-controls';
import {
    FuelAuthorizationCard,
    FuelStatusPill,
    QueuedFuelRequestItem,
} from '../components/fuel/fuel-request-detail';
import type { QueuedFuelRequest } from '../hooks/useFuelManagement';
import { ThemeProvider } from '../theme';
import type { ThemeColors, ThemeMode } from '../theme';
import { darkHudThemeColors, lightThemeColors } from '../theme/tokens';
import type { MobileFuelRequest } from '../types/fuel';

const MODES = [
    ['light', lightThemeColors],
    ['dark_hud', darkHudThemeColors],
] as const;

type View = Awaited<ReturnType<typeof render>>;

const inTheme = (mode: ThemeMode, node: React.ReactElement) =>
    render(<ThemeProvider initialMode={mode}>{node}</ThemeProvider>);

const flat = (view: View, testID: string) => {
    const style = view.getByTestId(testID).props.style;

    return StyleSheet.flatten(
        typeof style === 'function' ? style({ pressed: false }) : style,
    );
};

const textColor = (view: View, text: string) =>
    StyleSheet.flatten(view.getByText(text).props.style).color;

const queued = (state: QueuedFuelRequest['state']): QueuedFuelRequest => ({
    commandId: `cmd-${state}`,
    state,
    payload: {
        quantity_litres: 40,
        fuel_type: 'diesel',
    } as QueuedFuelRequest['payload'],
    error: state === 'failed' ? 'Rejected by server' : null,
    createdAt: '2026-09-27T00:00:00Z',
});

describe.each(MODES)('Fuel design roles (%s)', (mode, theme: ThemeColors) => {
    it('fills the primary action with gold and dark ink, and danger with readable ink', async () => {
        const view = await inTheme(
            mode,
            <>
                <FuelButton
                    onPress={jest.fn()}
                    primary
                    testID="primary"
                    title="Submit"
                />
                <FuelButton
                    danger
                    onPress={jest.fn()}
                    testID="danger"
                    title="Withdraw"
                />
            </>,
        );

        expect(flat(view, 'primary').backgroundColor).toBe(theme.brandAmber);
        expect(textColor(view, 'Submit')).toBe(theme.surfaceDark);
        expect(flat(view, 'danger').backgroundColor).toBe(theme.hazardRed);
        expect(textColor(view, 'Withdraw')).toBe(theme.textInverse);
    });

    it('draws a warning banner in orange, never gold', async () => {
        const view = await inTheme(
            mode,
            <FuelBanner testID="warn" title="Low tank" tone="warning" />,
        );
        const banner = flat(view, 'warn');

        expect(banner.backgroundColor).toBe(theme.warningOrangeLight);
        expect(banner.borderColor).toBe(theme.warningOrange);
    });

    it('shows offline in orange, matching the home header', async () => {
        const view = await inTheme(mode, <FuelConnectionPill online={false} />);

        expect(flat(view, 'fuel-connection-pill').backgroundColor).toBe(
            theme.warningOrangeLight,
        );
    });

    it('writes field errors in the readable red text role', async () => {
        const view = await inTheme(
            mode,
            <FuelFieldError message="Enter litres" />,
        );

        expect(textColor(view, 'Enter litres')).toBe(theme.hazardRedText);
    });

    it('never shows a request status in brand gold', async () => {
        const view = await inTheme(
            mode,
            <>
                <FuelStatusPill status="forwarded" />
                <FuelStatusPill status="approved" />
                <FuelStatusPill status="verified" />
            </>,
        );

        expect(flat(view, 'fuel-status-forwarded').backgroundColor).toBe(
            theme.surfaceHighlight,
        );
        expect(flat(view, 'fuel-status-approved').backgroundColor).toBe(
            theme.actionCobaltLight,
        );
        expect(textColor(view, 'Ready to refuel')).toBe(
            theme.successEmeraldText,
        );
    });

    it('marks a queued conflict orange and a rejected send red', async () => {
        const conflict = await inTheme(
            mode,
            <QueuedFuelRequestItem queued={queued('conflict')} />,
        );

        expect(flat(conflict, 'fuel-queued-cmd-conflict').borderColor).toBe(
            theme.warningOrange,
        );

        const failed = await inTheme(
            mode,
            <QueuedFuelRequestItem queued={queued('failed')} />,
        );

        expect(flat(failed, 'fuel-queued-cmd-failed').borderColor).toBe(
            theme.hazardRed,
        );
        expect(textColor(failed, 'Not accepted')).toBe(theme.hazardRedText);
    });

    it('renders cancelled status and PO authorization states using semantic theme tokens', async () => {
        const base: MobileFuelRequest = {
            id: 99,
            reference: 'FUEL-99',
            client_request_id: null,
            quantity_litres: '100.00',
            fuel_type: 'diesel',
            purpose: 'Shift fuel',
            status: 'verified',
            decision_reason: null,
            operational_asset_id: 2,
            dispatch_job_id: null,
            asset: {
                id: 2,
                code: 'CRN-2',
                name: 'Crane',
                meter_type: 'engine_hours',
            },
            job: null,
            logs: [],
            can_record: true,
            fuel_source: 'petron_partner',
            authorized_station_name: 'Petron C-5 Diego Silang / Taguig',
            po_number: 'FPO-2026-0099',
            created_at: '2026-09-27T00:00:00Z',
        };

        const active = await inTheme(
            mode,
            <>
                <FuelStatusPill status="cancelled" />
                <FuelAuthorizationCard request={base} />
            </>,
        );
        expect(flat(active, 'fuel-status-cancelled').backgroundColor).toBe(
            theme.hazardRedLight,
        );
        expect(textColor(active, 'Cancelled')).toBe(theme.hazardRedText);
        expect(flat(active, 'fuel-authorization-card').borderColor).toBe(
            theme.successEmerald,
        );
        expect(flat(active, 'fuel-po-active-header').backgroundColor).toBe(
            theme.successEmeraldLight,
        );

        const expired = await inTheme(
            mode,
            <FuelAuthorizationCard
                request={{ ...base, is_po_expired: true }}
            />,
        );
        expect(flat(expired, 'fuel-authorization-card').borderColor).toBe(
            theme.hazardRed,
        );
        expect(flat(expired, 'fuel-po-expired-banner').backgroundColor).toBe(
            theme.hazardRedLight,
        );

        const cancelled = await inTheme(
            mode,
            <FuelAuthorizationCard
                request={{
                    ...base,
                    status: 'cancelled',
                    can_record: false,
                    cancellation_reason: 'Superseded by new branch PO',
                }}
            />,
        );
        expect(flat(cancelled, 'fuel-authorization-card').borderColor).toBe(
            theme.hazardRed,
        );
        expect(
            flat(cancelled, 'fuel-po-cancelled-banner').backgroundColor,
        ).toBe(theme.hazardRedLight);
    });
});
