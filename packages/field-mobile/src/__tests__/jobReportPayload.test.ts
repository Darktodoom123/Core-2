import assert from 'node:assert/strict';
import test from 'node:test';
import { jobReportPayload } from '../services/jobReportPayload.js';

const base = {
    workSummary: 'Six trusses set.',
    endingMeterValue: 2583,
    meterType: 'engine_hours',
    strokes: [],
    pointCount: 0,
    signedAt: '2026-10-23T08:00:00.000Z',
};

test('a signed completion carries the signer', () => {
    const payload = jobReportPayload(
        7,
        { ...base, signerName: 'Grace Mabini', signerRole: 'Site Supervisor' },
        '2026-10-23T08:01:00.000Z',
    );

    assert.equal(payload.signer_name, 'Grace Mabini');
    assert.equal(payload.signer_role, 'Site Supervisor');
    assert.equal(payload.signed_at, '2026-10-23T08:00:00.000Z');
    assert.equal(payload.remarks, undefined);
    assert.equal(payload.work_summary, 'Six trusses set.');
});

test('with no client on site there is no signer and the remarks say why', () => {
    const payload = jobReportPayload(7, {
        ...base,
        signerName: '',
        noClientReason: 'Night shift, site unattended',
    });

    assert.equal(payload.signer_name, undefined);
    assert.equal(payload.signed_at, undefined);
    assert.equal(
        payload.remarks,
        'No client sign-off: Night shift, site unattended',
    );
    assert.equal(payload.dispatch_job_id, 7);
});
