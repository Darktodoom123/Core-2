import { useMemo } from 'react';
import {
    buildAttentionItems,
    subsystems,
    summarizeAccounts,
    summarizeCredentials,
} from '@/components/dashboards/admin/admin-dashboard-model';
import { AiGovernancePanel } from '@/components/dashboards/admin/ai-governance-panel';
import { RecentAuditPanel } from '@/components/dashboards/admin/recent-audit-panel';
import { SystemHealthPanel } from '@/components/dashboards/admin/system-health-panel';
import {
    useAiGovernance,
    useAuditSummary,
    useSystemHealth,
} from '@/components/dashboards/admin/use-admin-data';
import { isUnresolvedSos } from '@/components/dashboards/manager/manager-dashboard-model';
import { useNow } from '@/components/dashboards/manager/use-now';
import type {
    SosIncidentViewModel,
    WorkspaceSection,
    WorkspaceUserViewModel,
} from '@/types/workspace';
import { DoNowList } from './do-now-list';
import type { DoNowNavigate } from './do-now-list';
import { buildAdminDoNow } from './today-model';

const CLOCK_INTERVAL_MS = 15_000;
const EMPTY_USERS: WorkspaceUserViewModel[] = [];
const EMPTY_INCIDENTS: SosIncidentViewModel[] = [];

export interface AdminTodayProps {
    users?: WorkspaceUserViewModel[];
    activeSosIncidents?: SosIncidentViewModel[];
    availableSections: WorkspaceSection[];
    realtimeConnected?: boolean;
    onNavigate: DoNowNavigate;
}

/**
 * Today for the System Administrator (Penpot A01): the same "Do now" pattern,
 * fed by platform health, accounts missing credentials and AI spend, with
 * health, AI and recent audit activity beside it. SOS stays in the top strip.
 */
export function AdminToday({
    users = EMPTY_USERS,
    activeSosIncidents = EMPTY_INCIDENTS,
    availableSections,
    realtimeConnected = false,
    onNavigate,
}: AdminTodayProps) {
    const now = useNow(CLOCK_INTERVAL_MS);
    const can = (section: WorkspaceSection) =>
        availableSections.includes(section);

    const health = useSystemHealth();
    const governance = useAiGovernance(can('gpt-recommendations'));
    const audit = useAuditSummary(can('audit'));

    const accounts = useMemo(() => summarizeAccounts(users), [users]);
    const credentials = useMemo(() => summarizeCredentials(users), [users]);
    const attention = buildAttentionItems({
        health: health.data,
        healthError: health.error,
        credentials,
        accounts,
        ai: governance.data,
    });
    const doNow = buildAdminDoNow(attention);
    const accountScopeNote = accounts.partial
        ? `Account and credential checks cover the first ${accounts.total} accounts loaded on Today. Open Users & access to review all accounts.`
        : undefined;

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 px-4 pb-6 md:px-6 xl:h-[calc(100dvh-4.5rem)] xl:grid-cols-[minmax(0,1fr)_416px] xl:overflow-hidden">
            <div className="min-h-0 space-y-5 xl:overflow-y-auto">
                <DoNowList
                    items={doNow}
                    sosActive={activeSosIncidents.some(isUnresolvedSos)}
                    loadingNote={accountScopeNote}
                    onNavigate={onNavigate}
                />
                <SystemHealthPanel
                    health={health.data}
                    rows={subsystems(health.data, realtimeConnected)}
                    error={health.error}
                    loading={health.loading}
                    checkedAt={health.checkedAt}
                    onRefresh={health.reload}
                />
            </div>
            <div className="min-h-0 space-y-4 xl:overflow-y-auto">
                {can('gpt-recommendations') && (
                    <AiGovernancePanel
                        governance={governance}
                        canOpenAdvisory
                        onOpenAdvisory={() => onNavigate('gpt-recommendations')}
                    />
                )}
                {can('audit') && (
                    <RecentAuditPanel
                        audit={audit.data}
                        error={audit.error}
                        now={now}
                        canOpenAudit
                        onOpenAudit={() => onNavigate('audit')}
                        onRetry={audit.reload}
                    />
                )}
            </div>
        </div>
    );
}
