import { router } from '@inertiajs/react';
import { BreakGlassDialog } from '@/components/ui';
import type { LifecycleControlsState } from './use-lifecycle-controls';

export function LifecycleEmergencyAbort({
    lifecycle,
}: {
    lifecycle: LifecycleControlsState;
}) {
    const {
        job,
        abortDialogOpen,
        setAbortDialogOpen,
        abortProcessing,
        setAbortProcessing,
        abortError,
        setAbortError,
        isInField,
        canEmergencyAbort,
        expectedCancelRef,
    } = lifecycle;

    return (
        <>
            {isInField && canEmergencyAbort && (
                <BreakGlassDialog
                    open={abortDialogOpen}
                    onClose={() => {
                        if (!abortProcessing) {
                            setAbortDialogOpen(false);
                            setAbortError(null);
                        }
                    }}
                    title={`Force-abort ${job.reference ?? 'dispatch'}?`}
                    consequence="Break-glass emergency override"
                    impactTitle="This stops active field execution"
                    impactItems={[
                        ...job.personnel_assignments.map(
                            (person) =>
                                `${person.name} (Operator) is currently ${job.status.label}${
                                    job.asset_assignments[0]
                                        ? ` on ${job.asset_assignments[0].code}`
                                        : ''
                                }`,
                        ),
                        'Field execution stops immediately and assignments are released',
                        'Available to System Administrators / emergency override only',
                    ]}
                    confirmIdentifier={expectedCancelRef}
                    identifierLabel={`Type ${expectedCancelRef} to confirm`}
                    reasonLabel="Reason"
                    confirmLabel={
                        abortProcessing ? 'Aborting…' : 'Abort dispatch'
                    }
                    safeLabel="Keep dispatch running"
                    auditNote="This is audited."
                    busy={abortProcessing}
                    serverError={abortError}
                    onConfirm={({ reason }) => {
                        setAbortProcessing(true);
                        setAbortError(null);
                        router.post(
                            `/operations/admin/dispatch-jobs/${job.id}/emergency-abort`,
                            { reason },
                            {
                                preserveScroll: true,
                                onSuccess: () => {
                                    setAbortDialogOpen(false);
                                },
                                onError: (errors) => {
                                    const first = Object.values(errors)[0];
                                    setAbortError(
                                        typeof first === 'string'
                                            ? first
                                            : 'Failed to force-abort dispatch.',
                                    );
                                },
                                onFinish: () => {
                                    setAbortProcessing(false);
                                },
                            },
                        );
                    }}
                />
            )}
        </>
    );
}
