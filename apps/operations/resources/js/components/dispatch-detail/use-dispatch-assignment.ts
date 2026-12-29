import { router, useForm } from '@inertiajs/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, MouseEvent } from 'react';
import { isSosNavigationUrl } from '@/lib/workspace-navigation';
import type {
    AssetCandidateViewModel,
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import type { CraneTypeConfirmation } from '@/types/workspace-planning';
import type { AssignmentRequestPayload } from './types';
import { splitRestored, useAssignmentDraft } from './use-assignment-draft';
import type { ReviewCandidates } from './use-assignment-draft';

type CandidateSnapshotInputs = {
    personnel: PersonnelCandidateViewModel[];
    assets: AssetCandidateViewModel[];
};

type CandidateSnapshots = {
    personnel: Record<number, PersonnelCandidateViewModel>;
    assets: Record<number, AssetCandidateViewModel>;
};

export function isCandidateEvaluationVisit(visit: {
    method: string;
    only: string[];
}): boolean {
    return (
        visit.method === 'get' &&
        visit.only.some((prop) =>
            ['personnel_candidates', 'asset_candidates'].includes(prop),
        )
    );
}

function mergeCandidateDetails<T extends { id: number }>(
    current: T[],
    selected: T[],
): T[] {
    const byId = new Map(current.map((candidate) => [candidate.id, candidate]));

    selected.forEach((candidate) => {
        if (!byId.has(candidate.id)) {
            byId.set(candidate.id, candidate);
        }
    });

    return Array.from(byId.values());
}

function notListed(
    kept: Array<{ id: number }>,
    listed: Array<{ id: number }>,
): number[] {
    return kept
        .filter(({ id }) => !listed.some((candidate) => candidate.id === id))
        .map(({ id }) => id);
}

function personnelRow(candidate: PersonnelCandidateViewModel) {
    return {
        user_id: candidate.id,
        assignment_type: candidate.assignment_type,
    };
}

function assetRow(candidate: AssetCandidateViewModel) {
    return {
        operational_asset_id: candidate.id,
        assignment_type: candidate.assignment_type,
    };
}

export function useDispatchAssignment(
    jobId: number,
    candidates: CandidateSnapshotInputs,
    initialStep: 1 | 2 | 3 = 2,
    jobVersion?: number,
    advicePrefill?: DispatchDetailPageProps['advice_prefill'],
    suggestionPrefill?: DispatchDetailPageProps['suggestion_prefill'],
    canAssign = true,
    saved?: { personnel: number[]; assets: number[] },
    /** The person "Assign to a job" sent: ticked beside whatever was kept. */
    arriving?: PersonnelCandidateViewModel | null,
) {
    const advisedPersonnel =
        advicePrefill?.action === 'assign' &&
        advicePrefill.resource_kind === 'personnel' &&
        !('code' in advicePrefill.candidate)
            ? advicePrefill.candidate
            : null;
    const advisedAsset =
        advicePrefill?.action === 'assign' &&
        advicePrefill.resource_kind === 'asset' &&
        'code' in advicePrefill.candidate
            ? advicePrefill.candidate
            : null;
    const adviceId =
        advicePrefill?.action === 'assign'
            ? advicePrefill.advice_id
            : suggestionPrefill?.advice_id;
    const optionId =
        advicePrefill?.action === 'assign'
            ? advicePrefill.option_id
            : undefined;
    const draft = useAssignmentDraft(
        jobId,
        adviceId === undefined ? null : `${adviceId}:${optionId ?? ''}`,
        canAssign,
    );
    const forgetDraft = draft.forget;
    const keptPersonnel =
        draft.restored.personnel ??
        (advisedPersonnel
            ? [advisedPersonnel]
            : (suggestionPrefill?.personnel ?? []));
    /** The ticked list with the arriving person added; null when none is. */
    const [withArrival] = useState(() =>
        canAssign &&
        arriving &&
        !keptPersonnel.some(({ id }) => id === arriving.id)
            ? [...keptPersonnel, arriving]
            : null,
    );
    const initialPersonnel = withArrival ?? keptPersonnel;
    const initialAssets =
        draft.restored.assets ??
        (advisedAsset ? [advisedAsset] : (suggestionPrefill?.assets ?? []));
    const effectiveVersion = suggestionPrefill?.expected_version ?? jobVersion;
    const form = useForm<AssignmentRequestPayload>({
        personnel: initialPersonnel.map(personnelRow),
        assets: initialAssets.map(assetRow),
        version: effectiveVersion,
        advice_id: adviceId,
        option_id: optionId,
    });
    const [activeStep, setActiveStep] = useState<1 | 2 | 3>(
        advicePrefill?.action === 'assign' || suggestionPrefill
            ? 2
            : initialStep,
    );
    const selectedCount = form.data.personnel.length + form.data.assets.length;
    const hasPendingSelections = selectedCount > 0;
    const skipNextNavigationGuard = useRef(false);
    const bypassNavigationGuard = useRef(false);
    const [candidateSnapshots, setCandidateSnapshots] =
        useState<CandidateSnapshots>(() => ({
            personnel: Object.fromEntries(
                initialPersonnel.map((candidate) => [candidate.id, candidate]),
            ),
            assets: Object.fromEntries(
                initialAssets.map((candidate) => [candidate.id, candidate]),
            ),
        }));

    // Kept like a tick by hand, so an SOS does not lose it.
    const arrivalToKeep = useRef(withArrival);
    useEffect(() => {
        if (arrivalToKeep.current) {
            draft.keepPersonnel(arrivalToKeep.current);
            arrivalToKeep.current = null;
        }
    }, [draft]);

    const [savedCount, setSavedCount] = useState(0);
    const [unchecked, setUnchecked] = useState<{
        personnel: number[];
        assets: number[];
    }>({ personnel: [], assets: [] });
    /** A later list that shows a restored choice has checked it again. */
    const confirmSeen = useCallback(
        (side: 'personnel' | 'assets', seen: Array<{ id: number }>) =>
            setUnchecked((current) => {
                const left = current[side].filter(
                    (id) => !seen.some((candidate) => candidate.id === id),
                );

                return left.length === current[side].length
                    ? current
                    : { ...current, [side]: left };
            }),
        [],
    );

    const rememberPersonnelCandidates = useCallback(
        (seenCandidates: PersonnelCandidateViewModel[]) => {
            confirmSeen('personnel', seenCandidates);
            const roles = new Map(
                form.data.personnel.map((assignment) => [
                    assignment.user_id,
                    assignment.assignment_type,
                ]),
            );

            setCandidateSnapshots((current) => {
                const personnel = { ...current.personnel };

                seenCandidates.forEach((candidate) => {
                    const role = roles.get(candidate.id);

                    // Keep the facts of the role being saved, not of another one.
                    if (
                        role !== undefined &&
                        (role === candidate.assignment_type ||
                            !personnel[candidate.id])
                    ) {
                        personnel[candidate.id] = candidate;
                    }
                });
                Object.keys(personnel).forEach((id) => {
                    if (!roles.has(Number(id))) {
                        delete personnel[Number(id)];
                    }
                });

                return { ...current, personnel };
            });
        },
        [confirmSeen, form.data.personnel],
    );
    const rememberAssetCandidates = useCallback(
        (seenCandidates: AssetCandidateViewModel[]) => {
            confirmSeen('assets', seenCandidates);
            const selectedIds = new Set(
                form.data.assets.map(
                    (assignment) => assignment.operational_asset_id,
                ),
            );

            setCandidateSnapshots((current) => {
                const assets = { ...current.assets };

                seenCandidates.forEach((candidate) => {
                    if (selectedIds.has(candidate.id)) {
                        assets[candidate.id] = candidate;
                    }
                });
                Object.keys(assets).forEach((id) => {
                    if (!selectedIds.has(Number(id))) {
                        delete assets[Number(id)];
                    }
                });

                return { ...current, assets };
            });
        },
        [confirmSeen, form.data.assets],
    );

    const selectedPersonnelCandidates = useMemo(
        () =>
            form.data.personnel
                .map(
                    (assignment) =>
                        candidates.personnel.find(
                            (candidate) =>
                                candidate.id === assignment.user_id &&
                                candidate.assignment_type ===
                                    assignment.assignment_type,
                        ) ?? candidateSnapshots.personnel[assignment.user_id],
                )
                .filter(
                    (candidate): candidate is PersonnelCandidateViewModel =>
                        candidate !== undefined,
                ),
        [
            candidates.personnel,
            candidateSnapshots.personnel,
            form.data.personnel,
        ],
    );
    const selectedAssetCandidates = useMemo(
        () =>
            form.data.assets
                .map(
                    (assignment) =>
                        candidates.assets.find(
                            (candidate) =>
                                candidate.id ===
                                assignment.operational_asset_id,
                        ) ??
                        candidateSnapshots.assets[
                            assignment.operational_asset_id
                        ],
                )
                .filter(
                    (candidate): candidate is AssetCandidateViewModel =>
                        candidate !== undefined,
                ),
        [candidates.assets, candidateSnapshots.assets, form.data.assets],
    );
    const personnelCandidatesForConsumers = useMemo(
        () =>
            mergeCandidateDetails(
                candidates.personnel,
                selectedPersonnelCandidates,
            ),
        [candidates.personnel, selectedPersonnelCandidates],
    );
    const assetCandidatesForConsumers = useMemo(
        () => mergeCandidateDetails(candidates.assets, selectedAssetCandidates),
        [candidates.assets, selectedAssetCandidates],
    );

    const togglePersonnel = (candidate: PersonnelCandidateViewModel) => {
        const selected = form.data.personnel.some(
            (assignment) => assignment.user_id === candidate.id,
        );
        form.setData(
            'personnel',
            selected
                ? form.data.personnel.filter(
                      (assignment) => assignment.user_id !== candidate.id,
                  )
                : [...form.data.personnel, personnelRow(candidate)],
        );
        draft.keepPersonnel(
            selected
                ? selectedPersonnelCandidates.filter(
                      ({ id }) => id !== candidate.id,
                  )
                : [...selectedPersonnelCandidates, candidate],
        );

        setCandidateSnapshots((current) => {
            if (selected) {
                const personnel = { ...current.personnel };
                delete personnel[candidate.id];

                return { ...current, personnel };
            }

            return {
                ...current,
                personnel: { ...current.personnel, [candidate.id]: candidate },
            };
        });
    };

    const toggleAsset = (candidate: AssetCandidateViewModel) => {
        const selected = form.data.assets.some(
            (assignment) => assignment.operational_asset_id === candidate.id,
        );
        form.setData(
            'assets',
            selected
                ? form.data.assets.filter(
                      (assignment) =>
                          assignment.operational_asset_id !== candidate.id,
                  )
                : [...form.data.assets, assetRow(candidate)],
        );
        draft.keepAssets(
            selected
                ? selectedAssetCandidates.filter(
                      ({ id }) => id !== candidate.id,
                  )
                : [...selectedAssetCandidates, candidate],
        );

        setCandidateSnapshots((current) => {
            if (selected) {
                const assets = { ...current.assets };
                delete assets[candidate.id];

                return { ...current, assets };
            }

            return {
                ...current,
                assets: { ...current.assets, [candidate.id]: candidate },
            };
        });
    };

    // Someone else may have saved what is ticked here; it must not count twice.
    useEffect(() => {
        const isSavedPerson = (id: number) =>
            saved?.personnel.includes(id) ?? false;
        const isSavedUnit = (id: number) => saved?.assets.includes(id) ?? false;

        if (form.data.personnel.some((row) => isSavedPerson(row.user_id))) {
            const kept = selectedPersonnelCandidates.filter(
                ({ id }) => !isSavedPerson(id),
            );
            form.setData('personnel', kept.map(personnelRow));
            draft.keepPersonnel(kept);
        }

        if (
            form.data.assets.some((row) =>
                isSavedUnit(row.operational_asset_id),
            )
        ) {
            const kept = selectedAssetCandidates.filter(
                ({ id }) => !isSavedUnit(id),
            );
            form.setData('assets', kept.map(assetRow));
            draft.keepAssets(kept);
        }
    });

    /** Restored choices the fresh list says can no longer be assigned are taken out. */
    const reviewRestoredPersonnel: ReviewCandidates<
        PersonnelCandidateViewModel
    > = (listed, completeFor) => {
        const { kept, gone } = splitRestored(
            selectedPersonnelCandidates,
            listed,
            completeFor,
        );

        setUnchecked((current) => ({
            ...current,
            personnel: notListed(kept, listed),
        }));

        if (gone.length > 0) {
            form.setData('personnel', kept.map(personnelRow));
            draft.keepPersonnel(kept);
            draft.addDropped(gone.map(({ name }) => name));
        }
    };
    const reviewRestoredAssets: ReviewCandidates<AssetCandidateViewModel> = (
        listed,
        completeFor,
    ) => {
        const { kept, gone } = splitRestored(
            selectedAssetCandidates,
            listed,
            completeFor,
        );

        setUnchecked((current) => ({
            ...current,
            assets: notListed(kept, listed),
        }));

        if (gone.length > 0) {
            form.setData('assets', kept.map(assetRow));
            draft.keepAssets(kept);
            draft.addDropped(gone.map(({ code }) => code));
        }
    };

    const submit = (
        event: FormEvent,
        crane: {
            confirmations?: CraneTypeConfirmation[];
            /** The dispatch changed: ticks must be given again. */
            onStale?: () => void;
        } = {},
    ) => {
        event.preventDefault();

        // The refusal already brought the newer version: saving again before the
        // refresh would add to somebody else's crew without showing it.
        if (form.errors.version) {
            return;
        }

        bypassNavigationGuard.current = true;

        const submitVersion = suggestionPrefill?.expected_version ?? jobVersion;

        const confirmations = crane.confirmations ?? [];
        form.transform((data) => ({
            ...data,
            ...(submitVersion !== undefined && { version: submitVersion }),
            ...(confirmations.length > 0 && {
                crane_type_confirmations: confirmations,
            }),
        }));

        form.post(`/operations/dispatch-jobs/${jobId}/assignments`, {
            preserveScroll: true,
            onSuccess: () => {
                setSavedCount((count) => count + 1);
                forgetDraft();
                form.setData({
                    personnel: [],
                    assets: [],
                    version: jobVersion,
                });
                setCandidateSnapshots({ personnel: {}, assets: {} });
            },
            onError: (errors) => {
                if ('version' in errors) {
                    crane.onStale?.();
                }
            },
            onFinish: () => {
                bypassNavigationGuard.current = false;
            },
        });
    };

    const confirmPendingNavigation = useCallback(() => {
        if (!hasPendingSelections) {
            return true;
        }

        if (
            window.confirm(
                'You have unsaved resource selections. Leave without assigning them?',
            )
        ) {
            skipNextNavigationGuard.current = true;
            forgetDraft();

            return true;
        }

        return false;
    }, [forgetDraft, hasPendingSelections]);

    const confirmLeave = (event: MouseEvent<Element>) => {
        if (!confirmPendingNavigation()) {
            event.preventDefault();
        }
    };

    useEffect(() => {
        if (!hasPendingSelections) {
            return;
        }

        const handleBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = '';
        };

        window.addEventListener('beforeunload', handleBeforeUnload);
        const removeInertiaGuard = router.on('before', (event) => {
            const visit = event.detail.visit;

            if (
                isSosNavigationUrl(visit.url) ||
                isCandidateEvaluationVisit(visit) ||
                visit.preserveUrl ||
                (visit.method === 'get' &&
                    visit.only.length > 0 &&
                    visit.url.pathname === window.location.pathname) ||
                (visit.method !== 'get' &&
                    visit.url.pathname.startsWith('/operations/dispatch-jobs/'))
            ) {
                return;
            }

            if (bypassNavigationGuard.current) {
                bypassNavigationGuard.current = false;

                return;
            }

            if (skipNextNavigationGuard.current) {
                skipNextNavigationGuard.current = false;

                return;
            }

            if (!confirmPendingNavigation()) {
                event.preventDefault();
            }
        });

        return () => {
            window.removeEventListener('beforeunload', handleBeforeUnload);
            removeInertiaGuard();
        };
    }, [confirmPendingNavigation, hasPendingSelections]);

    const clearSelections = useCallback(() => {
        forgetDraft();
        form.setData({
            personnel: [],
            assets: [],
            version: jobVersion,
        });
        setCandidateSnapshots({ personnel: {}, assets: {} });
    }, [forgetDraft, form, jobVersion]);

    const confirmAndLeave = useCallback(
        (url: string) => {
            bypassNavigationGuard.current = true;
            forgetDraft();
            router.visit(url, {
                onFinish: () => {
                    bypassNavigationGuard.current = false;
                },
            });
        },
        [forgetDraft],
    );

    return {
        form,
        activeStep,
        setActiveStep,
        selectedCount,
        hasPendingSelections,
        selectedPersonnelCandidates,
        selectedAssetCandidates,
        personnelCandidatesForConsumers,
        assetCandidatesForConsumers,
        rememberPersonnelCandidates,
        rememberAssetCandidates,
        togglePersonnel,
        toggleAsset,
        submit,
        isDraftRestored: draft.isRestored && hasPendingSelections,
        droppedChoices: draft.dropped,
        shouldReviewRestored: draft.isRestored,
        reviewRestoredPersonnel,
        reviewRestoredAssets,
        clearSelections,
        unchecked,
        savedCount,
        confirmLeave,
        confirmAndLeave,
        bypassNavigationGuard,
    };
}
