import { useCallback } from 'react';
import type {
    RentalCheckoutData,
    RentalReturnData,
} from '../../screens/RentalHandoverScreen';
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
    const handleRentalCheckout = useCallback(
        async (data: RentalCheckoutData) => {
            const linkedJob =
                (data.jobId ? jobs.find((j) => j.id === data.jobId) : null) ??
                (activeJob?.source?.type === 'rental_reservation'
                    ? activeJob
                    : null);

            const reservationId =
                data.reservationId ??
                (linkedJob?.source?.type === 'rental_reservation'
                    ? linkedJob.source.id
                    : null);

            if (!reservationId) {
                const error = new Error(
                    'Explicit rental reservation must be selected before submitting handover evidence.',
                );
                await handleRequestFailure(
                    error,
                    'Please select an active rental reservation job.',
                );

                throw error;
            }

            const assignments = linkedJob?.asset_assignments ?? [];
            const requestedAssetId = data.assetId ?? selectedAssetId;
            const assetId =
                assignments.length === 0
                    ? (requestedAssetId ?? null)
                    : requestedAssetId !== null &&
                        requestedAssetId !== undefined &&
                        assignments.some(
                            (assignment) =>
                                assignment.operational_asset_id ===
                                requestedAssetId,
                        )
                      ? requestedAssetId
                      : assignments.length === 1
                        ? assignments[0].operational_asset_id
                        : null;

            if (assignments.length > 1 && assetId === null) {
                const error = new Error(
                    'Multiple assets are assigned to this job. Select the asset covered by the rental handover before submitting.',
                );
                await handleRequestFailure(
                    error,
                    'Please select the assigned asset covered by this handover.',
                );

                throw error;
            }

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
                    reservation_id: Number(reservationId),
                    dispatch_job_id: linkedJob?.id ?? data.jobId ?? null,
                    operational_asset_id:
                        assetId !== null ? Number(assetId) : null,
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
            activeJob,
            commandOutbox,
            handleRequestFailure,
            jobs,
            selectedAssetId,
            syncQueue,
            setActiveAppView,
        ],
    );

    const handleRentalReturn = useCallback(
        async (data: RentalReturnData) => {
            const linkedJob =
                (data.jobId ? jobs.find((j) => j.id === data.jobId) : null) ??
                (activeJob?.source?.type === 'rental_reservation'
                    ? activeJob
                    : null);

            const reservationId =
                data.reservationId ??
                (linkedJob?.source?.type === 'rental_reservation'
                    ? linkedJob.source.id
                    : null);

            if (!reservationId) {
                const error = new Error(
                    'Explicit rental reservation must be selected before submitting handover evidence.',
                );
                await handleRequestFailure(
                    error,
                    'Please select an active rental reservation job.',
                );

                throw error;
            }

            const assignments = linkedJob?.asset_assignments ?? [];
            const requestedAssetId = data.assetId ?? selectedAssetId;
            const assetId =
                assignments.length === 0
                    ? (requestedAssetId ?? null)
                    : requestedAssetId !== null &&
                        requestedAssetId !== undefined &&
                        assignments.some(
                            (assignment) =>
                                assignment.operational_asset_id ===
                                requestedAssetId,
                        )
                      ? requestedAssetId
                      : assignments.length === 1
                        ? assignments[0].operational_asset_id
                        : null;

            if (assignments.length > 1 && assetId === null) {
                const error = new Error(
                    'Multiple assets are assigned to this job. Select the asset covered by the rental return before submitting.',
                );
                await handleRequestFailure(
                    error,
                    'Please select the assigned asset covered by this return.',
                );

                throw error;
            }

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
                    reservation_id: Number(reservationId),
                    dispatch_job_id: linkedJob?.id ?? data.jobId ?? null,
                    operational_asset_id:
                        assetId !== null ? Number(assetId) : null,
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
            activeJob,
            commandOutbox,
            handleRequestFailure,
            jobs,
            selectedAssetId,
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
