import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';
import { AssignmentResponseCard } from '../components/cards/AssignmentResponseCard';
import { TileScreenHeader } from '../components/layout/tile-screen-header';
import { DispatchOrdersScreen } from '../screens/DispatchOrdersScreen';
import { ThemeProvider } from '../theme';
import type { ThemeColors, ThemeMode } from '../theme';
import { darkHudThemeColors, lightThemeColors } from '../theme/tokens';
import type { DispatchJob } from '../types/index';

const MODES = [
    ['light', lightThemeColors],
    ['dark_hud', darkHudThemeColors],
] as const;

const pendingJob: DispatchJob = {
    id: 101,
    reference: 'JOB-2026-0101',
    title: 'Precision Crane Lift',
    client: 'Megawide Construction Corp',
    site: 'Clark International Airport Terminal 2',
    scheduled_start: '2026-09-07T08:00:00Z',
    priority: { value: 'priority', label: 'Priority' },
    capabilities: {
        can_respond: true,
        can_update_status: true,
        can_share_location: true,
    },
    status: { value: 'dispatched', label: 'Dispatched' },
    version: 1,
    my_assignment: {
        id: 55,
        response_status: 'pending',
        response_status_label: 'Pending Response',
        assigned_at: '2026-09-07T07:30:00Z',
    },
    asset_assignments: [],
};

type View = Awaited<ReturnType<typeof render>>;

const flat = (view: View, testID: string) => {
    const style = view.getByTestId(testID).props.style;

    return StyleSheet.flatten(
        typeof style === 'function' ? style({ pressed: false }) : style,
    );
};

const textColor = (view: View, text: string) =>
    StyleSheet.flatten(view.getByText(text).props.style).color;

const inTheme = (mode: ThemeMode, node: React.ReactElement) =>
    render(<ThemeProvider initialMode={mode}>{node}</ThemeProvider>);

describe.each(MODES)(
    'Dispatch design roles (%s)',
    (mode, theme: ThemeColors) => {
        it('keeps the shared screen header neutral: ink eyebrow, resting back button', async () => {
            const view = await inTheme(
                mode,
                <TileScreenHeader
                    category="Central Dispatch"
                    onBack={jest.fn()}
                    title="Dispatch orders"
                />,
            );
            const back = flat(view, 'tile-header-back-btn');

            expect(view.queryByText('Central Dispatch')).toBeNull();
            expect(textColor(view, 'Dispatch orders')).toBe(theme.textPrimary);
            // A plain 48dp icon target: no box, no shadow.
            expect(back.borderWidth ?? 0).toBe(0);
            expect(back.elevation).toBeUndefined();
            expect(back.minHeight ?? back.height).toBeGreaterThanOrEqual(48);
        });

        it('leaves the counts to the tab pills: no header badge', async () => {
            const pending = await inTheme(
                mode,
                <DispatchOrdersScreen jobs={[pendingJob]} />,
            );

            expect(pending.queryByTestId('dispatch-header-badge')).toBeNull();
            expect(pending.queryByText('1 PENDING')).toBeNull();
        });

        it('puts non-zero tab counts in pills (orange on Respond) and hides zero-count pills', async () => {
            const waiting = await inTheme(
                mode,
                <DispatchOrdersScreen jobs={[pendingJob]} />,
            );

            // Frame 19: an orange ring around the non-zero Respond count; 0-count tabs omit the pill.
            expect(flat(waiting, 'intake-tab-count-pending').borderColor).toBe(
                theme.warningOrange,
            );
            expect(
                waiting.queryByTestId('intake-tab-count-scheduled'),
            ).toBeNull();
            expect(waiting.queryByTestId('intake-tab-count-active')).toBeNull();

            const clear = await inTheme(
                mode,
                <DispatchOrdersScreen jobs={[]} />,
            );

            expect(clear.queryByTestId('intake-tab-count-pending')).toBeNull();
            expect(
                clear.getByTestId('dispatch-empty-illustration'),
            ).toBeTruthy();
        });

        it('marks the selected filter tab with an ink underline, not gold or cobalt', async () => {
            const view = await inTheme(
                mode,
                <DispatchOrdersScreen jobs={[]} />,
            );
            const selected = flat(view, 'intake-tab-active');
            const idle = flat(view, 'intake-tab-pending');

            expect(selected.borderBottomColor).toBe(theme.textPrimary);
            expect(selected.borderBottomWidth).toBe(3);
            expect(idle.borderBottomColor).toBe('transparent');
            expect(selected.backgroundColor).not.toBe(theme.brandAmberLight);
            expect(textColor(view, 'Active')).toBe(theme.textPrimary);
            expect(idle.backgroundColor).not.toBe(theme.actionCobalt);
            expect(textColor(view, 'Respond')).toBe(theme.textSecondary);
            expect(selected.minHeight).toBeGreaterThanOrEqual(48);
            expect(selected.elevation).toBeUndefined();
        });

        it('draws the empty queue open on the canvas, with no card (frame 70)', async () => {
            const view = await inTheme(
                mode,
                <DispatchOrdersScreen jobs={[]} />,
            );
            const panel = flat(view, 'dispatch-intake-empty');

            expect(panel.backgroundColor).toBeUndefined();
            expect(panel.borderWidth).toBeUndefined();
            expect(textColor(view, 'No work under way')).toBe(
                theme.textPrimary,
            );
        });

        it('asks for a response in orange with a gold accept action and a red confirm-reject', async () => {
            const view = await inTheme(
                mode,
                <AssignmentResponseCard
                    job={pendingJob}
                    onAccept={jest.fn()}
                    onReject={jest.fn()}
                />,
            );
            const card = flat(view, 'assignment-response-card');
            const accept = flat(view, 'accept-assignment-btn');
            const reject = flat(view, 'reject-assignment-btn');

            expect(card.backgroundColor).toBe(theme.warningOrangeLight);
            expect(card.borderColor).toBe(theme.warningOrange);
            expect(textColor(view, 'Needs your reply')).toBe(
                theme.warningOrangeText,
            );
            expect(accept.backgroundColor).toBe(theme.brandAmber);
            expect(accept.minHeight).toBeGreaterThanOrEqual(52);
            expect(textColor(view, 'Accept assignment')).toBe(
                theme.surfaceDark,
            );
            expect(reject.backgroundColor).toBe(theme.surface);
            expect(reject.borderColor).toBe(theme.borderStrong);
            expect(textColor(view, 'Decline assignment')).toBe(
                theme.textPrimary,
            );

            await fireEvent.press(view.getByTestId('reject-assignment-btn'));

            expect(flat(view, 'submit-rejection-btn').backgroundColor).toBe(
                theme.hazardRed,
            );
            expect(textColor(view, 'Decline')).toBe(theme.textInverse);
            expect(flat(view, 'rejection-reason-input').color).toBe(
                theme.textPrimary,
            );
        });
    },
);
