import { CraneTypeNotStated } from '@/components/personnel/crane-type-confirmation';
import type {
    CraneCertificateViewModel,
    PersonnelCandidateWarningViewModel,
} from '@/types/workspace-planning';

/** What the server says about a candidate's crane certificate. */
export function CandidateCraneNotes({
    warnings,
    certificate,
}: {
    warnings?: PersonnelCandidateWarningViewModel[];
    certificate?: CraneCertificateViewModel | null;
}) {
    return (
        <>
            {warnings?.map((warning) => (
                <p
                    key={warning.code}
                    className="mt-1 text-xs font-medium text-warning-strong"
                >
                    {warning.message}
                </p>
            ))}
            <CraneTypeNotStated certificate={certificate} className="mt-1" />
        </>
    );
}

/** What a roster save will change, read before confirming it. */
export function CoverageReview({
    added,
    removed,
    complete,
    locked,
}: {
    added: Array<{ name: string }>;
    removed: Array<{ name: string }>;
    complete: boolean;
    locked: boolean;
}) {
    return (
        <section className="mt-4 rounded-lg border border-line bg-surface-subtle p-4 text-sm">
            <h3 className="font-semibold text-ink">
                Review crew coverage change
            </h3>
            <p className="mt-2">
                Add: {added.map((p) => p.name).join(', ') || 'None'}
            </p>
            <p>Remove: {removed.map((p) => p.name).join(', ') || 'None'}</p>
            <p className="mt-2">
                {complete
                    ? 'All required roles are covered.'
                    : 'Coverage remains incomplete. This shift cannot dispatch until all required roles are filled.'}
            </p>
            <p className="mt-2">
                {locked
                    ? '24-hour lock: this change applies as soon as you save it, and the reason is recorded.'
                    : 'This crew will be confirmed against the current baseline. Current eligibility is checked again when saving.'}
            </p>
        </section>
    );
}
