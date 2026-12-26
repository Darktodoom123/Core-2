import { useCallback } from 'react';
import type {
    RentalCheckoutData,
    RentalReturnData,
} from '../../screens/RentalHandoverScreen';
import { resolveRentalHandoverTarget } from './rental-handover-target';
import type { RentalHandoverSelection } from './rental-handover-target';
import type { DutyStatusState } from './useDutyStatus';
import type { JobsAndPushState } from './useJobsAndPush';
import type { NavigatorCoreState } from './useNavigatorCore';
import type { OutboxSyncAndSosState } from './useOutboxSyncAndSos';

export function useRentalHandover({
    selectedAssetId,
    jobs,
    setActiveAppView,
    commandOutbox,
    handleRequestFailure,
    syncQueue,
    activeJob,
}: NavigatorCoreState &
    JobsAndPushState &
    OutboxSyncAndSosState &
    DutyStatusState) {
    const requireTarget = useCallback(
        async (
            selection: RentalHandoverSelection,
            kind: 'handover' | 'return',
        ) => {
            const target = resolveRentalHandoverTarget(
                selection,
                jobs,
                activeJob,
                selectedAssetId,
            );

            if (target.ok) {
                return target;
            }

            const [message, notice] = {
                no_reservation: [
                    'Explicit rental reservation must be selected before submitting handover evidence.',
                    'Please select an active rental reservation job.',
                ],
                job_mismatch: [
                    'The selected job belongs to a different reservation. Choose the reservation again before submitting.',
                    'Please choose the rental reservation again.',
                ],
                asset_not_chosen: [
                    `Multiple assets are assigned to this job. Select the asset covered by the rental ${kind} before submitting.`,
                    `Please select the assigned asset covered by this ${kind}.`,
                ],
            }[target.reason];
            const error = new Error(message);
            await handleRequestFailure(error, notice);

            throw error;
        },
        [activeJob, handleRequestFailure, jobs, selectedAssetId],
    );

    const handleRentalCheckout = useCallback(
        async (data: RentalCheckoutData) => {
            const target = await requireTarget(data, 'handover');

            const photosPayload = (data.photos || [])
                .map((p) => ({
                    base64:
                        p.base64 ||
                        (p.uri?.startsWith('data:') ? p.uri : undefined),
                    file_path:
                        typeof p.uri === 'string' &&
                        (p.uri.startsWith('file://') ||
                            p.uri.includes('/attachments/actor_'))
                            ? p.uri
                            : undefined,
                    label: p.fileName || 'inspection',
                }))
                .filter(
                    (p) => typeof p.base64 === 'string' && p.base64.length > 0,
                );

            let queued = false;

            try {
                await commandOutbox.enqueueSubmitRentalHandover({
                    reservation_id: target.reservationId,
                    dispatch_job_id: target.jobId,
                    operational_asset_id: target.assetId,
                    handover_type: 'checkout',
                    hour_meter: data.hourMeter,
                    fuel_percent: data.fuelLevelPercent,
                    condition_assessment: data.conditionAssessment,
                    condition_notes: data.conditionNotes,
                    damage_noted: data.damageNoted ?? false,
                    damage_notes: data.damageNotes,
                    photos: photosPayload,
                    signature_base64: data.signatureBase64,
                    signee_name: data.signeeName,
                    signee_role: data.signeeRole,
                });
                queued = true;

                await syncQueue();
            } catch (error: unknown) {
                await handleRequestFailure(
                    error,
                    'Rental checkout evidence queued locally.',
                );

                if (!queued) {
                    throw error;
                }
            }

            if (queued) {
                setActiveAppView('main');
            }
        },
        [
            commandOutbox,
            handleRequestFailure,
            requireTarget,
            syncQueue,
            setActiveAppView,
        ],
    );

    const handleRentalReturn = useCallback(
        async (data: RentalReturnData) => {
            const target = await requireTarget(data, 'return');

            const photosPayload = (data.photos || [])
                .map((p) => ({
                    base64:
                        p.base64 ||
                        (p.uri?.startsWith('data:') ? p.uri : undefined),
                    file_path:
                        typeof p.uri === 'string' &&
                        (p.uri.startsWith('file://') ||
                            p.uri.includes('/attachments/actor_'))
                            ? p.uri
                            : undefined,
                    label: p.fileName || 'inspection',
                }))
                .filter(
                    (p) => typeof p.base64 === 'string' && p.base64.length > 0,
                );

            let queued = false;

            try {
                await commandOutbox.enqueueSubmitRentalHandover({
                    reservation_id: target.reservationId,
                    dispatch_job_id: target.jobId,
                    operational_asset_id: target.assetId,
                    handover_type: 'return',
                    hour_meter: data.hourMeter,
                    fuel_percent: data.fuelLevelPercent,
                    condition_assessment: data.conditionAssessment,
                    condition_notes: data.conditionNotes,
                    damage_noted: data.damageNoted,
                    damage_notes: data.damageNotes,
                    photos: photosPayload,
                    signature_base64: data.signatureBase64,
                    signee_name: data.signeeName,
                    signee_role: data.signeeRole,
                });
                queued = true;

                await syncQueue();
            } catch (error: unknown) {
                await handleRequestFailure(
                    error,
                    'Rental return evidence queued locally.',
                );

                if (!queued) {
                    throw error;
                }
            }

            if (queued) {
                setActiveAppView('main');
            }
        },
        [
            commandOutbox,
            handleRequestFailure,
            requireTarget,
            syncQueue,
            setActiveAppView,
        ],
    );

    return {
        handleRentalCheckout,
        handleRentalReturn,
    };
}

export type RentalHandoverState = ReturnType<typeof useRentalHandover>;
