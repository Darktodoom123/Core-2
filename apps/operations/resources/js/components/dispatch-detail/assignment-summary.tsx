import { RefreshCw, TriangleAlert, X } from 'lucide-react';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { CraneTypeNotStated } from '@/components/personnel/crane-type-confirmation';
import { CredentialLine } from '@/components/personnel/credential-line';
import {
    Button,
    SectionCard,
    SectionCardBody,
    SectionCardHeader,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import type {
    AssetCandidateViewModel,
    CandidatePageViewModel,
    DispatchCrewCaution,
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import type { CredentialLineViewModel } from '@/types/workspace-credential-line';
import { ActivateConfirmDialog } from './activation-dialogs';
import { CurrentAssignments } from './current-assignments';
import { toCredentialLine } from './dispatch-detail-helpers';
import { focusCardHeading } from './focus-targets';
import { firstOpenCheck } from './next-action';
import type { NextAction, ReadinessCheck } from './next-action';
import { ReadinessChecks } from './readiness-checks';
import { AlreadySavedNotice, StaleSaveAlert } from './stale-save-alert';
import type { useActivation } from './use-activation';

type Activation = Omit<
    ReturnType<typeof useActivation>,
    'dismiss' | 'blockers' | 'craneRefusal'
> & {
    dismiss?: () => void;
    blockers?: string[];
    craneRefusal?: ReturnType<typeof useActivation>['craneRefusal'];
};

/** The page's one primary action, shared by the summary card and the phone bar. */
export function PrimaryAction({
    action,
    formId,
    saving,
    stale = false,
    activation,
    onActivateRequest,
    describedBy,
    className,
}: {
    action: NextAction;
    formId: string;
    saving: boolean;
    /** The last save was refused: Refresh comes first. */
    stale?: boolean;
    activation: Activation;
    onActivateRequest?: () => void;
    /** The visible lines that say why the button is not available, or what to read first. */
    describedBy?: string;
    className?: string;
}) {
    if (action.kind === 'none' || action.label === null) {
        return null;
    }

    if (action.kind === 'save') {
        return (
            <Button
                type="submit"
                form={formId}
                data-primary-action={action.kind}
                variant="primary"
                className={className}
                disabled={saving || stale}
                aria-describedby={describedBy}
                aria-busy={saving}
            >
                {saving ? 'Saving assignment…' : action.label}
            </Button>
        );
    }

    if (action.kind === 'activate') {
        return (
            <Button
                type="button"
                variant="primary"
                className={className}
                data-primary-action={action.kind}
                locked={!action.enabled}
                disabled={activation.processing}
                aria-describedby={describedBy}
                aria-busy={activation.processing}
                onClick={() => {
                    if (onActivateRequest) {
                        onActivateRequest();
                    } else {
                        activation.activate();
                    }
                }}
            >
                {activation.processing ? 'Activating dispatch…' : action.label}
            </Button>
        );
    }

    return (
        <Button
            type="button"
            variant="primary"
            className={className}
            data-primary-action={action.kind}
            locked
            aria-describedby={describedBy}
        >
            {action.label}
        </Button>
    );
}

/** Hidden while empty; the count beside People and Equipment already says so. */
function Group({
    title,
    children,
    empty,
}: {
    title: string;
    children: ReactNode;
    empty: boolean;
}) {
    return (
        <div className={empty ? 'hidden' : 'px-4 py-3'}>
            <p className="text-sm font-semibold text-ink">{title}</p>
            <div className="mt-1">{children}</div>
        </div>
    );
}

const NOT_CHECKED = ' · Not checked again yet';

function SelectedRows({
    items,
    onRemove,
}: {
    items: Array<{
        id: number;
        title: string;
        meta: string;
        credential?: CredentialLineViewModel;
        craneCertificate?: { status: string } | null;
    }>;
    onRemove: (id: number) => void;
}) {
    if (items.length === 0) {
        return null;
    }

    return (
        <ul className="divide-y divide-line">
            {items.map((item) => (
                <li
                    key={item.id}
                    data-assignment-state="selected"
                    className="flex min-h-row items-center gap-2 py-1.5"
                >
                    <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium break-words text-ink">
                            {item.title}
                        </span>
                        <span className="block text-xs break-words text-ink-soft">
                            {item.meta}
                        </span>
                        {item.credential && (
                            <CredentialLine credential={item.credential} />
                        )}
                        <CraneTypeNotStated
                            certificate={item.craneCertificate}
                        />
                    </span>
                    <span className="rounded-md bg-warning-soft px-1.5 py-0.5 text-xs font-semibold text-warning-strong">
                        Selected
                    </span>
                    <Button
                        type="button"
                        size="iconSm"
                        variant="quiet"
                        aria-label={`Remove ${item.title} from the selection`}
                        onClick={() => {
                            onRemove(item.id);
                            // The row is about to go; carry on from the card.
                            focusCardHeading('assignment-summary');
                        }}
                    >
                        <X className="size-4" aria-hidden="true" />
                    </Button>
                </li>
            ))}
        </ul>
    );
}

/** The written requirements, kept in sight while crew and equipment are chosen. */
export function AskedFor({
    requirements,
    className,
}: {
    requirements: string[];
    className?: string;
}) {
    if (requirements.length === 0) {
        return null;
    }

    return (
        <p className={cn('text-sm break-words text-ink', className)}>
            <span className="font-semibold">Job asks for: </span>
            {requirements.join('; ')}
        </p>
    );
}

/**
 * What the job still needs, the page's single primary action beside it, and the
 * selected and saved crew and equipment.
 */
export function AssignmentSummary({
    job,
    capabilities,
    checks,
    action,
    activation,
    formId,
    saving,
    selectedPersonnel,
    selectedAssets,
    onRemovePersonnel,
    onRemoveAsset,
    personnelCandidates,
    assetCandidates,
    personnelPage,
    assetPage,
    advicePrefill,
    cautions,
    unchecked,
    staleSave,
    alreadySaved = [],
    onAddPlan,
    craneChecks,
}: {
    job: DispatchDetailPageProps['job'];
    capabilities: DispatchDetailPageProps['capabilities'];
    /** Crew, equipment and the checks before activation, in that order. */
    checks: ReadinessCheck[];
    action: NextAction;
    activation: Activation;
    formId: string;
    saving: boolean;
    selectedPersonnel: PersonnelCandidateViewModel[];
    selectedAssets: AssetCandidateViewModel[];
    onRemovePersonnel: (candidate: PersonnelCandidateViewModel) => void;
    onRemoveAsset: (candidate: AssetCandidateViewModel) => void;
    personnelCandidates: PersonnelCandidateViewModel[];
    assetCandidates: AssetCandidateViewModel[];
    personnelPage?: CandidatePageViewModel<PersonnelCandidateViewModel>;
    assetPage?: CandidatePageViewModel<AssetCandidateViewModel>;
    advicePrefill?: DispatchDetailPageProps['advice_prefill'];
    cautions?: DispatchCrewCaution[];
    /** Restored choices that no fresh list has shown again yet. */
    unchecked?: { personnel: number[]; assets: number[] };
    /** Set while the last save was refused; reloads the dispatch. */
    staleSave?: () => void;
    /** Names and codes saved on the dispatch, after a refused save was refreshed. */
    alreadySaved?: string[];
    /** Set while activation waits for the resource plan; opens its editor. */
    onAddPlan?: () => void;
    /** Ticks the save needs, read just above its button (BR-ASG-009). */
    craneChecks?: ReactNode;
}) {
    const [activateModalOpen, setActivateModalOpen] = useState(false);
    const checkIdPrefix = useId();
    const reasonId = useId();
    const openCheck = firstOpenCheck(checks);
    // A disabled button's reason is the first open check, printed just above it.
    const reasonInChecklist = !action.enabled && openCheck !== undefined;
    const actionDescription = reasonInChecklist
        ? `${checkIdPrefix}-${openCheck.id}`
        : [
              ...checks
                  .filter(({ notes, danger }) => notes || danger?.length)
                  .map(({ id }) => `${checkIdPrefix}-${id}`),
              reasonId,
          ].join(' ');
    const shared = {
        job,
        capabilities,
        personnelCandidates,
        assetCandidates,
        personnelPage,
        assetPage,
        advicePrefill,
    };

    const nothingToShowOnPhone =
        !activation.error &&
        !staleSave &&
        reasonInChecklist &&
        [
            selectedPersonnel,
            selectedAssets,
            job.personnel_assignments,
            job.asset_assignments,
        ].every((list) => list.length === 0);

    return (
        <SectionCard
            id="assignment-summary"
            className={nothingToShowOnPhone ? 'max-lg:hidden' : undefined}
        >
            <SectionCardHeader title="Assignment summary" />
            <SectionCardBody flush>
                <div className="space-y-2 px-4 py-3">
                    {activation.error && (
                        <div
                            role="alert"
                            className="rounded-lg border border-danger/40 bg-danger-soft p-3 text-sm text-danger"
                        >
                            <p className="font-semibold">
                                {activation.stale
                                    ? 'This dispatch changed. Refresh before activating.'
                                    : 'Activation was refused.'}
                            </p>
                            <p className="mt-1">{activation.error}</p>
                            {activation.stale && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    className="mt-2"
                                    onClick={activation.refresh}
                                >
                                    <RefreshCw
                                        className="size-4"
                                        aria-hidden="true"
                                    />
                                    Refresh
                                </Button>
                            )}
                        </div>
                    )}
                    <div className="hidden lg:block">
                        <AskedFor
                            requirements={job.requirements}
                            className="mb-3"
                        />
                        <ReadinessChecks
                            checks={checks}
                            stacked
                            idPrefix={checkIdPrefix}
                        />
                        {onAddPlan && (
                            <Button
                                type="button"
                                variant="secondary"
                                className="mt-3 w-full"
                                onClick={onAddPlan}
                            >
                                Add the resource plan
                            </Button>
                        )}
                        {staleSave && (
                            <StaleSaveAlert
                                onRefresh={staleSave}
                                className="mt-3"
                            />
                        )}
                        {!staleSave && alreadySaved.length > 0 && (
                            <AlreadySavedNotice
                                names={alreadySaved}
                                className="mt-3"
                            />
                        )}
                        {craneChecks && (
                            <div className="mt-3">{craneChecks}</div>
                        )}
                        <PrimaryAction
                            action={action}
                            formId={formId}
                            saving={saving}
                            stale={staleSave !== undefined}
                            activation={activation}
                            onActivateRequest={() => setActivateModalOpen(true)}
                            describedBy={actionDescription}
                            className="mt-3 w-full"
                        />
                    </div>
                    {!reasonInChecklist && (
                        <p
                            id={reasonId}
                            className={cn(
                                'text-[0.8125rem] leading-5',
                                // The phone bar shows the danger beside its button.
                                action.danger
                                    ? 'flex items-start gap-1.5 font-semibold text-danger-strong max-lg:hidden'
                                    : 'text-ink-soft',
                            )}
                            data-next-action-reason
                        >
                            {action.danger && (
                                <TriangleAlert
                                    className="mt-0.5 size-4 shrink-0"
                                    aria-hidden="true"
                                />
                            )}
                            <span>{action.reason}</span>
                        </p>
                    )}
                </div>
                <Group
                    title="Crew"
                    empty={
                        selectedPersonnel.length === 0 &&
                        job.personnel_assignments.length === 0
                    }
                >
                    <SelectedRows
                        items={selectedPersonnel.map((candidate) => ({
                            id: candidate.id,
                            title: candidate.name,
                            meta: `${candidate.assignment_label}${unchecked?.personnel.includes(candidate.id) ? NOT_CHECKED : ''}`,
                            credential: toCredentialLine(candidate.credential),
                            craneCertificate: candidate.crane_certificate,
                        }))}
                        onRemove={(id) => {
                            const candidate = selectedPersonnel.find(
                                (item) => item.id === id,
                            );

                            if (candidate) {
                                onRemovePersonnel(candidate);
                            }
                        }}
                    />
                    <CurrentAssignments {...shared} embedded="personnel" />
                </Group>
                <Group
                    title="Equipment"
                    empty={
                        selectedAssets.length === 0 &&
                        job.asset_assignments.length === 0
                    }
                >
                    <SelectedRows
                        items={selectedAssets.map((candidate) => ({
                            id: candidate.id,
                            title: candidate.code,
                            meta: `${candidate.name}${unchecked?.assets.includes(candidate.id) ? NOT_CHECKED : ''}`,
                        }))}
                        onRemove={(id) => {
                            const candidate = selectedAssets.find(
                                (item) => item.id === id,
                            );

                            if (candidate) {
                                onRemoveAsset(candidate);
                            }
                        }}
                    />
                    <CurrentAssignments {...shared} embedded="asset" />
                </Group>
            </SectionCardBody>

            <ActivateConfirmDialog
                open={activateModalOpen}
                job={job}
                cautions={cautions}
                refusal={activation.craneRefusal}
                processing={activation.processing}
                onClose={() => setActivateModalOpen(false)}
                onConfirm={(confirmations) =>
                    activation.activate({
                        confirmations,
                        onClose: () => setActivateModalOpen(false),
                    })
                }
            />
        </SectionCard>
    );
}
