import { act, renderHook } from '@testing-library/react-native';
import { useRentalHandover } from '../navigation/state/useRentalHandover';
import type { DispatchJob } from '../types/index';

const rentalJob = (id: number, reservationId: number, assetIds: number[]) =>
    ({
        id,
        reference: `DSP-${id}`,
        source: { type: 'rental_reservation', id: reservationId },
        asset_assignments: assetIds.map((assetId) => ({
            operational_asset_id: assetId,
            asset_code: `CRN-${assetId}`,
        })),
    }) as unknown as DispatchJob;

const evidence = {
    hourMeter: 100,
    fuelLevelPercent: 50,
    photos: [],
    signeeName: 'Maria Cruz',
    damageNoted: false,
};

/** Job 1 (reservation 11, crane 101) is active and crane 101 is selected. */
const setup = async (jobs: DispatchJob[], activeJob: DispatchJob | null) => {
    const enqueue = jest.fn().mockResolvedValue({});
    const handleRequestFailure = jest.fn().mockResolvedValue(undefined);
    const { result } = await renderHook(() =>
        useRentalHandover({
            activeJob,
            commandOutbox: { enqueueSubmitRentalHandover: enqueue },
            handleRequestFailure,
            jobs,
            selectedAssetId: 101,
            setActiveAppView: jest.fn(),
            syncQueue: jest.fn().mockResolvedValue(undefined),
        } as never),
    );

    return { enqueue, handleRequestFailure, result };
};

describe.each([
    ['checkout', 'handleRentalCheckout'],
    ['return', 'handleRentalReturn'],
] as const)('rental %s evidence', (type, handler) => {
    const active = rentalJob(1, 11, [101]);

    it('stays with the chosen job when that job is no longer in the live list', async () => {
        const { enqueue, result } = await setup([active], active);

        await act(() =>
            result.current[handler]({
                ...evidence,
                assetId: 202,
                jobId: 2,
                reservationId: 22,
            }),
        );

        expect(enqueue).toHaveBeenCalledWith(
            expect.objectContaining({
                dispatch_job_id: 2,
                handover_type: type,
                operational_asset_id: 202,
                reservation_id: 22,
            }),
        );
    });

    it('never fills in the machine selected for another job', async () => {
        const { enqueue, result } = await setup([active], active);

        await act(() =>
            result.current[handler]({
                ...evidence,
                jobId: 2,
                reservationId: 22,
            }),
        );

        expect(enqueue.mock.calls[0][0]).toMatchObject({
            dispatch_job_id: 2,
            operational_asset_id: null,
        });
    });

    it('finds the job by its reservation, not by which one is active', async () => {
        const other = rentalJob(2, 22, [202]);
        const { enqueue, result } = await setup([active, other], active);

        await act(() =>
            result.current[handler]({ ...evidence, reservationId: 22 }),
        );

        expect(enqueue.mock.calls[0][0]).toMatchObject({
            dispatch_job_id: 2,
            operational_asset_id: 202,
            reservation_id: 22,
        });
    });

    it('sends no job when the chosen reservation has none here', async () => {
        const { enqueue, result } = await setup([active], active);

        await act(() =>
            result.current[handler]({
                ...evidence,
                assetId: 202,
                reservationId: 22,
            }),
        );

        expect(enqueue.mock.calls[0][0]).toMatchObject({
            dispatch_job_id: null,
            operational_asset_id: 202,
            reservation_id: 22,
        });
    });

    it('refuses a job that belongs to a different reservation', async () => {
        const { enqueue, handleRequestFailure, result } = await setup(
            [active],
            active,
        );

        await act(async () => {
            await expect(
                result.current[handler]({
                    ...evidence,
                    jobId: 1,
                    reservationId: 22,
                }),
            ).rejects.toThrow(/different reservation/);
        });

        expect(enqueue).not.toHaveBeenCalled();
        expect(handleRequestFailure).toHaveBeenCalledTimes(1);
    });

    it('still uses the active rental job when nothing was chosen', async () => {
        const { enqueue, result } = await setup([active], active);

        await act(() => result.current[handler](evidence));

        expect(enqueue.mock.calls[0][0]).toMatchObject({
            dispatch_job_id: 1,
            operational_asset_id: 101,
            reservation_id: 11,
        });
    });
});
