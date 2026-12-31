import { router } from '@inertiajs/react';
import React, { useState } from 'react';
import { CraneTickList } from '@/components/personnel/crane-type-confirmation';
import { useKeptDraft } from '@/hooks/use-kept-draft';
import type {
    AssetCandidateViewModel,
    CandidatePageViewModel,
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import { isCompatibleCandidate, ResourcePicker } from './resource-picker';
import type { ReassignmentTarget } from './resource-picker';
import { useReassignCraneTicks } from './use-reassign-crane-ticks';

export function ReassignmentModal({
    job,
    target,
    advicePrefill,
    personnelCandidates,
    assetCandidates,
    personnelPage,
    assetPage,
    onClose: onDone,
}: {
    job: DispatchDetailPageProps['job'];
    target: ReassignmentTarget;
    advicePrefill?: DispatchDetailPageProps['advice_prefill'];
    personnelCandidates: PersonnelCandidateViewModel[];
    assetCandidates: AssetCandidateViewModel[];
    personnelPage?: CandidatePageViewModel<PersonnelCandidateViewModel>;
    assetPage?: CandidatePageViewModel<AssetCandidateViewModel>;
    onClose: () => void;
}) {
    const [reason, setReason] = useKeptDraft(
        `dispatch-reassign:${job.id}/${target.kind}-${target.id}`,
        '',
    );
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [selectedCandidate, setSelectedCandidate] = useState<
        PersonnelCandidateViewModel | AssetCandidateViewModel | null
    >(advicePrefill?.action === 'reassign' ? advicePrefill.candidate : null);

    const { ticks, readRefusal, forgetRefusal } = useReassignCraneTicks({
        job,
        target,
        candidate: selectedCandidate,
    });

    const onClose = () => {
        setReason('');
        onDone();
    };

    const handleSelection = (
        candidate: PersonnelCandidateViewModel | AssetCandidateViewModel,
    ) => {
        if (
            !candidate.eligible ||
            candidate.already_assigned ||
            !isCompatibleCandidate(candidate, target.type)
        ) {
            return;
        }

        setSelectedCandidate(candidate);
        forgetRefusal();
    };

    const submit = () => {
        if (
            submitting ||
            selectedCandidate === null ||
            !selectedCandidate.eligible ||
            selectedCandidate.already_assigned ||
            !isCompatibleCandidate(selectedCandidate, target.type) ||
            !ticks.confirm()
        ) {
            return;
        }

        setSubmitting(true);
        setError(null);

        const payload: Record<string, unknown> = {
            version: job.version,
            reason: reason.trim() || undefined,
            advice_id: advicePrefill?.advice_id,
            option_id: advicePrefill?.option_id,
            ...(ticks.confirmations.length > 0 && {
                crane_type_confirmations: ticks.confirmations,
            }),
        };

        if (target.kind === 'personnel' && !('code' in selectedCandidate)) {
            if (!target.declined) {
                payload.end_personnel_assignment_ids = [target.id];
            }

            payload.personnel = [
                {
                    user_id: selectedCandidate.id,
                    assignment_type: selectedCandidate.assignment_type,
                },
            ];
        } else if (target.kind === 'asset' && 'code' in selectedCandidate) {
            payload.end_asset_assignment_ids = [target.id];
            payload.assets = [
                {
                    operational_asset_id: selectedCandidate.id,
                    assignment_type: selectedCandidate.assignment_type,
                },
            ];
        } else {
            setError('Choose a compatible replacement before saving.');
            setSubmitting(false);

            return;
        }

        router.post(
            `/operations/dispatch-jobs/${job.id}/reassign`,
            payload as any,
            {
                preserveScroll: true,
                onSuccess: onClose,
                onError: (errors) => {
                    // A missing crane check is explained at its tick.
                    const asksForCrane = readRefusal(errors);
                    setError(
                        errors.reassignment ||
                            errors.resources ||
                            errors.personnel ||
                            errors.assets ||
                            errors.version ||
                            (asksForCrane
                                ? null
                                : 'Reassignment could not be saved. Review the candidate and try again.'),
                    );
                },
                onFinish: () => setSubmitting(false),
            },
        );
    };

    const selectedPersonnelIds =
        target.kind === 'personnel' && selectedCandidate !== null
            ? [selectedCandidate.id]
            : [];
    const selectedAssetIds =
        target.kind === 'asset' && selectedCandidate !== null
            ? [selectedCandidate.id]
            : [];

    return (
        <ResourcePicker
            key={`${target.kind}-${target.id}`}
            open
            job={job}
            target={target}
            initialReplacementCandidate={
                advicePrefill?.action === 'reassign'
                    ? advicePrefill.candidate
                    : null
            }
            personnelCandidates={personnelCandidates}
            assetCandidates={assetCandidates}
            personnelPage={personnelPage}
            assetPage={assetPage}
            selectedPersonnelIds={selectedPersonnelIds}
            selectedAssetIds={selectedAssetIds}
            selectedCandidate={selectedCandidate}
            canSelect
            onTogglePersonnel={handleSelection}
            onToggleAsset={handleSelection}
            onClose={onClose}
            onConfirm={submit}
            reason={reason}
            onReasonChange={setReason}
            submitting={submitting}
            error={error}
            checks={
                ticks.rows.length > 0 ? <CraneTickList ticks={ticks} /> : null
            }
        />
    );
}
