import { fireEvent, render, within } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { SyncStatusProvider } from '../components/layout/sync-status-context';
import { TileScreenHeader } from '../components/layout/tile-screen-header';
import { ThemeProvider } from '../theme';
import { darkHudThemeColors, lightThemeColors } from '../theme/tokens';

const flat = (node: { props: { style?: unknown } }) =>
    StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

describe('TileScreenHeader', () => {
    it('draws a 56dp app bar with the back button and a one-line title', async () => {
        const onBack = jest.fn();
        const view = await render(
            <ThemeProvider initialMode="light">
                <TileScreenHeader
                    backAccessibilityHint="Return to dashboard"
                    backAccessibilityLabel="Back to launcher"
                    category="Vehicle Maintenance"
                    onBack={onBack}
                    title="Vehicle inspection"
                    titleTestID="header-title"
                />
            </ThemeProvider>,
        );

        expect(flat(view.getByTestId('tile-screen-app-bar')).minHeight).toBe(
            56,
        );
        expect(view.getByTestId('header-title').props.numberOfLines).toBe(1);
        expect(view.getByText('Vehicle inspection')).toBeTruthy();
        // The old uppercase eyebrow is gone; the title says where you are.
        expect(view.queryByText('Vehicle Maintenance')).toBeNull();

        const back = view.getByTestId('tile-header-back-btn');
        expect(back.props.accessibilityLabel).toBe('Back to launcher');
        expect(back.props.accessibilityHint).toBe('Return to dashboard');
        await fireEvent.press(back);
        expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('names the unit and job in a context strip under the bar', async () => {
        const view = await render(
            <ThemeProvider initialMode="light">
                <TileScreenHeader
                    context="CRN-2504 · DSP-2026-0104"
                    title="Vehicle inspection"
                />
            </ThemeProvider>,
        );
        const strip = view.getByTestId('tile-screen-context');

        expect(
            within(strip).getByText('CRN-2504 · DSP-2026-0104'),
        ).toBeTruthy();
        expect(flat(strip).backgroundColor).toBe(
            lightThemeColors.surfaceHighlight,
        );
        // With no sync state shared, there is no chip.
        expect(view.queryByTestId('sync-chip')).toBeNull();
    });

    it('falls back to the subtitle, text or node, for the strip', async () => {
        const text = await render(
            <ThemeProvider initialMode="light">
                <TileScreenHeader
                    subtitle="CRN-2504 · Alex"
                    title="Documents"
                />
            </ThemeProvider>,
        );
        expect(
            within(text.getByTestId('tile-screen-context')).getByText(
                'CRN-2504 · Alex',
            ),
        ).toBeTruthy();

        const node = await render(
            <ThemeProvider initialMode="light">
                <TileScreenHeader
                    subtitle={<Text testID="custom-sub-node">Custom</Text>}
                    title="Machine profile"
                />
            </ThemeProvider>,
        );
        expect(node.getByTestId('custom-sub-node')).toBeTruthy();
    });

    it('shows the shared sync chip, which opens Saved actions', async () => {
        const onOpen = jest.fn();
        const view = await render(
            <ThemeProvider initialMode="dark_hud">
                <SyncStatusProvider
                    value={{
                        label: 'Synced',
                        message: 'Up to date',
                        tone: 'online',
                        onOpen,
                    }}
                >
                    <TileScreenHeader
                        context="CRN-2504 · 1 order"
                        rightElement={<Text>Right</Text>}
                        title="Dispatch orders"
                    />
                </SyncStatusProvider>
            </ThemeProvider>,
        );

        expect(view.getByText('Right')).toBeTruthy();
        const chip = view.getByTestId('sync-chip');
        expect(within(chip).getByText('Synced')).toBeTruthy();
        expect(
            flat(view.getByTestId('tile-screen-context')).backgroundColor,
        ).toBe(darkHudThemeColors.surfaceHighlight);
        await fireEvent.press(chip);
        expect(onOpen).toHaveBeenCalledTimes(1);
    });
});
