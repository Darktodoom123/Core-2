import { render, within } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';
import { JobListItemCard } from '../components/cards/JobListItemCard';
import { ThemeProvider } from '../theme';
import type { ThemeColors, ThemeMode } from '../theme';
import { darkHudThemeColors, lightThemeColors } from '../theme/tokens';
import type { DispatchJob, DispatchStatus } from '../types/index';

const MODES = [
    ['light', lightThemeColors],
    ['dark_hud', darkHudThemeColors],
] as const;

const jobWith = (status: DispatchStatus): DispatchJob => ({
    id: 7,
    reference: 'DSP-2026-0104',
    title: 'Steel truss installation',
    client: 'Mabini Steel Fabricators',
    site: 'Mabini Steel Yard, Calamba',
    scheduled_start: '2026-10-20T07:00:00Z',
    priority: { value: 'priority', label: 'Priority' },
    capabilities: {
        can_respond: true,
        can_update_status: true,
        can_share_location: true,
    },
    status: { value: status, label: status },
    version: 3,
    my_assignment: {
        id: 9,
        response_status: 'accepted',
        response_status_label: 'Accepted',
        assigned_at: '2026-10-20T06:30:00Z',
    },
    asset_assignments: [],
});

const renderCard = (mode: ThemeMode, status: DispatchStatus) =>
    render(
        <ThemeProvider initialMode={mode}>
            <JobListItemCard job={jobWith(status)} />
        </ThemeProvider>,
    );

const style = (node: { props: { style?: unknown } }) =>
    StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

describe.each(MODES)(
    'Job progress stepper (%s)',
    (mode, theme: ThemeColors) => {
        it('marks En route done and On site current once the crew arrives', async () => {
            const view = await renderCard(mode, 'arrived');
            const stepper = view.getByTestId('job-progress-7');

            expect(stepper.props.accessibilityLabel).toBe(
                'Progress: On site, step 2 of 4',
            );

            for (const label of ['En route', 'On site', 'Working', 'Done']) {
                expect(within(stepper).getByText(label)).toBeTruthy();
            }

            expect(
                style(view.getByTestId('job-step-en_route')).backgroundColor,
            ).toBe(theme.textPrimary);
            expect(
                style(view.getByTestId('job-step-arrived')).borderColor,
            ).toBe(theme.textPrimary);
            expect(
                style(view.getByTestId('job-step-working')).borderColor,
            ).toBe(theme.borderStrong);
            expect(style(within(stepper).getByText('Working')).color).toBe(
                theme.textSecondary,
            );
        });

        it('shows Working as the current step while work is under way', async () => {
            const view = await renderCard(mode, 'working');

            expect(
                view.getByTestId('job-progress-7').props.accessibilityLabel,
            ).toBe('Progress: Working, step 3 of 4');
        });

        it.each(['accepted', 'dispatched'] as const)(
            'shows every step still ahead before the crew sets off (%s)',
            async (status) => {
                const view = await renderCard(mode, status);

                expect(
                    view.getByTestId('job-progress-7').props.accessibilityLabel,
                ).toBe('Progress: not started');
                expect(
                    style(view.getByTestId('job-step-en_route')).borderColor,
                ).toBe(theme.borderStrong);
            },
        );

        it.each(['scheduled', 'completed'] as const)(
            'shows no stepper for an unconfirmed or finished job (%s)',
            async (status) => {
                const view = await renderCard(mode, status);

                expect(view.queryByTestId('job-progress-7')).toBeNull();
            },
        );
    },
);

describe('Job card header', () => {
    it('leads with the title, then reference · client, then a 28dp status chip', async () => {
        const view = await renderCard('light', 'arrived');

        expect(view.getByText('Steel truss installation')).toBeTruthy();
        expect(view.getByText('DSP-2026-0104')).toBeTruthy();
        expect(view.getByText('Mabini Steel Fabricators')).toBeTruthy();
        expect(style(view.getByTestId('job-status-badge-7')).height).toBe(28);
    });
});
