import { fireEvent, render, within } from '@testing-library/react-native';
import React from 'react';
import { Animated, StyleSheet } from 'react-native';
import { HosCertifyCard } from '../screens/hos/hos-certify-card';
import { DUTY_STATUS_OPTIONS } from '../screens/hos/hos-constants';
import { HosDayNavigator } from '../screens/hos/hos-day-navigator';
import { HosDutyGraph } from '../screens/hos/hos-duty-graph';
import { HosDutyStatusSelector } from '../screens/hos/hos-duty-status-selector';
import { HosShiftLimitBanner } from '../screens/hos/hos-shift-limit-banner';
import { HosStandbyReasonSelector } from '../screens/hos/hos-standby-reason-selector';
import { standbyReasonsFor } from '../screens/hos/hos-standby-reasons';
import { ThemeProvider } from '../theme';
import type { ThemeColors, ThemeMode } from '../theme';
import { darkHudThemeColors, lightThemeColors } from '../theme/tokens';
import { TIMELINE_HISTORY_DAYS } from './hos-test-fixtures';

const MODES = [
    ['light', lightThemeColors],
    ['dark_hud', darkHudThemeColors],
] as const;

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

describe.each(MODES)('HoS design roles (%s)', (mode, theme: ThemeColors) => {
    it('marks the chosen duty status as a highlighted radio row, never brand gold', async () => {
        const view = await inTheme(
            mode,
            <HosDutyStatusSelector
                currentStatus="off_duty"
                selectedStatus="operating"
                setIsSaved={jest.fn()}
                setSelectedStatus={jest.fn()}
            />,
        );

        const row = flat(view, 'duty-option-operating');

        expect(row.backgroundColor).toBe(theme.surfaceHighlight);
        expect(row.backgroundColor).not.toBe(theme.brandAmberLight);
        expect(flat(view, 'duty-radio-operating').borderColor).toBe(
            theme.textPrimary,
        );
        expect(flat(view, 'duty-badge-operating').backgroundColor).toBe(
            theme.borderSubtle,
        );
        expect(textColor(view, 'Operating')).toBe(theme.textPrimary);
    });

    it('fills the chosen standby reason with ink and a check', async () => {
        const view = await inTheme(
            mode,
            <HosStandbyReasonSelector
                onChoose={jest.fn()}
                options={standbyReasonsFor('mobile_crane')}
                standbyReason="waiting_on_client"
            />,
        );
        const chip = flat(view, 'standby-reason-waiting_on_client');

        expect(chip.backgroundColor).toBe(theme.selectionFill);
        expect(chip.borderColor).toBe(theme.selectionFill);
        expect(
            within(
                view.getByTestId('standby-reason-waiting_on_client'),
            ).getByTestId('selection-check'),
        ).toBeTruthy();
    });

    it('shows the 9.0h DOLE warning in orange and the 10.0h cap in red', async () => {
        const warning = await inTheme(
            mode,
            <HosShiftLimitBanner
                isDoleCapExceeded={false}
                setReliefHandoverOpen={jest.fn()}
            />,
        );
        const warningBanner = flat(warning, 'dole-shift-limit-banner');

        expect(warningBanner.backgroundColor).toBe(theme.warningOrangeLight);
        // The handover button is neutral; gold stays for the main action.
        expect(flat(warning, 'hos-relief-handover-btn').backgroundColor).toBe(
            theme.surface,
        );
        expect(textColor(warning, 'Relief handover')).toBe(theme.textPrimary);

        const cap = await inTheme(
            mode,
            <HosShiftLimitBanner
                isDoleCapExceeded
                setReliefHandoverOpen={jest.fn()}
            />,
        );
        const capBanner = flat(cap, 'dole-shift-limit-banner');

        expect(capBanner.backgroundColor).toBe(
            mode === 'dark_hud' ? theme.hazardRedLight : theme.hazardRedText,
        );
    });

    it('draws the ELD graph legend with duty category colors', async () => {
        const view = await inTheme(
            mode,
            <HosDutyGraph selectedDay={TIMELINE_HISTORY_DAYS[0]} />,
        );

        expect(flat(view, 'hos-graph-legend-off').backgroundColor).toBe(
            theme.textSecondary,
        );
        expect(flat(view, 'hos-graph-legend-break').backgroundColor).toBe(
            theme.successEmerald,
        );
        expect(flat(view, 'hos-graph-legend-driving').backgroundColor).toBe(
            theme.dutyDriving,
        );
        expect(flat(view, 'hos-graph-legend-on').backgroundColor).toBe(
            theme.dutyOnDuty,
        );
    });

    it('fills the certify action with Signal Gold and dark ink once certified', async () => {
        const props = {
            activeConfig: DUTY_STATUS_OPTIONS[0],
            currentStatus: 'off_duty' as const,
            certCheckScale: new Animated.Value(1),
            handleConfirm: jest.fn(),
            handleToggleCert: jest.fn(),
            isSaved: false,
            pendingDutyState: null,
            stampOpacity: new Animated.Value(1),
            stampScale: new Animated.Value(1),
        };
        const view = await inTheme(
            mode,
            <HosCertifyCard {...props} isCertified />,
        );

        expect(flat(view, 'confirm-hos-btn').backgroundColor).toBe(
            theme.brandAmber,
        );
        expect(textColor(view, 'Change to operating')).toBe(theme.surfaceDark);
        await fireEvent.press(view.getByTestId('confirm-hos-btn'));
        expect(props.handleConfirm).toHaveBeenCalled();
    });

    it.each([
        [null, 'operating', 'successEmeraldLight', 'successEmerald'],
        [null, 'off_duty', 'surfaceHighlight', 'borderStrong'],
        ['syncing', 'off_duty', 'surfaceHighlight', 'borderStrong'],
        ['failed', 'off_duty', 'hazardRedLight', 'hazardRed'],
    ] as const)(
        'shows a %s change as green only once the server reports it (server: %s)',
        async (pendingDutyState, currentStatus, surface, edge) => {
            const view = await inTheme(
                mode,
                <HosCertifyCard
                    activeConfig={DUTY_STATUS_OPTIONS[0]}
                    certCheckScale={new Animated.Value(1)}
                    currentStatus={currentStatus}
                    handleConfirm={jest.fn()}
                    handleToggleCert={jest.fn()}
                    isCertified
                    isSaved
                    pendingDutyState={pendingDutyState}
                    stampOpacity={new Animated.Value(1)}
                    stampScale={new Animated.Value(1)}
                />,
            );
            const stamp = flat(view, 'hos-confirmed-stamp');

            expect(stamp.backgroundColor).toBe(theme[surface]);
            expect(stamp.borderColor).toBe(theme[edge]);
        },
    );

    it('provides an accessible TalkBack summary on HosDutyGraph and selected state on HosDayNavigator pills', async () => {
        const day0 = TIMELINE_HISTORY_DAYS[0];
        const day1 = {
            ...day0,
            id: `${day0.id}-prev`,
            dayLabel: 'Yesterday',
            shortDate: 'Prev',
            isToday: false,
        };

        const graphView = await inTheme(
            mode,
            <HosDutyGraph selectedDay={day0} />,
        );
        const graph = graphView.getByTestId('hos-duty-graph');

        expect(graph.props.accessible).toBe(true);
        expect(graph.props.accessibilityLabel).toContain(day0.dayLabel);
        expect(graph.props.accessibilityLabel).toContain(
            `Driving ${day0.driveHoursFormatted}`,
        );

        const navView = await inTheme(
            mode,
            <HosDayNavigator
                handleNextDay={jest.fn()}
                handlePrevDay={jest.fn()}
                historyDays={[day0, day1]}
                selectedDay={day0}
                selectedDayIndex={0}
                setSelectedDayIndex={jest.fn()}
            />,
        );

        expect(
            navView.getByTestId('hos-day-pill-0').props.accessibilityState,
        ).toEqual({ selected: true });
        expect(
            navView.getByTestId('hos-day-pill-1').props.accessibilityState,
        ).toEqual({ selected: false });
    });
});
