import { Head, router } from '@inertiajs/react';
import {
    CheckCircle2,
    Laptop,
    Shield,
    User as UserIcon,
    X,
} from 'lucide-react';
import { AccountActivityPanel } from '@/components/account/account-activity-panel';
import { AccountContactDialogs } from '@/components/account/account-contact-dialogs';
import { AccountProfilePanel } from '@/components/account/account-profile-panel';
import { AccountRevokeDialogs } from '@/components/account/account-revoke-dialogs';
import { AccountSecurityPanel } from '@/components/account/account-security-panel';
import type { AccountPageProps } from '@/components/account/account-types';
import { useAccountSettings } from '@/components/account/use-account-settings';
import { LiveWorkspaceShell } from '@/components/workspace/live-workspace-shell';
import { cn } from '@/lib/utils';
import { navigationUrl } from '@/lib/workspace-navigation';

export type {
    ActiveSession,
    SecurityActivityEvent,
    PaginationLink,
    TrustedDeviceItem,
    AccountPageProps,
} from '@/components/account/account-types';
export { LocationBadge } from '@/components/account/account-icons';

export default function AccountSettings(props: AccountPageProps) {
    const account = useAccountSettings(props);
    const {
        profile,
        sessions,
        navigation,
        badges,
        activeTab,
        allowTracking,
        feedbackMessage,
        setFeedbackMessage,
        handleTabChange,
        handleTabKeyDown,
        userInitials,
    } = account;

    return (
        <>
            <Head title="My account - Settings" />
            <LiveWorkspaceShell
                navigation={navigation}
                section={null}
                stale={false}
                refreshing={false}
                title="Account"
                pendingApprovalCount={badges?.dispatch_needs_action?.total ?? 0}
                pendingFuelCount={badges?.pending_fuel ?? 0}
                blockingAssetCount={badges?.blocking_assets ?? 0}
                blockingAssetsByScope={badges?.blocking_assets_by_scope}
                showNotifications={false}
                allowTracking={allowTracking}
                onNavigate={(item) =>
                    router.visit(
                        navigationUrl(
                            navigation,
                            item,
                            `${window.location.origin}/`,
                        ).toString(),
                    )
                }
                onSectionChange={(section) =>
                    router.visit(`/?view=${encodeURIComponent(section)}`)
                }
                onRefresh={() => router.reload()}
                onRefreshNotifications={() => undefined}
            >
                {/* Main Content Layout */}
                <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
                    {/* Status Feedback Notification */}
                    {feedbackMessage && (
                        <div
                            role="status"
                            className="mb-6 flex items-center justify-between gap-3 rounded-lg border border-line bg-surface p-3 text-xs text-ink sm:text-sm"
                        >
                            <div className="flex items-center gap-2.5">
                                <CheckCircle2
                                    className="h-4 w-4 shrink-0 text-success"
                                    aria-hidden="true"
                                />
                                <span>{feedbackMessage}</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setFeedbackMessage(null)}
                                className="rounded p-1 text-ink-soft hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
                                aria-label="Dismiss feedback"
                            >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                        </div>
                    )}

                    {/* Two Columns on Desktop (Rail + Content) */}
                    <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start lg:gap-8">
                        {/* Navigation & Identity Rail */}
                        <aside
                            aria-label="Account"
                            className="space-y-4 lg:sticky lg:top-20"
                        >
                            {/* Profile Summary Card */}
                            <div className="rounded-xl border border-line bg-surface p-4">
                                <div className="flex items-center gap-3">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand-strong">
                                        {userInitials}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <h2 className="truncate text-sm font-semibold text-ink">
                                            {profile.name}
                                        </h2>
                                        <p className="truncate text-xs text-ink-soft">
                                            @{profile.username}
                                        </p>
                                    </div>
                                </div>

                                <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-xs text-ink-soft">
                                    <span>Account status</span>
                                    <span className="font-medium text-ink capitalize">
                                        {profile.account_status_label}
                                    </span>
                                </div>
                            </div>

                            {/* Navigation Tabs */}
                            <nav
                                className="flex gap-1 overflow-x-auto rounded-lg border border-line bg-surface p-1 lg:flex-col lg:border-0 lg:bg-transparent lg:p-0"
                                aria-label="Account settings tabs"
                                role="tablist"
                            >
                                <button
                                    type="button"
                                    role="tab"
                                    id="tab-profile"
                                    tabIndex={activeTab === 'profile' ? 0 : -1}
                                    aria-selected={activeTab === 'profile'}
                                    aria-controls="panel-profile"
                                    onClick={() => handleTabChange('profile')}
                                    onKeyDown={(e) =>
                                        handleTabKeyDown(e, 'profile')
                                    }
                                    className={cn(
                                        'flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-focus-ring max-md:min-h-11 sm:text-sm lg:w-full pointer-coarse:min-h-11',
                                        activeTab === 'profile'
                                            ? 'bg-surface font-semibold text-ink shadow-2xs ring-1 ring-line'
                                            : 'text-ink-soft hover:bg-surface-subtle/60 hover:text-ink',
                                    )}
                                >
                                    <div className="flex items-center gap-2.5">
                                        <UserIcon
                                            className={cn(
                                                'h-4 w-4',
                                                activeTab === 'profile'
                                                    ? 'text-ink'
                                                    : 'text-ink-soft',
                                            )}
                                            aria-hidden="true"
                                        />
                                        <span>Profile</span>
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    role="tab"
                                    id="tab-security"
                                    tabIndex={activeTab === 'security' ? 0 : -1}
                                    aria-selected={activeTab === 'security'}
                                    aria-controls="panel-security"
                                    onClick={() => handleTabChange('security')}
                                    onKeyDown={(e) =>
                                        handleTabKeyDown(e, 'security')
                                    }
                                    className={cn(
                                        'flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-focus-ring max-md:min-h-11 sm:text-sm lg:w-full pointer-coarse:min-h-11',
                                        activeTab === 'security'
                                            ? 'bg-surface font-semibold text-ink shadow-2xs ring-1 ring-line'
                                            : 'text-ink-soft hover:bg-surface-subtle/60 hover:text-ink',
                                    )}
                                >
                                    <div className="flex items-center gap-2.5">
                                        <Shield
                                            className={cn(
                                                'h-4 w-4',
                                                activeTab === 'security'
                                                    ? 'text-ink'
                                                    : 'text-ink-soft',
                                            )}
                                            aria-hidden="true"
                                        />
                                        <span>Security</span>
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    role="tab"
                                    id="tab-activity"
                                    tabIndex={activeTab === 'activity' ? 0 : -1}
                                    aria-selected={activeTab === 'activity'}
                                    aria-controls="panel-activity"
                                    onClick={() => handleTabChange('activity')}
                                    onKeyDown={(e) =>
                                        handleTabKeyDown(e, 'activity')
                                    }
                                    className={cn(
                                        'flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-focus-ring max-md:min-h-11 sm:text-sm lg:w-full pointer-coarse:min-h-11',
                                        activeTab === 'activity'
                                            ? 'bg-surface font-semibold text-ink shadow-2xs ring-1 ring-line'
                                            : 'text-ink-soft hover:bg-surface-subtle/60 hover:text-ink',
                                    )}
                                >
                                    <div className="flex items-center gap-2.5">
                                        <Laptop
                                            className={cn(
                                                'h-4 w-4',
                                                activeTab === 'activity'
                                                    ? 'text-ink'
                                                    : 'text-ink-soft',
                                            )}
                                            aria-hidden="true"
                                        />
                                        <span>Sign-in Activity</span>
                                    </div>
                                    <span className="rounded bg-surface px-1.5 py-0.5 text-[11px] font-medium text-ink-soft tabular-nums">
                                        {sessions.length}
                                    </span>
                                </button>
                            </nav>
                        </aside>

                        {/* Main Content Area */}
                        <div className="min-w-0 flex-1 space-y-6">
                            {/* TAB 1: PROFILE */}
                            {activeTab === 'profile' && (
                                <AccountProfilePanel state={account} />
                            )}

                            {/* TAB 2: SECURITY */}
                            {activeTab === 'security' && (
                                <AccountSecurityPanel state={account} />
                            )}

                            {/* TAB 3: SIGN-IN ACTIVITY */}
                            {activeTab === 'activity' && (
                                <AccountActivityPanel state={account} />
                            )}
                        </div>
                    </div>
                </div>

                <AccountContactDialogs state={account} />

                <AccountRevokeDialogs state={account} />
            </LiveWorkspaceShell>
        </>
    );
}
