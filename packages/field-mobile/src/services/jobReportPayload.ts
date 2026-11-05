import type { DigitalSignatureData } from '../components/signature/DigitalSignatureModal';
import type { JobReportCommandPayload } from '../types';

/**
 * The completion record sent when the operator completes a job. Site
 * sign-off is optional (FR-REC-001): with no client on site, the record
 * carries no signer and the remarks say why.
 */
export function jobReportPayload(
    jobId: number,
    signature: DigitalSignatureData,
    recordedAt: string = new Date().toISOString(),
): JobReportCommandPayload {
    const base = {
        dispatch_job_id: jobId,
        recorded_at: recordedAt,
        work_summary: signature.workSummary ?? '',
        ending_meter_value: signature.endingMeterValue,
        meter_type: signature.meterType,
    };

    if (signature.noClientReason) {
        return {
            ...base,
            remarks: `No client sign-off: ${signature.noClientReason}`,
        };
    }

    return {
        ...base,
        signer_name: signature.signerName,
        signer_role: signature.signerRole,
        signed_at: signature.signedAt,
    };
}
