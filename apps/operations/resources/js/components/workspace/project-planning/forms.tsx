import { AlertCircle, AlertTriangle } from 'lucide-react';
import { useEffect, useId, useReducer, useRef, useState } from 'react';
import { Button, Input, Label, Select, Textarea } from '@/components/ui';
import type {
    AssetViewModel,
    ProjectPhaseViewModel,
    ProjectPlanViewModel,
    ProjectShiftViewModel,
} from '@/types/workspace';
import {
    datePayload,
    Dialog,
    Errors,
    Field,
    localValue,
    planningGet,
    roleLabels,
    roles,
    usePlanningMutation,
} from './shared';
import type { Allocation } from './shared';

export function ProjectForm({ onClose }: { onClose: () => void }) {
    const [data, setData] = useState({
        name: '',
        source_reference: '',
        client: '',
        site: '',
    });
    const command = usePlanningMutation();
    const labels = {
        name: 'Coverage record name',
        source_reference: 'Work reference (Core 1 or manual)',
        client: 'Client context',
        site: 'Operating site',
    };

    return (
        <Dialog
            title="Add resource coverage record"
            description="Record the operational schedule and resource coverage for this project."
            onClose={onClose}
        >
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    command.send('/operations/project-plans', data, onClose);
                }}
            >
                <div className="grid gap-4 sm:grid-cols-2">
                    {(Object.keys(data) as Array<keyof typeof data>).map(
                        (key) => (
                            <Field key={key} label={labels[key]}>
                                <Input
                                    required
                                    maxLength={
                                        key === 'source_reference' ? 150 : 255
                                    }
                                    value={data[key]}
                                    onChange={(e) =>
                                        setData({
                                            ...data,
                                            [key]: e.target.value,
                                        })
                                    }
                                />
                            </Field>
                        ),
                    )}
                </div>
                <details className="mt-3 text-xs leading-5 text-ink-soft">
                    <summary className="cursor-pointer font-medium text-ink-soft hover:text-ink">
                        About coverage records
                    </summary>
                    <p className="mt-1">
                        This local record does not create or update a Core 1
                        project. Enter the originating Core 1 reference when you
                        have one; manual work references remain valid for
                        operational intake.
                    </p>
                </details>
                <Errors errors={command.errors} />
                <div className="mt-5 flex justify-end gap-2 border-t border-divider pt-4">
                    <Button type="button" variant="secondary" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={command.busy}
                    >
                        {command.busy ? 'Creating…' : 'Create coverage record'}
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}

type PhaseDispatchImpact = {
    id: number;
    reference: string;
    title: string;
    status: string;
    scheduled_start: string | null;
    scheduled_end: string | null;
};

type PhaseReservationConflict = {
    allocation_id: number;
    asset_id: number;
    asset_code: string | null;
    asset_name: string | null;
    kind: string;
    starts_at: string;
    ends_at: string;
    reason: string;
    message: string;
};

type PhasePreview = {
    affected_dispatches: PhaseDispatchImpact[];
    affected_count: number;
    reservation_conflicts: PhaseReservationConflict[];
    baseline_resets_to_draft: boolean;
    consequence: string;
};

interface PhasePreviewState {
    preview: PhasePreview | null;
    loading: boolean;
    error: string;
}

type PhasePreviewAction =
    | { type: 'PREVIEW_START' }
    | { type: 'PREVIEW_SUCCESS'; preview: PhasePreview }
    | { type: 'PREVIEW_ERROR'; message: string };

function phasePreviewReducer(
    state: PhasePreviewState,
    action: PhasePreviewAction,
): PhasePreviewState {
    switch (action.type) {
        case 'PREVIEW_START':
            return { preview: state.preview, loading: true, error: '' };
        case 'PREVIEW_SUCCESS':
            return { preview: action.preview, loading: false, error: '' };
        case 'PREVIEW_ERROR':
            return { preview: null, loading: false, error: action.message };
    }
}

export function PhaseForm({
    plan,
    phase,
    onClose,
}: {
    plan: ProjectPlanViewModel;
    phase?: ProjectPhaseViewModel;
    onClose: () => void;
}) {
    const isEditing = phase !== undefined;
    const start = plan.phases.at(-1)?.ends_at ?? new Date().toISOString();
    const [data, setData] = useState({
        version: plan.version,
        name: phase?.name ?? 'Operations',
        kind: phase?.kind ?? 'operations',
        starts_at: localValue(phase?.starts_at ?? start),
        ends_at: localValue(
            phase?.ends_at ??
                new Date(new Date(start).getTime() + 90 * 86400000),
        ),
        coverage: phase?.coverage ?? {
            driver: 0,
            crane_operator: 1,
        },
    });
    const [review, setReview] = useState(false);
    const [changeReason, setChangeReason] = useState('');
    const [reasonError, setReasonError] = useState('');
    const [reasonEdited, setReasonEdited] = useState(false);
    const reasonId = useId();
    const reasonNoteId = useId();
    const reasonErrorId = useId();
    const reasonRef = useRef<HTMLTextAreaElement>(null);
    const hasFetchedPreviewRef = useRef(false);
    const [previewState, dispatchPreview] = useReducer(phasePreviewReducer, {
        preview: null,
        loading: false,
        error: '',
    });
    const command = usePlanningMutation();

    useEffect(() => {
        if (!phase) {
            return;
        }

        const startMs = new Date(data.starts_at).getTime();
        const endMs = new Date(data.ends_at).getTime();

        if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
            dispatchPreview({
                type: 'PREVIEW_ERROR',
                message: 'End time must be after start time to preview impact.',
            });

            return;
        }

        const controller = new AbortController();
        const delay = hasFetchedPreviewRef.current ? 150 : 0;
        const timer = window.setTimeout(async () => {
            hasFetchedPreviewRef.current = true;
            dispatchPreview({ type: 'PREVIEW_START' });

            try {
                const payload = datePayload({
                    starts_at: data.starts_at,
                    ends_at: data.ends_at,
                });
                const query = new URLSearchParams({
                    version: String(data.version),
                    starts_at: payload.starts_at,
                    ends_at: payload.ends_at,
                    name: data.name,
                    kind: data.kind,
                    'coverage[driver]': String(data.coverage.driver),
                    'coverage[crane_operator]': String(
                        data.coverage.crane_operator,
                    ),
                });
                const result = await planningGet<PhasePreview>(
                    `/operations/project-plans/${plan.id}/phases/${phase.id}/preview?${query}`,
                    controller.signal,
                );

                if (!controller.signal.aborted) {
                    dispatchPreview({
                        type: 'PREVIEW_SUCCESS',
                        preview: result,
                    });
                }
            } catch (caught) {
                if (controller.signal.aborted) {
                    return;
                }

                dispatchPreview({
                    type: 'PREVIEW_ERROR',
                    message:
                        caught instanceof Error
                            ? caught.message
                            : 'Unable to preview phase impact.',
                });
            }
        }, delay);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [
        phase,
        plan.id,
        data.version,
        data.starts_at,
        data.ends_at,
        data.name,
        data.kind,
        data.coverage.driver,
        data.coverage.crane_operator,
    ]);

    return (
        <Dialog
            title={phase ? 'Edit operating phase' : 'Add operating phase'}
            description="Set the operating dates and crew required for each shift in this phase."
            onClose={onClose}
        >
            <form
                noValidate={isEditing}
                onSubmit={(event) => {
                    event.preventDefault();

                    if (isEditing) {
                        if (!data.name.trim()) {
                            event.currentTarget.reportValidity();

                            return;
                        }

                        if (!changeReason.trim()) {
                            setReasonError(
                                'Enter a change reason before applying this update.',
                            );
                            reasonRef.current?.focus();

                            return;
                        }

                        command.send(
                            `/operations/project-plans/${plan.id}/phases/${phase.id}`,
                            {
                                ...datePayload(data),
                                change_reason: changeReason.trim(),
                            },
                            onClose,
                        );

                        return;
                    }

                    if (!review) {
                        setReview(true);
                    } else {
                        command.send(
                            `/operations/project-plans/${plan.id}/phases`,
                            datePayload(data),
                            onClose,
                        );
                    }
                }}
                onChange={() => {
                    if (!isEditing) {
                        setReview(false);
                    }
                }}
            >
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Phase name">
                        <Input
                            required
                            value={data.name}
                            onChange={(e) =>
                                setData({ ...data, name: e.target.value })
                            }
                        />
                    </Field>
                    <Field label="Phase type">
                        <Select
                            value={data.kind}
                            onChange={(e) =>
                                setData({ ...data, kind: e.target.value })
                            }
                        >
                            {[
                                'mobilization',
                                'operations',
                                'standby',
                                'demobilization',
                            ].map((kind) => (
                                <option key={kind} value={kind}>
                                    {kind}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field label="Starts (local time)">
                        <Input
                            required
                            type="datetime-local"
                            value={data.starts_at}
                            onChange={(e) =>
                                setData({ ...data, starts_at: e.target.value })
                            }
                        />
                    </Field>
                    <Field label="Ends (local time)">
                        <Input
                            required
                            type="datetime-local"
                            min={data.starts_at}
                            value={data.ends_at}
                            onChange={(e) =>
                                setData({ ...data, ends_at: e.target.value })
                            }
                        />
                    </Field>
                    {roles.map((role) => (
                        <Field
                            key={role}
                            label={`${roleLabels[role]} per shift`}
                        >
                            <Input
                                type="number"
                                min={0}
                                max={50}
                                required
                                value={data.coverage[role]}
                                onChange={(e) =>
                                    setData({
                                        ...data,
                                        coverage: {
                                            ...data.coverage,
                                            [role]: Number(e.target.value),
                                        },
                                    })
                                }
                            />
                        </Field>
                    ))}
                </div>
                {isEditing && (
                    <section
                        aria-label="Impact preview"
                        className="mt-4 space-y-3 rounded-lg border border-line bg-surface-subtle p-4 text-sm"
                    >
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="font-semibold text-ink">
                                Impact preview
                            </h3>
                            {previewState.loading && (
                                <span className="text-xs text-ink-soft">
                                    Checking impact…
                                </span>
                            )}
                        </div>
                        <Errors
                            errors={
                                previewState.error ? [previewState.error] : []
                            }
                        />
                        {previewState.preview && (
                            <div className="space-y-2">
                                {previewState.preview
                                    .baseline_resets_to_draft && (
                                    <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-xs font-medium text-warning-strong">
                                        <AlertTriangle
                                            className="mt-0.5 size-3.5 shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            Baseline returns to Draft until
                                            re-confirmed (BR-PLN-001)
                                        </span>
                                    </p>
                                )}
                                <p className="text-xs text-ink-soft">
                                    {previewState.preview.consequence}
                                </p>
                                <div>
                                    <p className="text-xs font-medium text-ink">
                                        {previewState.preview.affected_count}{' '}
                                        affected{' '}
                                        {previewState.preview.affected_count ===
                                        1
                                            ? 'dispatch'
                                            : 'dispatches'}
                                    </p>
                                    {(
                                        previewState.preview
                                            .affected_dispatches ?? []
                                    ).length > 0 && (
                                        <ul className="mt-1 max-h-24 list-disc overflow-y-auto pl-5 text-xs text-ink-soft">
                                            {(
                                                previewState.preview
                                                    .affected_dispatches ?? []
                                            ).map((dispatch) => (
                                                <li key={dispatch.id}>
                                                    {dispatch.reference} ·{' '}
                                                    {dispatch.status}
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                                <div>
                                    <p className="text-xs font-medium text-ink">
                                        {
                                            (
                                                previewState.preview
                                                    .reservation_conflicts ?? []
                                            ).length
                                        }{' '}
                                        asset reservation{' '}
                                        {(
                                            previewState.preview
                                                .reservation_conflicts ?? []
                                        ).length === 1
                                            ? 'conflict'
                                            : 'conflicts'}
                                    </p>
                                    {(
                                        previewState.preview
                                            .reservation_conflicts ?? []
                                    ).length > 0 ? (
                                        <ul className="mt-1 max-h-24 list-disc overflow-y-auto pl-5 text-xs text-danger-strong">
                                            {(
                                                previewState.preview
                                                    .reservation_conflicts ?? []
                                            ).map((conflict, index) => (
                                                <li
                                                    key={`${conflict.allocation_id}-${conflict.reason}-${index}`}
                                                >
                                                    {conflict.message}
                                                </li>
                                            ))}
                                        </ul>
                                    ) : (
                                        <p className="mt-1 text-xs text-success-strong">
                                            No asset reservation conflicts.
                                        </p>
                                    )}
                                </div>
                            </div>
                        )}
                    </section>
                )}
                {isEditing && (
                    <div className="mt-4">
                        <Label htmlFor={reasonId} required>
                            Change reason
                        </Label>
                        <Textarea
                            ref={reasonRef}
                            id={reasonId}
                            name="change_reason"
                            required
                            maxLength={2000}
                            rows={3}
                            className="mt-2"
                            value={changeReason}
                            error={Boolean(reasonError)}
                            aria-invalid={reasonError ? 'true' : 'false'}
                            aria-describedby={
                                reasonError
                                    ? `${reasonNoteId} ${reasonErrorId}`
                                    : reasonNoteId
                            }
                            onChange={(e) => {
                                const next = e.target.value;
                                setChangeReason(next);
                                setReasonEdited(true);

                                if (reasonError && next.trim()) {
                                    setReasonError('');
                                }
                            }}
                            onBlur={() => {
                                if (reasonEdited && !changeReason.trim()) {
                                    setReasonError(
                                        'Enter a change reason before applying this update.',
                                    );
                                }
                            }}
                        />
                        {reasonError && (
                            <p
                                id={reasonErrorId}
                                role="alert"
                                className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-danger-strong"
                            >
                                <AlertCircle
                                    className="size-3.5 shrink-0"
                                    aria-hidden="true"
                                />
                                <span>{reasonError}</span>
                            </p>
                        )}
                        <p
                            id={reasonNoteId}
                            className="mt-1.5 text-xs text-ink-soft"
                        >
                            Applies directly (no second approver).
                        </p>
                    </div>
                )}
                {!isEditing && !review && (
                    <div className="mt-4 rounded-lg border border-line bg-surface-subtle p-3.5 text-xs leading-5 text-ink-soft">
                        <p className="text-xs font-semibold text-ink">
                            Saving will
                        </p>
                        <p className="mt-1">
                            Add this operating phase to the coverage timeline so
                            you can reserve equipment and generate daily shift
                            dispatches.
                        </p>
                    </div>
                )}
                {!isEditing && review && (
                    <div className="mt-4 rounded-lg border border-warning/40 bg-warning-soft p-4 text-sm text-warning-strong">
                        <strong>Baseline change</strong>
                        <p className="mt-1">
                            {plan.phases.reduce(
                                (sum, item) => sum + item.shifts.length,
                                0,
                            )}{' '}
                            linked shifts will need their crews reconfirmed
                            after you confirm the baseline again. Existing
                            allocations and shifts must fit within the phase
                            dates.
                        </p>
                    </div>
                )}
                <Errors errors={command.errors} />
                <div className="mt-5 flex justify-end gap-2 border-t border-divider pt-4">
                    <Button type="button" variant="secondary" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={command.busy}
                    >
                        {isEditing
                            ? command.busy
                                ? 'Applying…'
                                : 'Apply phase update'
                            : review
                              ? 'Confirm phase change'
                              : 'Review phase change'}
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}

type AllocationPreview = {
    conflicts: string[];
    affected_shifts: Array<{ id: number; reference: string }>;
    consequence: string;
};
interface AllocationPreviewState {
    preview: AllocationPreview | null;
    loading: boolean;
    error: string;
}

type AllocationPreviewAction =
    | { type: 'PREVIEW_START' }
    | { type: 'PREVIEW_SUCCESS'; preview: AllocationPreview }
    | { type: 'PREVIEW_ERROR'; message: string }
    | { type: 'INVALIDATE_PREVIEW' };

function allocationPreviewReducer(
    state: AllocationPreviewState,
    action: AllocationPreviewAction,
): AllocationPreviewState {
    switch (action.type) {
        case 'PREVIEW_START':
            return { preview: null, loading: true, error: '' };
        case 'PREVIEW_SUCCESS':
            return { preview: action.preview, loading: false, error: '' };
        case 'PREVIEW_ERROR':
            return { preview: null, loading: false, error: action.message };
        case 'INVALIDATE_PREVIEW':
            return { preview: null, loading: false, error: state.error };
    }
}

export function AllocationForm({
    plan,
    phase,
    allocation,
    assets,
    moveDays = 0,
    onClose,
}: {
    plan: ProjectPlanViewModel;
    phase: ProjectPhaseViewModel;
    allocation?: Allocation;
    assets: AssetViewModel[];
    moveDays?: number;
    onClose: () => void;
}) {
    const [data, setData] = useState({
        version: plan.version,
        operational_asset_id: allocation?.operational_asset_id ?? 0,
        kind: allocation?.kind ?? 'reservation',
        starts_at: localValue(
            new Date(
                new Date(allocation?.starts_at ?? phase.starts_at).getTime() +
                    moveDays * 86400000,
            ),
        ),
        ends_at: localValue(
            new Date(
                new Date(allocation?.ends_at ?? phase.ends_at).getTime() +
                    moveDays * 86400000,
            ),
        ),
        notes: allocation?.notes ?? '',
    });
    const [previewState, dispatchPreview] = useReducer(
        allocationPreviewReducer,
        {
            preview: null,
            loading: false,
            error: '',
        },
    );
    const { preview, loading, error } = previewState;
    const generation = useRef(0);
    const command = usePlanningMutation();
    const base = `/operations/project-plans/${plan.id}/phases/${phase.id}`;
    const invalidatePreview = () => {
        generation.current++;
        dispatchPreview({ type: 'INVALIDATE_PREVIEW' });
    };
    const review = async () => {
        const revision = ++generation.current;
        dispatchPreview({ type: 'PREVIEW_START' });

        try {
            const query = new URLSearchParams(
                Object.entries(datePayload(data)).map(([key, value]) => [
                    key,
                    String(value),
                ]),
            );
            const result = await planningGet<AllocationPreview>(
                `${base}/allocation-preview${allocation ? `/${allocation.id}` : ''}?${query}`,
            );

            if (generation.current === revision) {
                dispatchPreview({ type: 'PREVIEW_SUCCESS', preview: result });
            }
        } catch (caught) {
            if (generation.current === revision) {
                dispatchPreview({
                    type: 'PREVIEW_ERROR',
                    message:
                        caught instanceof Error
                            ? caught.message
                            : 'Unable to preview the change.',
                });
            }
        }
    };

    return (
        <Dialog
            title={
                allocation
                    ? `Edit ${allocation.code} resource coverage`
                    : 'Reserve an asset for this phase'
            }
            description="Record an asset reservation or maintenance window. Review affected shifts, conflicts, and the effect on the baseline before saving."
            onClose={onClose}
        >
            <form
                onChange={invalidatePreview}
                onSubmit={(event) => {
                    event.preventDefault();

                    if (!preview) {
                        void review();
                    } else {
                        command.send(
                            `${base}/allocations${allocation ? `/${allocation.id}` : ''}`,
                            datePayload(data),
                            onClose,
                        );
                    }
                }}
            >
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Asset">
                        <Select
                            required
                            value={data.operational_asset_id || ''}
                            onChange={(e) => {
                                invalidatePreview();
                                setData({
                                    ...data,
                                    operational_asset_id: Number(
                                        e.target.value,
                                    ),
                                });
                            }}
                        >
                            <option value="">Select an asset</option>
                            {allocation &&
                                !assets.some(
                                    (a) =>
                                        a.id ===
                                        allocation.operational_asset_id,
                                ) && (
                                    <option
                                        value={allocation.operational_asset_id}
                                    >
                                        {allocation.code}
                                    </option>
                                )}
                            {assets.map((asset) => (
                                <option key={asset.id} value={asset.id}>
                                    {asset.code} · {asset.name} (
                                    {asset.status.label})
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field label="Allocation">
                        <Select
                            value={data.kind}
                            onChange={(e) => {
                                invalidatePreview();
                                setData({
                                    ...data,
                                    kind: e.target.value as Allocation['kind'],
                                });
                            }}
                        >
                            <option value="reservation">
                                On-site reservation
                            </option>
                            <option value="maintenance">
                                Maintenance / unavailable
                            </option>
                        </Select>
                    </Field>
                    <Field label="Starts (local time)">
                        <Input
                            required
                            type="datetime-local"
                            value={data.starts_at}
                            onChange={(e) =>
                                setData({ ...data, starts_at: e.target.value })
                            }
                        />
                    </Field>
                    <Field label="Ends (local time)">
                        <Input
                            required
                            type="datetime-local"
                            min={data.starts_at}
                            value={data.ends_at}
                            onChange={(e) =>
                                setData({ ...data, ends_at: e.target.value })
                            }
                        />
                    </Field>
                    <div className="sm:col-span-2">
                        <Field label="Notes">
                            <Textarea
                                maxLength={2000}
                                value={data.notes}
                                onChange={(e) =>
                                    setData({ ...data, notes: e.target.value })
                                }
                            />
                        </Field>
                    </div>
                </div>
                <Errors
                    errors={[...command.errors, ...(error ? [error] : [])]}
                />
                {preview && (
                    <section className="mt-4 rounded-lg border border-line bg-surface-subtle p-4 text-sm">
                        <h3 className="font-semibold">Change preview</h3>
                        <Errors errors={preview.conflicts} />
                        {!preview.conflicts.length && (
                            <p className="mt-2 text-success-strong">
                                No conflicting bookings found.
                            </p>
                        )}
                        <p className="mt-2">{preview.consequence}</p>
                        <details className="mt-2">
                            <summary className="cursor-pointer font-medium">
                                {preview.affected_shifts.length} affected
                                dispatches
                            </summary>
                            <ul className="mt-2 max-h-32 overflow-auto">
                                {preview.affected_shifts.map((shift) => (
                                    <li key={shift.id}>{shift.reference}</li>
                                ))}
                            </ul>
                        </details>
                    </section>
                )}
                <div className="mt-5 flex justify-end gap-2 border-t border-divider pt-4">
                    <Button type="button" variant="secondary" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={
                            loading ||
                            command.busy ||
                            Boolean(preview?.conflicts.length)
                        }
                    >
                        {loading
                            ? 'Checking…'
                            : preview
                              ? 'Confirm resource coverage change'
                              : 'Review change'}
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}

export function ShiftForm({
    plan,
    phase,
    onClose,
}: {
    plan: ProjectPlanViewModel;
    phase: ProjectPhaseViewModel;
    onClose: () => void;
}) {
    const [data, setData] = useState({
        version: plan.version,
        starts_at: localValue(phase.starts_at),
        ends_at: localValue(
            new Date(new Date(phase.starts_at).getTime() + 8 * 3600000),
        ),
        days: 5,
    });
    const command = usePlanningMutation();

    return (
        <Dialog
            title="Generate shift dispatches"
            description="Create daily dispatches at the same hours for up to seven days, then fill each shift's crew coverage."
            onClose={onClose}
        >
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    command.send(
                        `/operations/project-plans/${plan.id}/phases/${phase.id}/shifts`,
                        datePayload(data),
                        onClose,
                    );
                }}
            >
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="First shift starts (local time)">
                        <Input
                            required
                            type="datetime-local"
                            value={data.starts_at}
                            onChange={(e) =>
                                setData({ ...data, starts_at: e.target.value })
                            }
                        />
                    </Field>
                    <Field label="First shift ends (local time)">
                        <Input
                            required
                            type="datetime-local"
                            min={data.starts_at}
                            value={data.ends_at}
                            onChange={(e) =>
                                setData({ ...data, ends_at: e.target.value })
                            }
                        />
                    </Field>
                    <Field label="Consecutive days">
                        <Input
                            required
                            type="number"
                            min={1}
                            max={7}
                            value={data.days}
                            onChange={(e) =>
                                setData({
                                    ...data,
                                    days: Number(e.target.value),
                                })
                            }
                        />
                    </Field>
                </div>
                <Errors errors={command.errors} />
                <div className="mt-5 flex justify-end gap-2 border-t border-divider pt-4">
                    <Button type="button" variant="secondary" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={command.busy}
                    >
                        Generate {data.days} shift dispatches
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}

export function SwapAssetForm({
    plan,
    shift,
    assets,
    onClose,
}: {
    plan: ProjectPlanViewModel;
    shift: ProjectShiftViewModel;
    assets: AssetViewModel[];
    onClose: () => void;
}) {
    const currentAssets = shift.assets ?? [];
    const [oldAssetId, setOldAssetId] = useState<number>(
        currentAssets[0]?.id ?? 0,
    );
    const [newAssetId, setNewAssetId] = useState<number>(0);
    const [reason, setReason] = useState('');
    const [reasonError, setReasonError] = useState<string | null>(null);
    const oldAssetSelectId = useId();
    const newAssetSelectId = useId();
    const reasonInputId = useId();
    const reasonErrorId = useId();
    const reasonRef = useRef<HTMLTextAreaElement | null>(null);
    const command = usePlanningMutation();

    const replacementOptions = assets.filter(
        (asset) => asset.id !== oldAssetId,
    );

    return (
        <Dialog
            title={`Swap unit on ${shift.reference}`}
            description="Replace an assigned unit on this shift dispatch and record the reason in the audit trail."
            onClose={onClose}
        >
            <form
                noValidate
                onSubmit={(event) => {
                    event.preventDefault();

                    if (command.busy || !oldAssetId || !newAssetId) {
                        return;
                    }

                    const trimmedReason = reason.trim();

                    if (trimmedReason === '') {
                        setReasonError(
                            'Enter a reason before swapping this unit.',
                        );
                        reasonRef.current?.focus();

                        return;
                    }

                    setReasonError(null);
                    command.send(
                        `/operations/project-plans/${plan.id}/shifts/${shift.id}/swap-asset`,
                        {
                            version: plan.version,
                            shift_version: shift.version,
                            old_asset_id: oldAssetId,
                            new_asset_id: newAssetId,
                            reason: trimmedReason,
                        },
                        onClose,
                    );
                }}
                className="space-y-4"
            >
                <div className="space-y-1.5">
                    <Label htmlFor={oldAssetSelectId} required>
                        Unit to replace
                    </Label>
                    <Select
                        id={oldAssetSelectId}
                        required
                        value={oldAssetId || ''}
                        onChange={(e) => {
                            const nextOld = Number(e.target.value);
                            setOldAssetId(nextOld);

                            if (newAssetId === nextOld) {
                                setNewAssetId(0);
                            }
                        }}
                    >
                        <option value="">Select current unit</option>
                        {currentAssets.map((asset) => (
                            <option key={asset.id} value={asset.id}>
                                {asset.code} · {asset.name} ({asset.status})
                            </option>
                        ))}
                    </Select>
                </div>

                <div className="space-y-1.5">
                    <Label htmlFor={newAssetSelectId} required>
                        Replacement unit
                    </Label>
                    <Select
                        id={newAssetSelectId}
                        required
                        value={newAssetId || ''}
                        onChange={(e) => setNewAssetId(Number(e.target.value))}
                    >
                        <option value="">Select replacement unit</option>
                        {replacementOptions.map((asset) => (
                            <option key={asset.id} value={asset.id}>
                                {asset.code} · {asset.name} (
                                {asset.status.label})
                            </option>
                        ))}
                    </Select>
                </div>

                <div className="space-y-1.5">
                    <Label htmlFor={reasonInputId} required>
                        Swap reason
                    </Label>
                    <Textarea
                        ref={reasonRef}
                        id={reasonInputId}
                        name="reason"
                        rows={3}
                        required
                        maxLength={2000}
                        value={reason}
                        error={Boolean(reasonError)}
                        aria-invalid={reasonError ? 'true' : undefined}
                        aria-describedby={
                            reasonError ? reasonErrorId : undefined
                        }
                        onChange={(e) => {
                            setReason(e.target.value);

                            if (reasonError) {
                                setReasonError(null);
                            }
                        }}
                        placeholder="State why this unit is being replaced…"
                    />
                    {reasonError && (
                        <p
                            id={reasonErrorId}
                            role="alert"
                            className="text-xs font-medium text-danger"
                        >
                            {reasonError}
                        </p>
                    )}
                </div>

                <Errors errors={command.errors} />
                <div className="flex justify-end gap-2 border-t border-divider pt-4">
                    <Button type="button" variant="secondary" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={command.busy || !oldAssetId || !newAssetId}
                    >
                        {command.busy ? 'Swapping…' : 'Swap unit'}
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}
