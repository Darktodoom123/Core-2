import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { dutyTarget } from '../navigation/dutyTarget';
import type { AssetAssignment, DispatchJob } from '../types/index';

const assignment = (id: number, code: string) =>
    ({ operational_asset_id: id, asset_code: code }) as AssetAssignment;
const job = (id: number, assets: AssetAssignment[]) =>
    ({ id, asset_assignments: assets }) as unknown as DispatchJob;

const working = job(2, [assignment(27, 'MOB-CRN-401')]);
const linked = job(1, [assignment(28, 'MOB-CRN-402')]);

describe('dutyTarget', () => {
    test('records a duty change on the linked unit even with other live jobs', () => {
        assert.deepEqual(
            dutyTarget({
                linkedJob: linked,
                linkedAsset: linked.asset_assignments![0],
                liveJobs: [working, linked],
                selectedJobId: null,
                selectedAssetId: null,
            }),
            { dispatchJobId: 1, operationalAssetId: 28 },
        );
    });

    test('without a link, uses the selected job, or the only live job', () => {
        const base = {
            linkedJob: null,
            linkedAsset: null,
            selectedAssetId: null,
        };

        assert.deepEqual(
            dutyTarget({
                ...base,
                liveJobs: [working, linked],
                selectedJobId: 2,
            }),
            { dispatchJobId: 2, operationalAssetId: 27 },
        );
        assert.deepEqual(
            dutyTarget({ ...base, liveJobs: [working], selectedJobId: null }),
            { dispatchJobId: 2, operationalAssetId: 27 },
        );
        assert.deepEqual(
            dutyTarget({
                ...base,
                liveJobs: [working, linked],
                selectedJobId: null,
            }),
            { dispatchJobId: null, operationalAssetId: null },
        );
    });

    test('when unlinked with multiple live jobs, prefers a single in-progress or accepted job while staying null when ambiguous', () => {
        const base = {
            linkedJob: null,
            linkedAsset: null,
            selectedJobId: null,
            selectedAssetId: null,
        };

        const enRouteJob = {
            ...job(10, [assignment(101, 'MOB-CRN-101')]),
            status: { value: 'en_route', label: 'En Route' },
            my_assignment: { id: 1, response_status: 'accepted' },
        } as unknown as DispatchJob;
        const pendingInvite = {
            ...job(11, [assignment(102, 'MOB-CRN-102')]),
            status: { value: 'dispatched', label: 'Dispatched' },
            my_assignment: { id: 2, response_status: 'pending' },
        } as unknown as DispatchJob;

        assert.deepEqual(
            dutyTarget({
                ...base,
                liveJobs: [pendingInvite, enRouteJob],
            }),
            { dispatchJobId: 10, operationalAssetId: 101 },
        );

        const acceptedDispatched = {
            ...job(12, [assignment(103, 'MOB-CRN-103')]),
            status: { value: 'dispatched', label: 'Dispatched' },
            my_assignment: { id: 3, response_status: 'accepted' },
        } as unknown as DispatchJob;

        assert.deepEqual(
            dutyTarget({
                ...base,
                liveJobs: [pendingInvite, acceptedDispatched],
            }),
            { dispatchJobId: 12, operationalAssetId: 103 },
        );

        // Two accepted dispatched jobs remain ambiguous until one is selected or linked.
        assert.deepEqual(
            dutyTarget({
                ...base,
                liveJobs: [
                    acceptedDispatched,
                    { ...acceptedDispatched, id: 13 },
                ],
            }),
            { dispatchJobId: null, operationalAssetId: null },
        );
    });

    test('ignores stale selectedAssetId when no live job matches', () => {
        assert.deepEqual(
            dutyTarget({
                linkedJob: null,
                linkedAsset: null,
                liveJobs: [],
                selectedJobId: 99,
                selectedAssetId: 28,
            }),
            { dispatchJobId: null, operationalAssetId: null },
        );
    });
});
