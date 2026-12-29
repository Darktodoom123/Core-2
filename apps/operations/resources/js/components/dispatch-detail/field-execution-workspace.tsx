import { router } from '@inertiajs/react';
import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Panel } from '@/components/ui';
import { WeatherSafetyTelemetry } from '@/components/weather/weather-safety-telemetry';
import { formatWhen } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    AssetCandidateViewModel,
    CandidatePageViewModel,
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import { ActivityLog } from './activity-log';
import { CompletionRecordPanel } from './completion-record-panel';
import { CrewCautions } from './crew-caution';
import { CurrentAssignments } from './current-assignments';
import { DeclinedCrewNotice } from './declined-crew';
import {
    executionNextStep,
    isRunning,
    isSilentlyLate,
} from './execution-next-step';
import {
    RecordedProgress,
    ReportedDelays,
    SiteEvidence,
} from './field-execution-workspace.parts';
import { HandoffEvidencePanel } from './handoff-evidence-panel';
import { MoreMenu } from './more-menu';
import type { MoreMenuItem } from './more-menu';
import { ReassignmentModal } from './reassignment-modal';
import { RentalCommercialControlBox } from './rental-commercial-control-box';

/** Opens the replacement dialog for an unreplaced decline on a running job. */
const REPLACE_CREW_HASH = '#replace-crew';

function SectionLink({
    href,
    children,
    className,
}: {
    href: string;
    children: ReactNode;
    className?: string;
}) {
    return (
        <a
            href={href}
            className={cn(
                'inline-flex min-h-7 items-center rounded px-1.5 text-ink-soft underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11',
                className,
            )}
        >
            {children}
        </a>
    );
}

export function FieldExecutionWorkspace({
    job,
    execution,
    capabilities,
    personnelCandidates,
    assetCandidates,
    personnelPage,
    assetPage,
    advicePrefill,
    cautions,
    moreItems = [],
    onSetPin,
    initialHash = '',
}: {
    job: DispatchDetailPageProps['job'];
    execution: NonNullable<DispatchDetailPageProps['execution']>;
    capabilities: DispatchDetailPageProps['capabilities'];
    personnelCandidates: PersonnelCandidateViewModel[];
    assetCandidates: AssetCandidateViewModel[];
    personnelPage?: CandidatePageViewModel<PersonnelCandidateViewModel>;
    assetPage?: CandidatePageViewModel<AssetCandidateViewModel>;
    advicePrefill?: DispatchDetailPageProps['advice_prefill'];
    /** About crew who have not accepted yet; sent until each of them does. */
    cautions?: DispatchDetailPageProps['activation']['warnings'];
    /** The page's secondary actions, such as "Cancel dispatch…". */
    moreItems?: MoreMenuItem[];
    /** Opens the site pin dialog; left out when this user cannot set it. */
    onSetPin?: () => void;
    /** `#replace-crew` opens the replacement dialog for the first decline. */
    initialHash?: string;
}) {
    const [refreshing, setRefreshing] = useState(false);
    const [refreshError, setRefreshError] = useState(false);
    const [reassignId, setReassignId] = useState<number | null>(null);
    const declined = job.declined_assignments ?? [];
    const canReplace = capabilities.reassign_resources && declined.length > 0;
    const [replaceId, setReplaceId] = useState<number | null>(() =>
        initialHash === REPLACE_CREW_HASH && canReplace
            ? declined[0].assignment_id
            : null,
    );
    const firstDeclinedId = canReplace ? declined[0].assignment_id : null;
    const replacing = declined.find(
        (person) => person.assignment_id === replaceId,
    );
    const running = isRunning(execution.status.value);
    const canReassignLate =
        capabilities.reassign_resources && isSilentlyLate(job, execution);
    const reassigning = job.personnel_assignments.find(
        (person) => person.id === reassignId,
    );
    const delays = execution.delays ?? [];
    const pin = execution.site.planned_coordinates;
    const hasHandover = Boolean(
        execution.handoff_evidence || execution.rental_control,
    );

    useEffect(() => {
        const openFromHash = () => {
            if (window.location.hash === REPLACE_CREW_HASH) {
                setReplaceId(firstDeclinedId);
            }
        };

        window.addEventListener('hashchange', openFromHash);

        return () => window.removeEventListener('hashchange', openFromHash);
    }, [firstDeclinedId]);

    const closeReplacement = () => {
        setReplaceId(null);

        if (window.location.hash === REPLACE_CREW_HASH) {
            window.history.replaceState(
                window.history.state,
                '',
                window.location.pathname + window.location.search,
            );
        }
    };

    const refresh = () => {
        setRefreshing(true);
        setRefreshError(false);
        router.reload({
            only: [
                'job',
                'execution',
                'activation',
                'capabilities',
                'progression',
                'personnel_candidates',
                'asset_candidates',
            ],
            onError: () => setRefreshError(true),
            onFinish: () => setRefreshing(false),
        });
    };

    return (
        <div className="space-y-4">
            <CrewCautions cautions={cautions} />
            {declined.length > 0 && (
                <DeclinedCrewNotice
                    declined={declined}
                    primary
                    onReplace={
                        canReplace
                            ? (person) => setReplaceId(person.assignment_id)
                            : undefined
                    }
                />
            )}
            {replacing && (
                <ReassignmentModal
                    job={job}
                    target={{
                        kind: 'personnel',
                        id: replacing.assignment_id,
                        name: replacing.name,
                        type: replacing.type,
                        declined: {
                            reason: replacing.reason,
                            responded_at: replacing.responded_at,
                        },
                    }}
                    personnelCandidates={personnelCandidates}
                    assetCandidates={assetCandidates}
                    personnelPage={personnelPage}
                    assetPage={assetPage}
                    onClose={closeReplacement}
                />
            )}

            {reassigning && (
                <ReassignmentModal
                    job={job}
                    target={{
                        kind: 'personnel',
                        id: reassigning.id,
                        name: reassigning.name,
                        type: reassigning.type,
                    }}
                    personnelCandidates={personnelCandidates}
                    assetCandidates={assetCandidates}
                    personnelPage={personnelPage}
                    assetPage={assetPage}
                    onClose={() => setReassignId(null)}
                />
            )}

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <nav
                    aria-label="Execution view sections"
                    className="flex flex-wrap items-center gap-x-3 text-sm"
                >
                    <SectionLink href="#field-execution">Next step</SectionLink>
                    {delays.length > 0 && (
                        <SectionLink
                            href="#reported-delays"
                            className="font-medium text-warning-strong hover:text-warning-strong"
                        >
                            Delays ({delays.length})
                        </SectionLink>
                    )}
                    <SectionLink href="#assignment-summary">
                        Resources
                    </SectionLink>
                    <SectionLink href="#site-evidence">Site</SectionLink>
                    {execution.completion_record && (
                        <SectionLink href="#completion-record">
                            Completion record
                        </SectionLink>
                    )}
                    {hasHandover && (
                        <SectionLink href="#handoff-evidence">
                            Evidence
                        </SectionLink>
                    )}
                </nav>
                <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                    <span className="text-xs text-ink-soft">
                        {execution.updated_at
                            ? `Record updated ${formatWhen(execution.updated_at)}`
                            : 'Update time not recorded'}
                    </span>
                    <Button
                        type="button"
                        variant="quiet"
                        size="sm"
                        onClick={refresh}
                        disabled={refreshing}
                        aria-busy={refreshing}
                    >
                        <RefreshCw
                            className={cn(
                                'size-3.5',
                                refreshing &&
                                    'animate-spin motion-reduce:animate-none',
                            )}
                            aria-hidden="true"
                        />
                        {refreshing ? 'Refreshing…' : 'Refresh record'}
                    </Button>
                    <MoreMenu items={moreItems} />
                </div>
            </div>

            {refreshError && (
                <div
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-sm text-warning-strong"
                    role="status"
                >
                    <span>
                        Refresh failed. Showing the last recorded execution
                        snapshot.
                    </span>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={refresh}
                    >
                        Try again
                    </Button>
                </div>
            )}

            <Panel
                id="field-execution"
                className="scroll-mt-24 px-4 py-3.5 sm:px-5"
            >
                <h2 className="text-xs font-semibold text-ink-soft">
                    {running ? 'What happens next' : 'Outcome'}
                </h2>
                <p className="mt-1 text-base leading-6 font-semibold break-words text-ink">
                    {executionNextStep(
                        job,
                        execution,
                        capabilities.reassign_resources,
                    )}
                </p>
                {canReassignLate && (
                    <div className="mt-2 flex flex-wrap gap-2">
                        {job.personnel_assignments.map((person) => (
                            <Button
                                key={person.id}
                                type="button"
                                variant="secondary"
                                size="md"
                                onClick={() => setReassignId(person.id)}
                            >
                                Reassign {person.name}
                            </Button>
                        ))}
                    </div>
                )}
            </Panel>
            <ReportedDelays delays={delays} running={running} />

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
                <div className="min-w-0 space-y-4">
                    <div id="assignment-summary" className="scroll-mt-24">
                        <CurrentAssignments
                            job={job}
                            capabilities={capabilities}
                            personnelCandidates={personnelCandidates}
                            assetCandidates={assetCandidates}
                            personnelPage={personnelPage}
                            assetPage={assetPage}
                            advicePrefill={advicePrefill}
                        />
                    </div>
                    <RecordedProgress job={job} execution={execution} />
                </div>
                <div className="min-w-0 space-y-4">
                    <SiteEvidence
                        execution={execution}
                        onSetPin={running ? onSetPin : undefined}
                    />
                    {running && pin && (
                        <WeatherSafetyTelemetry
                            variant="site"
                            latitude={pin.latitude}
                            longitude={pin.longitude}
                        />
                    )}
                </div>
            </div>

            <CompletionRecordPanel
                record={execution.completion_record}
                finished={execution.status.value === 'completed'}
                canViewReports={capabilities.view_reports ?? true}
            />
            {execution.handoff_evidence ? (
                <HandoffEvidencePanel
                    evidence={execution.handoff_evidence}
                    rentalControl={execution.rental_control ?? null}
                />
            ) : execution.rental_control ? (
                <Panel
                    id="handoff-evidence"
                    className="scroll-mt-24 overflow-hidden"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
                        <h2 className="font-semibold text-ink">
                            Handover and customer sign-off
                        </h2>
                        <span className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs text-ink-soft">
                            Awaiting field submission
                        </span>
                    </div>
                    <div className="space-y-4 p-4 text-sm text-ink-soft sm:p-5">
                        <p>
                            The operator has not sent the handover and sign-off
                            yet. If their phone is offline, it is sent when the
                            connection returns.
                        </p>
                        <RentalCommercialControlBox
                            control={execution.rental_control}
                            evidence={null}
                        />
                    </div>
                </Panel>
            ) : null}
            <ActivityLog activity={execution.activity} />
        </div>
    );
}
