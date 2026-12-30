import { useForm } from '@inertiajs/react';
import { ClipboardCheck, Wrench } from 'lucide-react';
import type { FormEvent } from 'react';
import React, { useRef, useState } from 'react';
import { Button, InlineNotice, Modal } from '@/components/ui';
import { classifyFleetAsset } from '@/components/workspace/fleet/fleet-asset-classification';
import {
    checklistToSend,
    passedProblem,
    untickedChecklist,
} from '@/components/workspace/fleet/fleet-checklist';
import type { ChecklistTicks } from '@/components/workspace/fleet/fleet-checklist';
import { FleetChecklistFields } from '@/components/workspace/fleet/fleet-checklist-fields';
import { FleetChecklistSummary } from '@/components/workspace/fleet/fleet-checklist-summary';
import {
    FleetEmptyState,
    FleetPill,
    FleetSectionHeader,
} from '@/components/workspace/fleet/fleet-detail-primitives';
import type { FleetPillTone } from '@/components/workspace/fleet/fleet-detail-primitives';
import { FLEET_SAVE_PROPS } from '@/components/workspace/fleet/fleet-helpers';
import { FleetInput } from '@/components/workspace/fleet/fleet-input';
import { FleetTowerShiftLogs } from '@/components/workspace/fleet/fleet-tower-shift-logs';
import { formatDateTime, humanize } from '@/lib/formatters';
import type {
    AssetViewModel,
    InspectionResultValue,
    InspectionTypeValue,
} from '@/types/workspace';

export interface FleetInspectionsSectionProps {
    asset: AssetViewModel;
    canInspect: boolean;
    /** Each new value opens the record form, for example from a blocker. */
    openFormRequest?: number;
    /** The type the next step calls for; the result is never assumed. */
    openFormType?: InspectionTypeValue;
    /** True while the Inspections tab is the one shown. */
    isActive?: boolean;
    /** Runs once an inspection is saved. */
    onSaved?: () => void;
}

interface InspectionForm {
    type: InspectionTypeValue | '';
    result: InspectionResultValue | '';
    checklist: ChecklistTicks;
    findings: string;
}

function blankInspection(): InspectionForm {
    return {
        type: '',
        result: '',
        checklist: untickedChecklist(),
        findings: '',
    };
}

function workshopResultPill(result: string) {
    const tone: FleetPillTone =
        result === 'passed'
            ? 'success'
            : result === 'conditional'
              ? 'warning'
              : 'danger';

    return (
        <FleetPill tone={tone} dot>
            {{ passed: 'Passed', conditional: 'Conditional', failed: 'Failed' }[
                result
            ] ?? humanize(result)}
        </FleetPill>
    );
}

function recordCountLabel(count: number): string {
    return `${count} ${count === 1 ? 'record' : 'records'}`;
}

export function FleetInspectionsSection({
    asset,
    canInspect,
    openFormRequest = 0,
    openFormType,
    isActive = false,
    onSaved,
}: FleetInspectionsSectionProps) {
    const [showForm, setShowForm] = useState(openFormRequest > 0);
    const checklistRef = useRef<HTMLFieldSetElement>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [handledFormRequest, setHandledFormRequest] =
        useState(openFormRequest);

    const form = useForm<InspectionForm>(blankInspection());
    const repairedOrders =
        form.data.type === 'post_repair'
            ? (asset.repaired_blocking_orders ?? [])
            : [];
    const checklist = checklistToSend(form.data.checklist, repairedOrders);

    if (openFormRequest !== handledFormRequest) {
        setHandledFormRequest(openFormRequest);

        if (openFormRequest > 0) {
            setSuccessMessage(null);
            setShowForm(true);

            if (openFormType) {
                form.setData('type', openFormType);
            }
        }
    }

    const submit = (e: FormEvent) => {
        e.preventDefault();

        if (!form.data.type) {
            form.setError('type', 'Choose an inspection type.');

            return;
        }

        if (!form.data.result) {
            form.setError('result', 'Choose the inspection result.');

            return;
        }

        const problem =
            form.data.result === 'passed' ? passedProblem(checklist) : null;

        if (problem) {
            form.setError('checklist', problem);
            checklistRef.current?.focus();

            return;
        }

        form.transform((data) => ({ ...data, checklist }));
        form.post(`/operations/assets/${asset.id}/inspections`, {
            only: FLEET_SAVE_PROPS,
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                setShowForm(false);
                form.setData(blankInspection());
                setSuccessMessage('Inspection record saved.');
                onSaved?.();
            },
            onError: (errors) => {
                if (errors.checklist) {
                    checklistRef.current?.focus();
                }
            },
        });
    };

    const workshopInspectionCount = asset.inspections_count ?? null;
    const latestWorkshopInspection = [...asset.inspections].sort((a, b) => {
        const aTime = a.completed_at ? Date.parse(a.completed_at) : 0;
        const bTime = b.completed_at ? Date.parse(b.completed_at) : 0;

        return bTime - aTime || b.id - a.id;
    })[0];

    const hasWorkshopInspections =
        (workshopInspectionCount ?? 0) > 0 || asset.inspections.length > 0;

    const openInspectionDialog = () => {
        setSuccessMessage(null);
        form.clearErrors();
        setShowForm(true);
    };

    const closeInspectionDialog = () => {
        setShowForm(false);
    };

    return (
        <div className="space-y-6">
            <FleetSectionHeader
                title="Workshop inspections"
                description="Review workshop, safety, and post-repair verification checks for this asset."
                action={
                    canInspect && (
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={openInspectionDialog}
                            className="shrink-0"
                        >
                            <ClipboardCheck
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            Record workshop inspection
                        </Button>
                    )
                }
            />

            {successMessage && (
                <InlineNotice tone="success" title={successMessage} />
            )}

            <section
                aria-label="Workshop inspection status overview"
                className="rounded-xl border border-line bg-surface p-4 sm:p-5"
            >
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                        Latest workshop inspection
                    </h4>
                    <span className="text-xs font-semibold text-ink-soft tabular-nums">
                        {workshopInspectionCount === null
                            ? 'Total unavailable'
                            : `${workshopInspectionCount} total records`}
                    </span>
                </div>
                <div className="mt-3">
                    {latestWorkshopInspection ? (
                        workshopResultPill(latestWorkshopInspection.result)
                    ) : (
                        <p className="text-sm font-semibold text-ink">
                            No workshop inspection recorded
                        </p>
                    )}
                    <p className="mt-1 text-xs text-ink-soft">
                        {latestWorkshopInspection
                            ? `Completed ${formatDateTime(latestWorkshopInspection.completed_at, 'date not recorded')}`
                            : 'Record one after maintenance or safety work'}
                    </p>
                </div>
            </section>

            <Modal
                open={showForm && canInspect}
                onClose={closeInspectionDialog}
                title="Record workshop inspection"
                description={`${asset.code} · ${asset.name}`}
                size="sm"
                closeOnBackdrop={false}
                contentClassName="p-5 sm:p-6 overscroll-contain"
                footer={
                    <div className="flex w-full flex-col gap-3">
                        <p className="text-xs leading-5 text-ink-soft">
                            Your unfinished entries remain if you close this
                            dialog.
                        </p>
                        <div className="flex flex-col-reverse justify-end gap-2 sm:flex-row">
                            <Button
                                variant="secondary"
                                onClick={closeInspectionDialog}
                                aria-label="Close inspection dialog"
                                className="whitespace-nowrap"
                            >
                                Close
                            </Button>
                            <Button
                                type="submit"
                                form={`inspection-form-${asset.id}`}
                                variant="primary"
                                className="whitespace-nowrap"
                                disabled={
                                    form.processing ||
                                    !form.data.type ||
                                    !form.data.result
                                }
                            >
                                {form.processing
                                    ? 'Submitting…'
                                    : 'Save inspection record'}
                            </Button>
                        </div>
                    </div>
                }
            >
                <form
                    id={`inspection-form-${asset.id}`}
                    onSubmit={submit}
                    className="space-y-5"
                    noValidate
                >
                    <div>
                        <h3 className="text-base font-semibold text-ink">
                            Workshop / Post-Repair Verification
                        </h3>
                        <p className="mt-1 text-sm leading-5 text-ink-soft">
                            Record the inspection that supports a maintenance
                            release or an equipment readiness decision.
                        </p>
                    </div>

                    <div
                        role="note"
                        className="rounded-lg bg-surface-subtle p-3.5 text-xs leading-5 text-ink-soft"
                    >
                        Choose both an inspection type and a result. The result
                        is never assumed, and a non-passing result can affect
                        dispatchability.
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <label
                            htmlFor={`inspection-type-${asset.id}`}
                            className="text-sm font-medium text-ink"
                        >
                            Inspection type
                            <select
                                id={`inspection-type-${asset.id}`}
                                value={form.data.type}
                                data-autofocus
                                onChange={(e) => {
                                    form.clearErrors('type', 'checklist');
                                    form.setData(
                                        'type',
                                        e.target.value as
                                            InspectionTypeValue | '',
                                    );
                                }}
                                aria-invalid={Boolean(form.errors.type)}
                                className="mt-1 h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink transition-colors focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            >
                                <option value="">Select inspection type</option>
                                <option value="post_repair">
                                    Post-repair verification
                                </option>
                                <option value="maintenance">Maintenance</option>
                                <option value="safety">Safety</option>
                            </select>
                            {form.errors.type && (
                                <p
                                    role="alert"
                                    className="mt-1 text-xs text-danger"
                                >
                                    {form.errors.type}
                                </p>
                            )}
                        </label>
                        <label
                            htmlFor={`inspection-result-${asset.id}`}
                            className="text-sm font-medium text-ink"
                        >
                            Result *
                            <select
                                id={`inspection-result-${asset.id}`}
                                value={form.data.result}
                                onChange={(e) => {
                                    form.clearErrors('result', 'checklist');
                                    form.setData(
                                        'result',
                                        e.target.value as
                                            InspectionResultValue | '',
                                    );
                                }}
                                aria-invalid={Boolean(form.errors.result)}
                                className="mt-1 h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink transition-colors focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            >
                                <option value="">Select result</option>
                                <option value="passed">Passed</option>
                                <option value="failed">
                                    Failed (Moves to Under Inspection)
                                </option>
                                <option value="conditional">
                                    Conditional (Moves to Under Inspection)
                                </option>
                            </select>
                            {form.errors.result && (
                                <p
                                    role="alert"
                                    className="mt-1 text-xs text-danger"
                                >
                                    {form.errors.result}
                                </p>
                            )}
                        </label>
                    </div>

                    <FleetChecklistFields
                        groupRef={checklistRef}
                        ticks={checklist}
                        repairedOrders={repairedOrders}
                        error={form.errors.checklist}
                        onChange={(ticks) => {
                            form.clearErrors('checklist');
                            form.setData('checklist', ticks);
                        }}
                    />

                    <FleetInput
                        label="Findings / Remarks"
                        value={form.data.findings}
                        error={form.errors.findings}
                        onChange={(v) => form.setData('findings', v)}
                    />
                </form>
            </Modal>

            {!hasWorkshopInspections ? (
                <FleetEmptyState
                    icon={ClipboardCheck}
                    title="No inspections recorded for this asset yet."
                    description="Workshop, safety, and post-repair verification audits will appear here after they are recorded."
                />
            ) : (
                <section
                    aria-labelledby={`asset-workshop-heading-${asset.id}`}
                    className="space-y-3"
                >
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Wrench
                                className="h-4 w-4 text-ink-soft"
                                aria-hidden="true"
                            />
                            <h4
                                id={`asset-workshop-heading-${asset.id}`}
                                className="text-sm font-semibold text-ink"
                            >
                                Workshop &amp; Safety Audits
                            </h4>
                        </div>
                        <span className="text-xs font-semibold text-ink-soft tabular-nums">
                            {workshopInspectionCount === null
                                ? 'Total unavailable'
                                : recordCountLabel(workshopInspectionCount)}
                        </span>
                    </div>
                    <p className="text-xs leading-5 text-ink-soft">
                        Workshop, safety, and post-repair verification records
                        used by the readiness workflow.
                    </p>

                    {asset.inspections.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-line-strong/70 bg-surface-subtle/40 px-4 py-6 text-center text-sm text-ink-soft">
                            No shop or periodic safety audits recorded for this
                            asset yet.
                        </p>
                    ) : (
                        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                            {asset.inspections.map((ins) => (
                                <li key={ins.id} className="space-y-2 p-4">
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div>
                                            <p className="text-sm font-semibold text-ink capitalize">
                                                {humanize(ins.type)} inspection
                                            </p>
                                            <p className="mt-1 text-xs text-ink-soft">
                                                Completed:{' '}
                                                {formatDateTime(
                                                    ins.completed_at,
                                                    'Not recorded',
                                                )}
                                                {ins.technician_name &&
                                                    ` · Recorded by ${ins.technician_name}`}
                                            </p>
                                        </div>
                                        {workshopResultPill(ins.result)}
                                    </div>
                                    <FleetChecklistSummary inspection={ins} />
                                    {ins.findings && (
                                        <p className="rounded-md bg-surface-subtle px-3 py-2 text-sm text-ink-soft">
                                            {ins.findings}
                                        </p>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            )}

            {isActive && classifyFleetAsset(asset) === 'tower_cranes' && (
                <FleetTowerShiftLogs assetId={asset.id} />
            )}
        </div>
    );
}
