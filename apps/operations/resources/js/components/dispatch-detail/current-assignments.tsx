import { router } from '@inertiajs/react';
import { X } from 'lucide-react';
import React, { useState } from 'react';
import { CraneTypeNotStated } from '@/components/personnel/crane-type-confirmation';
import { CredentialLine } from '@/components/personnel/credential-line';
import { Button, DestructiveDialog, Panel } from '@/components/ui';
import { formatWhen, humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    AssetCandidateViewModel,
    CandidatePageViewModel,
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import { ResourceIcon, toCredentialLine } from './dispatch-detail-helpers';
import { ReassignmentModal } from './reassignment-modal';

export function CurrentAssignments({
    job,
    capabilities,
    hasPendingSelections = false,
    pendingSelectionCount = 0,
    personnelCandidates,
    assetCandidates,
    personnelPage,
    assetPage,
    onAssignResources,
    advicePrefill,
    embedded,
}: {
    job: DispatchDetailPageProps['job'];
    capabilities: DispatchDetailPageProps['capabilities'];
    hasPendingSelections?: boolean;
    pendingSelectionCount?: number;
    personnelCandidates: PersonnelCandidateViewModel[];
    assetCandidates: AssetCandidateViewModel[];
    personnelPage?: CandidatePageViewModel<PersonnelCandidateViewModel>;
    assetPage?: CandidatePageViewModel<AssetCandidateViewModel>;
    onAssignResources?: () => void;
    advicePrefill?: DispatchDetailPageProps['advice_prefill'];
    /**
     * Render only the saved rows of one kind, tagged "Saved", for the job
     * page's assignment summary card. Reassign and End work the same way.
     */
    embedded?: 'personnel' | 'asset';
}) {
    const assignmentCount =
        job.personnel_assignments.length + job.asset_assignments.length;
    // A finished job lists who and what did it; they are no longer held.
    const isFinished = job.status.value === 'completed';

    const [submittingId, setSubmittingId] = useState<number | null>(null);
    const [endTarget, setEndTarget] = useState<{
        kind: 'personnel' | 'asset';
        id: number;
        label: string;
    } | null>(null);
    const [reassignmentTarget, setReassignmentTarget] = useState<{
        kind: 'personnel' | 'asset';
        id: number;
        name: string;
        type: string;
    } | null>(null);
    const [dismissedAdvice, setDismissedAdvice] = useState<string | null>(null);
    const adviceKey = advicePrefill
        ? `${advicePrefill.advice_id}:${advicePrefill.option_id}`
        : null;
    const advisedAssignment =
        advicePrefill?.action === 'reassign' &&
        advicePrefill.replace_assignment_id !== null &&
        (embedded === undefined || advicePrefill.resource_kind === embedded)
            ? (advicePrefill.resource_kind === 'personnel'
                  ? job.personnel_assignments
                  : job.asset_assignments
              ).find(
                  (assignment) =>
                      assignment.id === advicePrefill.replace_assignment_id,
              )
            : undefined;
    const activeReassignmentTarget =
        reassignmentTarget ??
        (advisedAssignment && adviceKey !== dismissedAdvice && advicePrefill
            ? {
                  kind: advicePrefill.resource_kind,
                  id: advisedAssignment.id,
                  name: advisedAssignment.name,
                  type: advisedAssignment.type,
              }
            : null);

    const handleEndPersonnel = (assignmentId: number) => {
        const assignment = job.personnel_assignments.find(
            (item) => item.id === assignmentId,
        );

        setEndTarget({
            kind: 'personnel',
            id: assignmentId,
            label: assignment?.name ?? 'this personnel assignment',
        });
    };

    const handleEndAsset = (assignmentId: number) => {
        const assignment = job.asset_assignments.find(
            (item) => item.id === assignmentId,
        );

        setEndTarget({
            kind: 'asset',
            id: assignmentId,
            label: assignment?.code ?? 'this asset assignment',
        });
    };

    const confirmEndAssignment = () => {
        if (!endTarget || submittingId !== null) {
            return;
        }

        const target = endTarget;
        setSubmittingId(target.id);
        router.post(
            `/operations/dispatch-jobs/${job.id}/reassign`,
            target.kind === 'personnel'
                ? {
                      end_personnel_assignment_ids: [target.id],
                      version: job.version,
                  }
                : {
                      end_asset_assignment_ids: [target.id],
                      version: job.version,
                  },
            {
                preserveScroll: true,
                onSuccess: () => setEndTarget(null),
                onFinish: () => {
                    setSubmittingId(null);
                    setEndTarget(null);
                },
            },
        );
    };

    const reassignmentModal = (
        <>
            {activeReassignmentTarget && (
                <ReassignmentModal
                    job={job}
                    target={activeReassignmentTarget}
                    advicePrefill={advicePrefill}
                    personnelCandidates={
                        advicePrefill?.action === 'reassign' &&
                        advicePrefill.resource_kind === 'personnel' &&
                        !('code' in advicePrefill.candidate)
                            ? [
                                  advicePrefill.candidate,
                                  ...personnelCandidates.filter(
                                      (candidate) =>
                                          candidate.id !==
                                          advicePrefill.candidate.id,
                                  ),
                              ]
                            : personnelCandidates
                    }
                    assetCandidates={
                        advicePrefill?.action === 'reassign' &&
                        advicePrefill.resource_kind === 'asset' &&
                        'code' in advicePrefill.candidate
                            ? [
                                  advicePrefill.candidate,
                                  ...assetCandidates.filter(
                                      (candidate) =>
                                          candidate.id !==
                                          advicePrefill.candidate.id,
                                  ),
                              ]
                            : assetCandidates
                    }
                    personnelPage={personnelPage}
                    assetPage={assetPage}
                    onClose={() => {
                        setReassignmentTarget(null);
                        setDismissedAdvice(adviceKey);
                    }}
                />
            )}
            <DestructiveDialog
                open={endTarget !== null}
                onClose={() => {
                    if (submittingId === null) {
                        setEndTarget(null);
                    }
                }}
                title="End assignment?"
                consequence={
                    endTarget
                        ? `End ${endTarget.label} on this dispatch? Assignment history is preserved.`
                        : 'End this active assignment? Assignment history is preserved.'
                }
                safeLabel="Keep assignment"
                confirmLabel="End assignment"
                busy={submittingId !== null}
                onConfirm={confirmEndAssignment}
            />
        </>
    );

    if (embedded !== undefined) {
        const rows =
            embedded === 'personnel'
                ? job.personnel_assignments.map((assignment) => ({
                      id: assignment.id,
                      title: assignment.name,
                      meta: `${humanize(assignment.type)} · ${assignment.response_status.label}`,
                      credential:
                          assignment.credential &&
                          toCredentialLine(assignment.credential),
                      craneCertificate: assignment.crane_certificate,
                      target: {
                          kind: 'personnel' as const,
                          id: assignment.id,
                          name: assignment.name,
                          type: assignment.type,
                      },
                  }))
                : job.asset_assignments.map((assignment) => ({
                      id: assignment.id,
                      title: assignment.code,
                      meta: assignment.name || humanize(assignment.type),
                      credential: null,
                      craneCertificate: null,
                      target: {
                          kind: 'asset' as const,
                          id: assignment.id,
                          name: assignment.code,
                          type: assignment.type,
                      },
                  }));

        if (rows.length === 0) {
            return reassignmentModal || null;
        }

        return (
            <>
                <ul className="divide-y divide-line">
                    {rows.map((row) => {
                        const isSubmittingThis = submittingId === row.id;

                        return (
                            <li
                                key={`${embedded}-${row.id}`}
                                data-assignment-state="saved"
                                className="flex min-h-row flex-wrap items-center gap-x-2 gap-y-1 py-1.5"
                            >
                                {/* Wide enough that the buttons drop to the next line, not the words. */}
                                <span className="min-w-0 flex-1 basis-44">
                                    <span className="block text-sm font-medium break-words text-ink">
                                        {row.title}
                                    </span>
                                    <span className="block text-xs break-words text-ink-soft">
                                        {row.meta}
                                    </span>
                                    {row.credential && (
                                        <CredentialLine
                                            credential={row.credential}
                                        />
                                    )}
                                    <CraneTypeNotStated
                                        certificate={row.craneCertificate}
                                    />
                                </span>
                                <span className="rounded-md border border-line bg-surface-subtle px-1.5 py-0.5 text-xs font-semibold text-ink">
                                    Saved
                                </span>
                                {capabilities.reassign_resources && (
                                    <span className="flex items-center">
                                        <Button
                                            size="sm"
                                            variant="quiet"
                                            disabled={isSubmittingThis}
                                            onClick={() =>
                                                setReassignmentTarget(
                                                    row.target,
                                                )
                                            }
                                            aria-label={`Reassign ${row.title}`}
                                        >
                                            Reassign
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="quiet"
                                            disabled={isSubmittingThis}
                                            aria-busy={isSubmittingThis}
                                            aria-label={`End ${row.title}`}
                                            onClick={() =>
                                                embedded === 'personnel'
                                                    ? handleEndPersonnel(row.id)
                                                    : handleEndAsset(row.id)
                                            }
                                        >
                                            End
                                        </Button>
                                    </span>
                                )}
                            </li>
                        );
                    })}
                </ul>
                {reassignmentModal}
            </>
        );
    }

    return (
        <Panel className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                <div className="min-w-0">
                    <h2 className="font-semibold">
                        {isFinished
                            ? 'Crew and units on this job'
                            : 'Crew and equipment'}
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-soft">
                        {isFinished
                            ? assignmentCount > 0 &&
                              'As recorded when the job ended.'
                            : assignmentCount > 0
                              ? assignmentCount +
                                ' active resource' +
                                (assignmentCount === 1 ? '' : 's')
                              : hasPendingSelections
                                ? pendingSelectionCount +
                                  ' selected but not saved'
                                : capabilities.assign_resources
                                  ? 'No saved resources yet'
                                  : 'No active resources assigned'}
                    </p>
                </div>
                {capabilities.assign_resources && onAssignResources && (
                    <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={onAssignResources}
                    >
                        Assign resources
                    </Button>
                )}
            </div>
            {assignmentCount === 0 ? (
                <p className="px-4 py-3 text-sm text-ink-soft">
                    {isFinished
                        ? 'No crew or units are recorded for this job.'
                        : hasPendingSelections
                          ? 'Save your selection to assign these resources.'
                          : capabilities.assign_resources
                            ? 'Choose eligible people and equipment, then save your selection.'
                            : 'No active personnel or equipment is recorded for this dispatch.'}
                </p>
            ) : (
                <div className="divide-y divide-line">
                    {job.personnel_assignments.length > 0 && (
                        <p className="border-b border-line bg-surface-subtle/50 px-4 py-1.5 text-xs font-semibold text-ink-soft">
                            Crew
                        </p>
                    )}
                    <ul>
                        {job.personnel_assignments.map((assignment) => {
                            const isSubmittingThis =
                                submittingId === assignment.id;

                            return (
                                <li
                                    key={`personnel-${assignment.id}`}
                                    className="space-y-3 px-4 py-3"
                                >
                                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                                        <div className="flex min-w-0 items-start gap-3 sm:flex-1">
                                            <ResourceIcon icon="personnel" />
                                            <div className="min-w-0 flex-1">
                                                <p className="text-sm font-medium break-words">
                                                    {assignment.name}
                                                </p>
                                                <p className="mt-0.5 text-xs text-ink-soft">
                                                    {humanize(assignment.type)}{' '}
                                                    ·{' '}
                                                    <span
                                                        className={cn(
                                                            assignment
                                                                .response_status
                                                                .value ===
                                                                'accepted' &&
                                                                'font-medium text-success-strong',
                                                            assignment
                                                                .response_status
                                                                .value ===
                                                                'rejected' &&
                                                                'font-medium text-danger',
                                                            assignment
                                                                .response_status
                                                                .value ===
                                                                'pending' &&
                                                                'text-ink-soft',
                                                        )}
                                                    >
                                                        {
                                                            assignment
                                                                .response_status
                                                                .label
                                                        }
                                                    </span>
                                                    {assignment.responded_at &&
                                                        ` ${formatWhen(assignment.responded_at)}`}
                                                </p>
                                                {assignment.credential && (
                                                    <p className="mt-1">
                                                        <CredentialLine
                                                            credential={toCredentialLine(
                                                                assignment.credential,
                                                            )}
                                                        />
                                                    </p>
                                                )}
                                                <CraneTypeNotStated
                                                    certificate={
                                                        assignment.crane_certificate
                                                    }
                                                />
                                                {assignment.response_reason && (
                                                    <p className="mt-1 text-xs text-ink-soft italic">
                                                        Reason:{' '}
                                                        {
                                                            assignment.response_reason
                                                        }
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
                                            {capabilities?.reassign_resources && (
                                                <div className="flex items-center gap-1">
                                                    <Button
                                                        size="sm"
                                                        variant="secondary"
                                                        disabled={
                                                            isSubmittingThis
                                                        }
                                                        onClick={() =>
                                                            setReassignmentTarget(
                                                                {
                                                                    kind: 'personnel',
                                                                    id: assignment.id,
                                                                    name: assignment.name,
                                                                    type: assignment.type,
                                                                },
                                                            )
                                                        }
                                                    >
                                                        Reassign
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="quiet"
                                                        disabled={
                                                            isSubmittingThis
                                                        }
                                                        aria-busy={
                                                            isSubmittingThis
                                                        }
                                                        onClick={() =>
                                                            handleEndPersonnel(
                                                                assignment.id,
                                                            )
                                                        }
                                                    >
                                                        <X className="h-3.5 w-3.5 text-danger" />
                                                        End
                                                    </Button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                    {job.asset_assignments.length > 0 && (
                        <p className="border-b border-line bg-surface-subtle/50 px-4 py-1.5 text-xs font-semibold text-ink-soft">
                            Equipment
                        </p>
                    )}
                    <ul>
                        {job.asset_assignments.map((assignment) => {
                            const isSubmittingThis =
                                submittingId === assignment.id;

                            return (
                                <li
                                    key={`asset-${assignment.id}`}
                                    className="flex items-center justify-between gap-3 px-4 py-3"
                                >
                                    <div className="flex min-w-0 items-start gap-3">
                                        <ResourceIcon icon="asset" />
                                        <div className="min-w-0">
                                            <p className="text-sm font-medium break-words">
                                                {assignment.code}
                                            </p>
                                            <p className="mt-0.5 text-xs break-words text-ink-soft">
                                                {assignment.name ||
                                                    humanize(assignment.type)}
                                            </p>
                                            {(assignment.subtype ||
                                                assignment.capacity) && (
                                                <p className="mt-0.5 text-xs text-ink-soft">
                                                    {[
                                                        assignment.subtype,
                                                        assignment.capacity &&
                                                            `${assignment.capacity} capacity`,
                                                    ]
                                                        .filter(Boolean)
                                                        .join(' · ')}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                    {capabilities?.reassign_resources && (
                                        <div className="flex items-center gap-1">
                                            <Button
                                                size="sm"
                                                variant="secondary"
                                                disabled={isSubmittingThis}
                                                onClick={() =>
                                                    setReassignmentTarget({
                                                        kind: 'asset',
                                                        id: assignment.id,
                                                        name: assignment.code,
                                                        type: assignment.type,
                                                    })
                                                }
                                            >
                                                Reassign
                                            </Button>
                                            <Button
                                                size="sm"
                                                variant="quiet"
                                                disabled={isSubmittingThis}
                                                aria-busy={isSubmittingThis}
                                                onClick={() =>
                                                    handleEndAsset(
                                                        assignment.id,
                                                    )
                                                }
                                            >
                                                <X className="h-3.5 w-3.5 text-danger" />
                                                End
                                            </Button>
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}

            {reassignmentModal}
        </Panel>
    );
}
