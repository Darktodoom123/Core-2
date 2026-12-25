import { usePage } from '@inertiajs/react';
import { ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { EmptyState } from '@/components/ui';
import { SectionCard, SegmentedTabs } from '@/components/ui/surface';
import type {
    WorkspaceCapabilities,
    WorkspaceUserViewModel,
} from '@/types/workspace';
import { PersonnelWorkspaceSection } from './personnel-workspace-section';
import { SosContactsSection } from './sos-contacts-section';
import { usersViewFromHref } from './user-management/account-helpers';
import { AccountManagementSection } from './user-management/account-management-section';
import type { UserAdminView } from './user-management/account-types';

export function UserManagementWorkspaceSection({
    users,
    capabilities,
}: {
    users: WorkspaceUserViewModel[];
    capabilities: WorkspaceCapabilities;
}) {
    const pageUrl = usePage().url;
    const canManage = capabilities.manage_users ?? false;
    const canConfigureSos = capabilities.configure_sos ?? false;
    const canViewAudit = capabilities.view_audit ?? false;
    const initialHref =
        typeof window !== 'undefined' ? window.location.href : pageUrl;
    const [activeView, setView] = useState<UserAdminView>(() =>
        usersViewFromHref(initialHref, canConfigureSos),
    );
    const lastPageUrlRef = useRef(pageUrl);

    useEffect(() => {
        if (pageUrl === lastPageUrlRef.current) {
            return;
        }

        lastPageUrlRef.current = pageUrl;
        setView(usersViewFromHref(pageUrl, canConfigureSos));
    }, [canConfigureSos, pageUrl]);

    useEffect(() => {
        if (typeof window === 'undefined') {
            return;
        }

        const handlePopState = () => {
            setView(usersViewFromHref(window.location.href, canConfigureSos));
        };

        window.addEventListener('popstate', handlePopState);

        return () => window.removeEventListener('popstate', handlePopState);
    }, [canConfigureSos]);

    // Keep the address in step so a reload or shared link opens the same tab.
    const setActiveView = (view: UserAdminView) => {
        setView(view);
        const url = new URL(window.location.href);

        if (view === 'accounts') {
            url.searchParams.delete('tab');
        } else {
            url.searchParams.set('tab', view);
        }

        window.history.replaceState(window.history.state, '', url);
    };

    const userAdminTabs: Array<{ value: UserAdminView; label: string }> = [
        { value: 'accounts', label: 'Accounts' },
        { value: 'credentials', label: 'Personnel credentials' },
        ...(canConfigureSos
            ? [{ value: 'sos-contacts' as const, label: 'SOS contacts' }]
            : []),
    ];

    return (
        <div>
            {canManage && (
                <div className="mx-auto max-w-[1600px] px-4 pt-1 pb-2 sm:px-5 lg:px-7">
                    <SegmentedTabs<UserAdminView>
                        label="User administration views"
                        value={activeView}
                        onChange={setActiveView}
                        idPrefix="users"
                        options={userAdminTabs}
                    />
                </div>
            )}
            <div className="mx-auto max-w-[1600px] p-4 sm:p-5 lg:p-7">
                {!canManage ? (
                    <SectionCard>
                        <EmptyState
                            icon={ShieldCheck}
                            title="User management is unavailable"
                            message="Your account does not have permission to manage users."
                            announce
                        />
                    </SectionCard>
                ) : (
                    <>
                        {activeView === 'accounts' ? (
                            <div
                                id="users-panel-accounts"
                                role="tabpanel"
                                aria-labelledby="users-tab-accounts"
                                tabIndex={0}
                            >
                                <AccountManagementSection
                                    canViewAudit={canViewAudit}
                                />
                            </div>
                        ) : activeView === 'credentials' ? (
                            <div
                                id="users-panel-credentials"
                                role="tabpanel"
                                aria-labelledby="users-tab-credentials"
                                tabIndex={0}
                            >
                                <PersonnelWorkspaceSection
                                    users={users}
                                    capabilities={capabilities}
                                    embedded
                                />
                            </div>
                        ) : canConfigureSos ? (
                            <div
                                id="users-panel-sos-contacts"
                                role="tabpanel"
                                aria-labelledby="users-tab-sos-contacts"
                                tabIndex={0}
                            >
                                <SosContactsSection />
                            </div>
                        ) : null}
                    </>
                )}
            </div>
        </div>
    );
}
