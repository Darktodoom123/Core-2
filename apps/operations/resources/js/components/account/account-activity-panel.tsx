import { Link } from '@inertiajs/react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { ActivityEventIcon, DeviceIcon, LocationBadge } from './account-icons';
import type { AccountSettingsState } from './use-account-settings';

export function AccountActivityPanel({
    state,
}: {
    state: AccountSettingsState;
}) {
    const {
        sessions,
        recent_activity,
        setRevokeOthersModalOpen,
        revokeOthersForm,
        revokingSessionId,
        setSessionToRevoke,
        getTabUrl,
        currentSession,
        otherSessions,
    } = state;

    return (
        <div
            id="panel-activity"
            role="tabpanel"
            tabIndex={0}
            aria-labelledby="tab-activity"
            className="space-y-6 focus:outline-none"
        >
            <div className="border-b border-line pb-3">
                <h3 className="text-base font-semibold text-ink sm:text-lg">
                    Sign-in Activity
                </h3>
                <p className="mt-0.5 text-xs text-ink-soft">
                    Active sessions and security activity log.
                </p>
            </div>

            {/* Sessions Card */}
            <div className="rounded-xl border border-line bg-surface">
                <div className="flex flex-col gap-2 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h4 className="text-sm font-semibold text-ink">
                            Where you’re signed in
                        </h4>
                        <p className="mt-0.5 text-xs text-ink-soft">
                            Browsers and phones signed in to your account.
                        </p>
                    </div>

                    {currentSession && otherSessions.length === 0 && (
                        <p className="text-xs text-ink-soft">
                            You are only signed in here.
                        </p>
                    )}

                    {otherSessions.length > 0 && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                revokeOthersForm.reset();
                                revokeOthersForm.clearErrors();
                                setRevokeOthersModalOpen(true);
                            }}
                            className="self-start sm:self-auto"
                        >
                            Sign out other sessions
                        </Button>
                    )}
                </div>

                <div className="divide-y divide-line">
                    {/* Current Session */}
                    {currentSession && (
                        <div className="flex items-start justify-between gap-4 px-5 py-4">
                            <div className="flex items-start gap-3.5">
                                <div className="mt-0.5 text-ink-soft">
                                    <DeviceIcon
                                        deviceType={currentSession.device_type}
                                        className="h-5 w-5"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-sm font-medium text-ink">
                                            {currentSession.device_label}
                                        </span>
                                        <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-ink-soft">
                                            This device
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                                        <span className="font-mono text-xs">
                                            {currentSession.ip_address}
                                        </span>
                                        <span>·</span>
                                        <LocationBadge
                                            location={currentSession.location}
                                            ip={currentSession.ip_address}
                                        />
                                        <span>·</span>
                                        <span className="text-ink-soft">
                                            Active now
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {sessions.length === 0 && (
                        <div className="p-6 text-center text-xs text-ink-soft">
                            No active sessions recorded.
                        </div>
                    )}

                    {/* Other Sessions */}
                    {otherSessions.map((session) => (
                        <div
                            key={session.id}
                            data-testid={`session-${session.id}`}
                            className="flex items-center justify-between gap-4 px-5 py-3.5"
                        >
                            <div className="flex min-w-0 items-start gap-3.5">
                                <div className="mt-0.5 text-ink-soft">
                                    <DeviceIcon
                                        deviceType={session.device_type}
                                        className="h-5 w-5"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <span className="text-sm font-medium text-ink">
                                        {session.device_label}
                                    </span>
                                    {session.is_phone ? (
                                        <p className="text-xs text-ink-soft">
                                            Field app ·{' '}
                                            {session.last_active_human}
                                        </p>
                                    ) : (
                                        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                                            <span className="font-mono text-xs">
                                                {session.ip_address}
                                            </span>
                                            <span>·</span>
                                            <LocationBadge
                                                location={session.location}
                                                ip={session.ip_address}
                                            />
                                            <span>·</span>
                                            <span>
                                                {session.last_active_human}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <Button
                                type="button"
                                variant="dangerOutline"
                                size="sm"
                                disabled={revokingSessionId === session.id}
                                onClick={() => setSessionToRevoke(session)}
                            >
                                {revokingSessionId === session.id ? (
                                    <>
                                        <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                                        Revoking…
                                    </>
                                ) : (
                                    'Revoke'
                                )}
                            </Button>
                        </div>
                    ))}
                </div>
            </div>

            {/* Recent Activity */}
            <div className="rounded-xl border border-line bg-surface">
                <div className="border-b border-line px-5 py-4">
                    <h4 className="text-sm font-semibold text-ink">
                        Recent activity
                    </h4>
                    <p className="mt-0.5 text-xs text-ink-soft">
                        Log of recent sign-ins, security changes, and account
                        activity.
                    </p>
                </div>
                <div className="overflow-x-auto">
                    <table
                        aria-label="Recent activity"
                        className="w-full text-left text-xs"
                    >
                        <thead className="border-b border-line bg-surface text-[11px] font-semibold tracking-[0.06em] text-ink-soft uppercase">
                            <tr>
                                <th className="px-5 py-2.5">Event</th>
                                <th className="px-5 py-2.5">Outcome</th>
                                <th className="px-5 py-2.5">Device & IP</th>
                                <th className="px-5 py-2.5">Location</th>
                                <th className="px-5 py-2.5">Date & Time</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                            {recent_activity.data.map((event) => {
                                const isSuccess =
                                    event.outcome.toLowerCase() === 'success';

                                return (
                                    <tr
                                        key={event.id}
                                        className="transition-colors hover:bg-surface-subtle/50"
                                    >
                                        <td className="px-5 py-3 font-medium text-ink">
                                            <div className="flex items-center gap-2">
                                                <ActivityEventIcon
                                                    action={event.action}
                                                    className="h-3.5 w-3.5 shrink-0 text-ink-soft"
                                                />
                                                <span>{event.event_label}</span>
                                            </div>
                                        </td>
                                        <td className="px-5 py-3">
                                            <span
                                                className={cn(
                                                    'inline-flex items-center gap-1.5 text-xs font-medium',
                                                    isSuccess
                                                        ? 'text-ink-soft'
                                                        : 'text-danger-strong',
                                                )}
                                            >
                                                {!isSuccess && (
                                                    <span
                                                        className="h-1.5 w-1.5 rounded-full bg-danger"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                <span className="capitalize">
                                                    {event.outcome}
                                                </span>
                                            </span>
                                        </td>
                                        <td className="px-5 py-3 text-ink-soft">
                                            <div>
                                                <span className="block text-ink">
                                                    {event.device_label}
                                                </span>
                                                <span className="font-mono text-[11px] text-ink-soft">
                                                    {event.ip_address}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="px-5 py-3">
                                            <LocationBadge
                                                location={event.location}
                                                ip={event.ip_address}
                                            />
                                        </td>
                                        <td className="px-5 py-3 whitespace-nowrap text-ink-soft">
                                            <div>
                                                <span className="block text-ink">
                                                    {event.occurred_at_human}
                                                </span>
                                                <span className="text-[11px] text-ink-soft">
                                                    {event.occurred_at
                                                        ? formatDateTime(
                                                              event.occurred_at,
                                                          )
                                                        : ''}
                                                </span>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}

                            {recent_activity.data.length === 0 && (
                                <tr>
                                    <td
                                        colSpan={5}
                                        className="p-6 text-center text-xs text-ink-soft"
                                    >
                                        No security activity events recorded
                                        yet.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {recent_activity.last_page > 1 && (
                    <div className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-ink-soft">
                        <span>
                            Page {recent_activity.current_page} of{' '}
                            {recent_activity.last_page} ({recent_activity.total}{' '}
                            events)
                        </span>
                        <div className="flex items-center gap-1.5">
                            {recent_activity.prev_page_url ? (
                                <Link
                                    href={getTabUrl(
                                        recent_activity.prev_page_url,
                                    )!}
                                    preserveScroll
                                    className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-subtle"
                                >
                                    Previous
                                </Link>
                            ) : (
                                <span className="cursor-not-allowed rounded-md border border-line bg-surface-subtle px-2.5 py-1 text-xs text-ink-soft/40">
                                    Previous
                                </span>
                            )}

                            {recent_activity.next_page_url ? (
                                <Link
                                    href={getTabUrl(
                                        recent_activity.next_page_url,
                                    )!}
                                    preserveScroll
                                    className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-subtle"
                                >
                                    Next
                                </Link>
                            ) : (
                                <span className="cursor-not-allowed rounded-md border border-line bg-surface-subtle px-2.5 py-1 text-xs text-ink-soft/40">
                                    Next
                                </span>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
