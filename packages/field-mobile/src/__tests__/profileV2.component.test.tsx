import { render, within } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';
import { AccountUnavailable } from '../screens/profile/components/AccountUnavailable';
import { ProfileInfoTab } from '../screens/profile/components/ProfileInfoTab';
import { SettingsSyncTab } from '../screens/profile/components/SettingsSyncTab';
import type { FieldApiClient } from '../services/apiClient';
import { ThemeProvider } from '../theme';
import { lightThemeColors } from '../theme/tokens';
import type { AccountProfileData } from '../types/account';

const profile = {
    name: 'BJ Bello',
    username: 'bj.bello',
    email: 'name@company.com',
    email_verified: true,
    phone: null,
    role: 'crane_operator',
    role_label: 'Operator',
    account_status: 'active',
    account_status_label: 'Active',
    permissions: Array.from({ length: 14 }, (_, i) => `perm.${i}`),
} as AccountProfileData;

const inTheme = (node: React.ReactElement) =>
    render(<ThemeProvider initialMode="light">{node}</ThemeProvider>);

describe('Profile, UX v2 (frames 14, 52, 56)', () => {
    it('frame 14: plain contact labels, a missing number reads Not added with Add', async () => {
        const view = await inTheme(
            <ProfileInfoTab
                apiClient={{} as FieldApiClient}
                onEmailChangeClick={jest.fn()}
                onPhoneUpdated={jest.fn()}
                profile={profile}
            />,
        );

        expect(view.getByText('Contact')).toBeTruthy();
        expect(view.getByText('Email')).toBeTruthy();
        expect(view.getByText('Mobile number')).toBeTruthy();
        expect(view.getByText('Not added')).toBeTruthy();
        expect(
            within(view.getByTestId('profile-edit-phone-btn')).getByText('Add'),
        ).toBeTruthy();
        expect(view.getByText('14 permissions')).toBeTruthy();
        expect(view.getByText('Set by your company')).toBeTruthy();
    });

    it('frame 52: Display explains both themes, and sign out ends the session on this phone', async () => {
        const view = await inTheme(<SettingsSyncTab isOnline />);

        expect(view.getByText('Display')).toBeTruthy();
        expect(
            view.getByText(
                'Daylight for bright sun. Dark HUD for night and in the cab.',
            ),
        ).toBeTruthy();
        expect(view.getByText('Sync')).toBeTruthy();
        expect(
            view.queryByText(
                'Local storage cache and network communication state',
            ),
        ).toBeNull();
        expect(view.getByText('Field app version')).toBeTruthy();
        // Display is a two-way choice: the chosen one filled with ink.
        expect(
            StyleSheet.flatten(
                view.getByTestId('theme-option-light').props.style,
            ).backgroundColor,
        ).toBe(lightThemeColors.selectionFill);
        expect(view.getByText('Not synced yet')).toBeTruthy();
        expect(view.getByText('Synced')).toBeTruthy();
        expect(
            view.getByText('End this field session on this phone'),
        ).toBeTruthy();
    });

    it('frame 56: offline, it says what loads later and that Settings still work', async () => {
        const view = await inTheme(
            <AccountUnavailable isOnline={false} onRetry={jest.fn()} />,
        );

        expect(view.getByText("Couldn't load your account")).toBeTruthy();
        expect(
            view.getByText(
                "You're offline. Your details, security and sign-in history load when you're back online. Settings still work.",
            ),
        ).toBeTruthy();
    });

    it('replaces dead Sync now with Review saved actions when only non-retryable items need attention', async () => {
        const view = await inTheme(
            <SettingsSyncTab
                isOnline
                onOpenOutboxDetails={jest.fn()}
                onSyncNow={jest.fn()}
                outboxCommands={[
                    {
                        id: 'cmd-nonretry',
                        actorId: 1,
                        type: 'submit_dvir',
                        payload: { asset_code: 'CRN-101' },
                        payloadHash: 'h',
                        state: 'failed',
                        attempts: 1,
                        createdAt: '2026-09-20T08:00:00Z',
                        updatedAt: '2026-09-20T08:00:00Z',
                        error: {
                            code: 'VALIDATION_FAILED',
                            status: 422,
                            message: 'Rejected',
                            retryable: false,
                        },
                    },
                ]}
            />,
        );

        expect(view.queryByTestId('sync-outbox-now-btn')).toBeNull();
        expect(view.getByTestId('review-outbox-attention-btn')).toBeTruthy();
        expect(view.getByText('Review saved actions')).toBeTruthy();
    });
});
