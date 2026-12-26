import type { DispatchJob } from '../../types';

export interface RentalHandoverSelection {
    jobId?: number;
    reservationId?: number;
    assetId?: number;
}

export type RentalHandoverTarget =
    | {
          ok: true;
          reservationId: number;
          jobId: number | null;
          assetId: number | null;
      }
    | {
          ok: false;
          reason: 'no_reservation' | 'job_mismatch' | 'asset_not_chosen';
      };

const rentalReservationId = (job: DispatchJob | null | undefined) =>
    job?.source?.type === 'rental_reservation' ? job.source.id : null;

/**
 * Which reservation, job and machine a rental handover belongs to. What the
 * operator chose always wins: a job that isn't on this phone (a completed one
 * from history, say) is sent by its own ID and never swapped for the active
 * job. The active job counts only when nothing at all was chosen.
 */
export function resolveRentalHandoverTarget(
    selection: RentalHandoverSelection,
    jobs: DispatchJob[],
    activeJob: DispatchJob | null | undefined,
    selectedAssetId: number | null | undefined,
): RentalHandoverTarget {
    const { jobId, reservationId: chosenReservationId, assetId } = selection;
    const job = jobId
        ? jobs.find((item) => item.id === jobId)
        : chosenReservationId
          ? jobs.find(
                (item) => rentalReservationId(item) === chosenReservationId,
            )
          : rentalReservationId(activeJob) !== null
            ? activeJob
            : null;
    const jobReservationId = rentalReservationId(job);
    const reservationId = chosenReservationId ?? jobReservationId;

    if (!reservationId) {
        return { ok: false, reason: 'no_reservation' };
    }

    if (jobReservationId !== null && jobReservationId !== reservationId) {
        return { ok: false, reason: 'job_mismatch' };
    }

    const target = { reservationId, jobId: job?.id ?? jobId ?? null };
    const assignedIds = (job?.asset_assignments ?? []).map(
        (assignment) => assignment.operational_asset_id,
    );

    // Without assignments to check against, the machine selected elsewhere in
    // the app may belong to another job, so only an explicit choice counts.
    if (assignedIds.length === 0) {
        return { ...target, ok: true, assetId: assetId ?? null };
    }

    const requested = assetId ?? selectedAssetId;

    if (requested != null && assignedIds.includes(requested)) {
        return { ...target, ok: true, assetId: requested };
    }

    return assignedIds.length === 1
        ? { ...target, ok: true, assetId: assignedIds[0] }
        : { ok: false, reason: 'asset_not_chosen' };
}
