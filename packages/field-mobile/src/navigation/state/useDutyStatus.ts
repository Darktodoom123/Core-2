import { useCallback, useEffect, useMemo, useRef } from 'react';
import { currentJobFor } from '../../components/cards/job-card/job-lifecycle';
import { nativeLocationAdapter } from '../../native/locationAdapter';
import { HOS_CERTIFICATION_STATEMENT } from '../../screens/hos/hos-constants';
import {
    planDutyCommand,
    queuedHosCommands,
} from '../../screens/hos/hos-duty-command';
import { placeLabel, resolvePlace } from '../../services/placeNames';
import type { DutyStatus, StandbyReason } from '../../types/index';
import { dutyTarget } from '../dutyTarget';
import type { JobsAndPushState } from './useJobsAndPush';
import type { NavigatorCoreState } from './useNavigatorCore';
import type { OutboxSyncAndSosState } from './useOutboxSyncAndSos';
import type { UnitLocationAndSosState } from './useUnitLocationAndSos';

export function useDutyStatus({
    selectedJobId,
    setSelectedJobId,
    selectedAssetId,
    setSelectedAssetId,
    jobs,
    liveJobs,
    setLocationSharingActive,
    serverClockOffsetRef,
    shiftInfo,
    commandOutbox,
    unitLink,
    handleRequestFailure,
    syncQueue,
}: NavigatorCoreState &
    UnitLocationAndSosState &
    JobsAndPushState &
    OutboxSyncAndSosState) {
    const handleSelectJob = useCallback(
        (jobId: number) => {
            setSelectedJobId(jobId);
            const foundJob = jobs.find((j) => j.id === jobId);

            if (
                foundJob?.asset_assignments &&
                foundJob.asset_assignments.length === 1
            ) {
                setSelectedAssetId(
                    foundJob.asset_assignments[0].operational_asset_id,
                );
            } else {
                setSelectedAssetId(null);
            }
        },
        [jobs, setSelectedAssetId, setSelectedJobId],
    );

    const handleToggleShift = useCallback(() => {
        // Shift status is server-confirmed HOS state. The outbox banner carries
        // pending or failed intent until the accepted clocks are refreshed.
    }, []);

    const captureDutyLocation = useCallback(async () => {
        const snapshot = await nativeLocationAdapter.getDutyLocationSnapshot();
        let locationName: string | null = null;

        if (snapshot.latitude !== null && snapshot.longitude !== null) {
            try {
                const place = await Promise.race([
                    resolvePlace(snapshot.latitude, snapshot.longitude),
                    new Promise<null>((resolve) =>
                        setTimeout(() => resolve(null), 1500),
                    ),
                ]);
                locationName = place ? placeLabel(place) : null;
            } catch {
                locationName = null;
            }
        }

        return {
            ...snapshot,
            locationName,
        };
    }, []);

    // The unit actually linked, which may not be the job home shows first.
    const linkedAssetCode = unitLink?.assetCode ?? null;
    const { linkedJob, linkedAsset } = useMemo(() => {
        if (!linkedAssetCode) {
            return { linkedJob: null, linkedAsset: null };
        }

        const job =
            jobs.find((candidate) =>
                candidate.asset_assignments?.some(
                    (a) => a.asset_code === linkedAssetCode,
                ),
            ) ?? null;

        return {
            linkedJob: job,
            linkedAsset:
                job?.asset_assignments?.find(
                    (a) => a.asset_code === linkedAssetCode,
                ) ?? null,
        };
    }, [jobs, linkedAssetCode]);

    const dutyStatusQueueRef = useRef<Promise<boolean>>(Promise.resolve(true));
    const stopTrackingRef = useRef<() => void>(() => {
        setLocationSharingActive(false);
    });
    const shiftInfoRef = useRef(shiftInfo);

    useEffect(() => {
        shiftInfoRef.current = shiftInfo;
    }, [shiftInfo]);

    const handleChangeDutyStatus = useCallback(
        (
            dutyStatus: DutyStatus,
            standbyReason?: StandbyReason,
            remarks?: string,
        ) => {
            if (dutyStatus === 'off_duty') {
                stopTrackingRef.current();
            }

            const run = async (): Promise<boolean> => {
                try {
                    const { dispatchJobId, operationalAssetId } = dutyTarget({
                        linkedJob,
                        linkedAsset,
                        liveJobs,
                        selectedJobId,
                        selectedAssetId,
                    });
                    const location = await captureDutyLocation();
                    const plan = planDutyCommand({
                        dutyStatus,
                        shift: {
                            status: shiftInfoRef.current.status,
                            dutyStatus: shiftInfoRef.current.dutyStatus,
                        },
                        pending: queuedHosCommands(commandOutbox.getCommands()),
                        phoneNowMs: Date.now(),
                        clockOffsetMs: serverClockOffsetRef.current,
                    });

                    if (plan.kind === null) {
                        return true;
                    }

                    const occurredAt = plan.occurredAt;
                    const locationPayload = {
                        latitude: location.latitude,
                        longitude: location.longitude,
                        accuracy_metres: location.accuracyMetres,
                        location_observed_at: location.observedAt,
                        location_source: location.source,
                        location_name: location.locationName,
                    };

                    if (plan.kind === 'certify') {
                        await commandOutbox.enqueueCertifyHosShift({
                            operational_asset_id: operationalAssetId,
                            dispatch_job_id: dispatchJobId,
                            certification_statement:
                                HOS_CERTIFICATION_STATEMENT,
                            occurred_at: occurredAt,
                            ...locationPayload,
                            remarks,
                        });
                    } else if (plan.kind === 'start') {
                        await commandOutbox.enqueueStartHosShift({
                            operational_asset_id: operationalAssetId,
                            dispatch_job_id: dispatchJobId,
                            duty_status: dutyStatus,
                            standby_reason:
                                dutyStatus === 'standby'
                                    ? standbyReason
                                    : undefined,
                            occurred_at: occurredAt,
                            ...locationPayload,
                            remarks,
                        });
                    } else {
                        await commandOutbox.enqueueChangeHosDutyStatus({
                            operational_asset_id: operationalAssetId,
                            dispatch_job_id: dispatchJobId,
                            duty_status: dutyStatus,
                            standby_reason: standbyReason,
                            occurred_at: occurredAt,
                            ...locationPayload,
                            remarks,
                        });
                    }

                    await syncQueue();

                    return true;
                } catch (error: unknown) {
                    await handleRequestFailure(
                        error,
                        'Duty update could not be saved on this device.',
                    );

                    return false;
                }
            };

            const next = dutyStatusQueueRef.current.then(run, run);
            dutyStatusQueueRef.current = next;

            return next;
        },
        [
            commandOutbox,
            captureDutyLocation,
            handleRequestFailure,
            linkedAsset,
            linkedJob,
            liveJobs,
            selectedAssetId,
            selectedJobId,
            syncQueue,
            serverClockOffsetRef,
        ],
    );

    const activeJob = liveJobs.find((job) => job.id === selectedJobId) || null;
    const currentJob = currentJobFor(jobs, selectedJobId);
    // Tracking reports the linked unit's job, not whichever job home shows.
    const activeTrackingJob = linkedJob ?? currentJob;
    const activeTrackingAssetId =
        linkedAsset?.operational_asset_id ??
        activeTrackingJob?.asset_assignments?.find(
            (assignment) => assignment.operational_asset_id === selectedAssetId,
        )?.operational_asset_id ??
        (activeTrackingJob?.asset_assignments?.length === 1
            ? activeTrackingJob.asset_assignments[0].operational_asset_id
            : null);

    return {
        handleSelectJob,
        handleToggleShift,
        captureDutyLocation,
        linkedAssetCode,
        linkedJob,
        linkedAsset,
        dutyStatusQueueRef,
        stopTrackingRef,
        shiftInfoRef,
        handleChangeDutyStatus,
        activeJob,
        currentJob,
        activeTrackingJob,
        activeTrackingAssetId,
    };
}

export type DutyStatusState = ReturnType<typeof useDutyStatus>;
