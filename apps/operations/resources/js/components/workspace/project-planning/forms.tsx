import { AlertCircle, AlertTriangle } from 'lucide-react';
import { useEffect, useId, useReducer, useRef, useState } from 'react';
import { Button, Input, Label, Select, Textarea } from '@/components/ui';
import { useKeptDraft } from '@/hooks/use-kept-draft';
import type {
    ProjectPhaseViewModel,
    ProjectPlanViewModel,
} from '@/types/workspace';
import { phasePreviewReducer } from './forms.helpers';
import type { PhasePreview } from './forms.helpers';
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
export {
    ProjectForm,
    AllocationForm,
    ShiftForm,
    SwapAssetForm,
} from './forms.parts';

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
    const [data, setData] = useKeptDraft('planning:phase', {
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
    const [changeReason, setChangeReason] = useKeptDraft(
        'planning:phase-reason',
        '',
    );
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
