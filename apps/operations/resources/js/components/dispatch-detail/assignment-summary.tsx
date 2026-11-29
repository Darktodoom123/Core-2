import { Link } from '@inertiajs/react';
import { AlertTriangle, CheckCircle2, RefreshCw, X } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import {
    Button,
    Modal,
    SectionCard,
    SectionCardBody,
    SectionCardHeader,
} from '@/components/ui';
import type {
    AssetCandidateViewModel,
    CandidatePageViewModel,
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import { CurrentAssignments } from './current-assignments';
import { describeNeeds } from './next-action';
import type { NextAction } from './next-action';
import type { useActivation } from './use-activation';

type Activation = Omit<
    ReturnType<typeof useActivation>,
    'dismiss' | 'blockers'
> & {
    dismiss?: () => void;
    blockers?: string[];
};

/** The page's one primary action, shared by the summary card and the phone bar. */
export function PrimaryAction({
    action,
    formId,
    saving,
    activation,
    onActivateRequest,
    className,
}: {
    action: NextAction;
    formId: string;
    saving: boolean;
    activation: Activation;
    onActivateRequest?: () => void;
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
                variant="primary"
                className={className}
                disabled={saving}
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
                disabled={!action.enabled || activation.processing}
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
        <Button type="button" variant="primary" className={className} disabled>
            {action.label}
        </Button>
    );
}

function Group({
    title,
    needs,
    children,
    empty,
}: {
    title: string;
    needs: string;
    children: ReactNode;
    empty: boolean;
}) {
    return (
        <div className="px-4 py-3">
            <p className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-semibold text-ink">{title}</span>
                <span className="text-xs text-ink-soft">needs {needs}</span>
            </p>
            {empty ? (
                <p className="mt-1 text-[0.8125rem] text-ink-soft">
                    Nothing selected
                </p>
            ) : (
                <div className="mt-1">{children}</div>
            )}
        </div>
    );
}

function SelectedRows({
    items,
    onRemove,
}: {
    items: Array<{ id: number; title: string; meta: string }>;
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
                        <span className="block truncate text-sm font-medium text-ink">
                            {item.title}
                        </span>
                        <span className="block truncate text-xs text-ink-soft">
                            {item.meta}
                        </span>
                    </span>
                    <span className="rounded-md bg-warning-soft px-1.5 py-0.5 text-xs font-semibold text-warning-strong">
                        Selected
                    </span>
                    <Button
                        type="button"
                        size="iconSm"
                        variant="quiet"
                        aria-label={`Remove ${item.title} from the selection`}
                        onClick={() => onRemove(item.id)}
                    >
                        <X className="size-4" aria-hidden="true" />
                    </Button>
                </li>
            ))}
        </ul>
    );
}

/**
 * Selected and saved crew and equipment, the remaining checks, and the page's
 * single primary action with the reason for its state.
 */
export function AssignmentSummary({
    job,
    capabilities,
    blockers,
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
}: {
    job: DispatchDetailPageProps['job'];
    capabilities: DispatchDetailPageProps['capabilities'];
    blockers: string[];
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
}) {
    const [activateModalOpen, setActivateModalOpen] = useState(false);
    const [blockersModalOpen, setBlockersModalOpen] = useState(false);
    const savedCount =
        job.personnel_assignments.length + job.asset_assignments.length;
    const shared = {
        job,
        capabilities,
        personnelCandidates,
        assetCandidates,
        personnelPage,
        assetPage,
        advicePrefill,
    };

    return (
        <SectionCard id="assignment-summary">
            <SectionCardHeader title="Assignment summary" />
            <SectionCardBody flush>
                <Group
                    title="Crew"
                    needs={describeNeeds(job, 'personnel')}
                    empty={
                        selectedPersonnel.length === 0 &&
                        job.personnel_assignments.length === 0
                    }
                >
                    <SelectedRows
                        items={selectedPersonnel.map((candidate) => ({
                            id: candidate.id,
                            title: candidate.name,
                            meta: candidate.assignment_label,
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
                    needs={describeNeeds(job, 'assets')}
                    empty={
                        selectedAssets.length === 0 &&
                        job.asset_assignments.length === 0
                    }
                >
                    <SelectedRows
                        items={selectedAssets.map((candidate) => ({
                            id: candidate.id,
                            title: candidate.code,
                            meta: candidate.name,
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
                {savedCount > 0 && blockers.length > 1 && (
                    <details className="group px-4 py-3">
                        <summary className="cursor-pointer text-[0.8125rem] font-semibold text-ink">
                            {blockers.length} checks before activation
                        </summary>
                        <ul className="mt-2 space-y-1 text-[0.8125rem] text-warning-strong">
                            {blockers.map((blocker) => (
                                <li key={blocker}>{blocker}</li>
                            ))}
                        </ul>
                    </details>
                )}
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
                        <PrimaryAction
                            action={action}
                            formId={formId}
                            saving={saving}
                            activation={activation}
                            onActivateRequest={() => setActivateModalOpen(true)}
                            className="w-full"
                        />
                    </div>
                    <p
                        className="text-[0.8125rem] leading-5 text-ink-soft"
                        data-next-action-reason
                    >
                        {action.reason}
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                        {action.fix && (
                            <Link
                                href={action.fix.href}
                                className="inline-flex text-xs font-semibold text-ink underline underline-offset-2 hover:no-underline"
                            >
                                {action.fix.label}
                            </Link>
                        )}
                        {blockers.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setBlockersModalOpen(true)}
                                className="inline-flex text-xs font-semibold text-warning-strong underline underline-offset-2 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                {`View blockers (${blockers.length})`}
                            </button>
                        )}
                    </div>
                </div>
            </SectionCardBody>

            {/* F34 · Activate dispatch confirmation modal (520px) */}
            <Modal
                open={activateModalOpen}
                onClose={() => setActivateModalOpen(false)}
                title={`Activate ${job.reference}?`}
                description={`${job.title} · ${job.status.label}`}
                size="sm"
                footer={
                    <div className="flex w-full justify-end gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            data-autofocus
                            onClick={() => setActivateModalOpen(false)}
                        >
                            Not now
                        </Button>
                        <Button
                            type="button"
                            variant="primary"
                            disabled={activation.processing}
                            onClick={() => {
                                setActivateModalOpen(false);
                                activation.activate();
                            }}
                        >
                            {activation.processing ? 'Activating…' : 'Activate'}
                        </Button>
                    </div>
                }
            >
                <div className="rounded-lg border border-line bg-surface-subtle p-4">
                    <p className="text-[11px] font-bold tracking-[0.06em] text-ink-soft uppercase">
                        When you activate
                    </p>
                    <ul className="mt-2.5 space-y-2 text-sm text-ink">
                        <li className="flex items-start gap-2">
                            <CheckCircle2
                                className="mt-0.5 size-4 shrink-0 text-success"
                                aria-hidden="true"
                            />
                            <span>
                                Rechecks assigned crew eligibility, required
                                inspections, permits, and blocking maintenance
                                orders.
                            </span>
                        </li>
                        <li className="flex items-start gap-2">
                            <CheckCircle2
                                className="mt-0.5 size-4 shrink-0 text-success"
                                aria-hidden="true"
                            />
                            <span>
                                Sets dispatch status to Dispatched and releases
                                the assignment to assigned field operators.
                            </span>
                        </li>
                        <li className="flex items-start gap-2">
                            <CheckCircle2
                                className="mt-0.5 size-4 shrink-0 text-success"
                                aria-hidden="true"
                            />
                            <span>
                                Records the activation decision in the dispatch
                                audit trail.
                            </span>
                        </li>
                    </ul>
                </div>
            </Modal>

            {/* F34b · Can't activate yet blockers modal (520px) */}
            <Modal
                open={blockersModalOpen}
                onClose={() => setBlockersModalOpen(false)}
                title={`Can't activate ${job.reference} yet`}
                description={`${job.title} · resolve the blockers below before dispatch`}
                size="sm"
                footer={
                    <div className="flex w-full items-center justify-between gap-2">
                        {action.fix ? (
                            <Link
                                href={action.fix.href}
                                onClick={() => setBlockersModalOpen(false)}
                                className="inline-flex text-xs font-semibold text-ink underline underline-offset-2 hover:no-underline"
                            >
                                {action.fix.label}
                            </Link>
                        ) : (
                            <span />
                        )}
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setBlockersModalOpen(false)}
                        >
                            Close
                        </Button>
                    </div>
                }
            >
                <div className="rounded-lg border border-warning/35 bg-warning-soft/60 p-4">
                    <p className="text-[11px] font-bold tracking-[0.06em] text-warning-strong uppercase">
                        Fix first
                    </p>
                    <ul className="mt-2.5 space-y-2 text-sm text-ink">
                        {blockers.map((blocker) => (
                            <li
                                key={blocker}
                                className="flex items-start gap-2"
                            >
                                <AlertTriangle
                                    className="mt-0.5 size-4 shrink-0 text-warning-strong"
                                    aria-hidden="true"
                                />
                                <span>{blocker}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            </Modal>
        </SectionCard>
    );
}
