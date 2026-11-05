import { render } from '@testing-library/react-native/pure';
import '@testing-library/react-native/matchers';
import React from 'react';
import { StyleSheet } from 'react-native';
import { FieldBottomNav } from '../components/layout/field-bottom-nav';
import { SyncChip } from '../components/layout/sync-chip';
import { ThemeProvider, darkHudThemeColors, lightThemeColors } from '../theme';

const renderNav = (mode: 'light' | 'dark_hud') =>
    render(
        <ThemeProvider initialMode={mode}>
            <FieldBottomNav
                activeItem="profile"
                onSelect={jest.fn()}
                onSosHoldComplete={jest.fn()}
            />
        </ThemeProvider>,
    );

const renderPill = (
    mode: 'light' | 'dark_hud',
    tone: 'offline' | 'syncing' | 'attention' | 'failed' | 'online',
) =>
    render(
        <ThemeProvider initialMode={mode}>
            <SyncChip label="Offline" message="Queued" tone={tone} />
        </ThemeProvider>,
    );

describe('Bottom nav selected tab (frame 3)', () => {
    it('marks the open tab in ink, never gold, on the light nav', async () => {
        const view = await renderNav('light');
        const labelStyle = StyleSheet.flatten(
            view.getByText('Profile').props.style,
        );

        expect(labelStyle.color).toBe(lightThemeColors.textPrimary);
        expect(labelStyle.fontSize).toBeGreaterThanOrEqual(12);
    });

    it('uses the dark theme ink in Night Cab', async () => {
        const view = await renderNav('dark_hud');
        const labelStyle = StyleSheet.flatten(
            view.getByText('Profile').props.style,
        );

        expect(labelStyle.color).toBe(darkHudThemeColors.textPrimary);
    });
});

describe('Sync chip state colors', () => {
    const chip = (view: Awaited<ReturnType<typeof renderPill>>) =>
        StyleSheet.flatten(view.getByTestId('sync-chip-body').props.style);
    const label = (view: Awaited<ReturnType<typeof renderPill>>) =>
        StyleSheet.flatten(view.getByText('Offline').props.style);

    it('shows offline in the warning family in dark HUD, not a gold tint', async () => {
        const view = await renderPill('dark_hud', 'offline');

        expect(chip(view).backgroundColor).toBe(
            darkHudThemeColors.warningOrangeLight,
        );
        expect(label(view).color).toBe(darkHudThemeColors.warningOrangeText);
    });

    it('marks syncing with Info Cobalt instead of brand gold', async () => {
        const view = await renderPill('light', 'syncing');

        expect(chip(view).backgroundColor).toBe(
            lightThemeColors.actionCobaltLight,
        );
    });

    it.each([
        ['light', lightThemeColors],
        ['dark_hud', darkHudThemeColors],
    ] as const)(
        'shows attention in Caution Orange in both modes (%s)',
        async (mode, theme) => {
            const view = await renderPill(mode, 'attention');

            expect(chip(view).backgroundColor).toBe(theme.warningOrangeLight);
            expect(label(view).color).toBe(theme.warningOrangeText);
        },
    );

    it.each([
        ['light', lightThemeColors],
        ['dark_hud', darkHudThemeColors],
    ] as const)(
        'shows failed in hazard red in both modes (%s)',
        async (mode, theme) => {
            const view = await renderPill(mode, 'failed');

            expect(chip(view).backgroundColor).toBe(theme.hazardRedLight);
            expect(label(view).color).toBe(theme.hazardRedText);
        },
    );

    it.each([
        ['light', lightThemeColors],
        ['dark_hud', darkHudThemeColors],
    ] as const)(
        'shows synced in cleared green in both modes (%s)',
        async (mode, theme) => {
            const view = await renderPill(mode, 'online');

            expect(chip(view).backgroundColor).toBe(theme.successEmeraldLight);
            expect(label(view).color).toBe(theme.successEmeraldText);
        },
    );

    it('keeps the detail in the accessibility label, since the chip shows only the state', async () => {
        const view = await renderPill('dark_hud', 'attention');

        expect(view.getByTestId('sync-chip').props.accessibilityLabel).toBe(
            'Sync status: Offline, Queued',
        );
    });
});
