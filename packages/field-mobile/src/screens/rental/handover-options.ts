import type { AssetAssignment, DispatchJob } from '../../types';

export const MAX_PHOTOS = 4;

export type HandoverAssetOption = Pick<
    AssetAssignment,
    'operational_asset_id' | 'asset_code' | 'asset_name'
>;

export interface RentalReservationOption {
    reservationId: number;
    jobId: number;
    reference: string;
    client: string;
    statusLabel: string;
    isCompleted: boolean;
    suggestedMode: 'checkout' | 'return';
    assets: HandoverAssetOption[];
}

export function parseReservationId(
    value: string | number | undefined,
): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }

    if (typeof value === 'string' && value.trim().length > 0) {
        const parsed = parseInt(value, 10);

        return Number.isFinite(parsed) ? parsed : null;
    }

    return null;
}

export function toReservationOption(
    job: DispatchJob,
): RentalReservationOption | null {
    if (
        job.source?.type !== 'rental_reservation' ||
        typeof job.source.id !== 'number' ||
        job.status?.value === 'cancelled'
    ) {
        return null;
    }

    const isCompleted =
        job.status?.value === 'completed' || Boolean(job.completed_at);

    return {
        reservationId: job.source.id,
        jobId: job.id,
        reference: job.source.reference || job.reference,
        client: job.client,
        statusLabel:
            job.status?.label || (isCompleted ? 'Completed' : 'Active'),
        isCompleted,
        suggestedMode: isCompleted ? 'return' : 'checkout',
        assets: (job.asset_assignments ?? []).map((asset) => ({
            operational_asset_id: asset.operational_asset_id,
            asset_code: asset.asset_code,
            asset_name: asset.asset_name,
        })),
    };
}
