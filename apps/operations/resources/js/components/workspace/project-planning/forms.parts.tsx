import { useId, useReducer, useRef, useState } from 'react';
import { CraneTickList } from '@/components/personnel/crane-type-confirmation';
import { Button, Input, Label, Select, Textarea } from '@/components/ui';
import { useKeptDraft } from '@/hooks/use-kept-draft';
import type {
    AssetViewModel,
    ProjectPhaseViewModel,
    ProjectPlanViewModel,
    ProjectShiftViewModel,
} from '@/types/workspace';
import { allocationPreviewReducer } from './forms.helpers';
import type { AllocationPreview } from './forms.helpers';
import {
    datePayload,
    Dialog,
    Errors,
    Field,
    localValue,
    planningGet,
    usePlanningMutation,
} from './shared';
import type { Allocation } from './shared';
import { useSwapCraneTicks } from './use-shift-crane-ticks';

export function ProjectForm({ onClose }: { onClose: () => void }) {
    const [data, setData] = useKeptDraft('planning:project', {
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
    const [data, setData] = useKeptDraft('planning:allocation', {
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
    const [data, setData] = useKeptDraft('planning:shifts', {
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
    allocations,
    assets,
    onClose,
}: {
    plan: ProjectPlanViewModel;
    shift: ProjectShiftViewModel;
    /** The phase's reservations, which say each unit's crane type. */
    allocations: ProjectPhaseViewModel['allocations'];
    assets: AssetViewModel[];
    onClose: () => void;
}) {
    const currentAssets = shift.assets ?? [];
    const [oldAssetId, setOldAssetId] = useKeptDraft<number>(
        'planning:swap-old',
        currentAssets[0]?.id ?? 0,
    );
    const [newAssetId, setNewAssetId] = useKeptDraft<number>(
        'planning:swap-new',
        0,
    );
    const [reason, setReason] = useKeptDraft('planning:swap-reason', '');
    const [reasonError, setReasonError] = useState<string | null>(null);
    const oldAssetSelectId = useId();
    const newAssetSelectId = useId();
    const reasonInputId = useId();
    const reasonErrorId = useId();
    const reasonRef = useRef<HTMLTextAreaElement | null>(null);
    const command = usePlanningMutation();
    const craneTicks = useSwapCraneTicks({
        shift,
        allocations,
        oldAssetId,
        newAssetId,
        refusal: command.craneRefusal,
    });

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

                    if (!craneTicks.confirm()) {
                        return;
                    }

                    command.send(
                        `/operations/project-plans/${plan.id}/shifts/${shift.id}/swap-asset`,
                        {
                            version: plan.version,
                            shift_version: shift.version,
                            old_asset_id: oldAssetId,
                            new_asset_id: newAssetId,
                            reason: trimmedReason,
                            ...(craneTicks.confirmations.length > 0 && {
                                crane_type_confirmations:
                                    craneTicks.confirmations,
                            }),
                        },
                        onClose,
                        (messages) => {
                            if (messages.version || messages.shift_version) {
                                craneTicks.clear();
                            }
                        },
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
                <CraneTickList ticks={craneTicks} />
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
