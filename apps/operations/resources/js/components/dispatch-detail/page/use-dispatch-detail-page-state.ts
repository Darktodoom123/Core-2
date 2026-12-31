import { usePage } from '@inertiajs/react';
import { useEffect, useId, useRef, useState } from 'react';
import { useActivation } from '@/components/dispatch-detail/use-activation';
import { useDispatchAssignment } from '@/components/dispatch-detail/use-dispatch-assignment';
import { useFlash } from '@/hooks/use-flash';
import { useKeptDraft } from '@/hooks/use-kept-draft';
import type {
    AssetCandidateViewModel,
    GptRecommendationViewModel,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import { usePersonnelArrival } from '../use-personnel-arrival';
import {
    ASSIGN_HASHES,
    candidateData,
    candidatePageError,
    candidatePageVersion,
    extractHash,
    hasCandidateData,
    isCandidatePage,
} from './dispatch-detail-page-helpers';
import type { DispatchDetailPageInputs } from './dispatch-detail-page-inputs';

export function useDispatchDetailPageState({
    job,
    personnelCandidatePage,
    assetCandidatePage,
    capabilities,
    execution,
    advice_prefill,
    suggestion_prefill,
    personnel_prefill,
}: DispatchDetailPageInputs) {
    // React Compiler cannot compile the dispatch detail page's conditional value blocks, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

    const { errors, auth } = usePage().props;
    const flash = useFlash();
    const pageUrl = usePage().url;
    const personnelCandidates = candidateData<PersonnelCandidateViewModel>(
        personnelCandidatePage,
    );
    const assetCandidates =
        candidateData<AssetCandidateViewModel>(assetCandidatePage);
    const personnelPage = isCandidatePage<PersonnelCandidateViewModel>(
        personnelCandidatePage,
    )
        ? personnelCandidatePage
        : undefined;
    const assetPage = isCandidatePage<AssetCandidateViewModel>(
        assetCandidatePage,
    )
        ? assetCandidatePage
        : undefined;
    const candidatesReady =
        !capabilities.view_assignment_candidates ||
        (hasCandidateData(personnelCandidatePage) &&
            hasCandidateData(assetCandidatePage));
    const failedCandidateProps = [
        candidatePageError(personnelCandidatePage)
            ? 'personnel_candidates'
            : null,
        candidatePageError(assetCandidatePage) ? 'asset_candidates' : null,
    ].filter((prop): prop is 'personnel_candidates' | 'asset_candidates' =>
        Boolean(prop),
    );
    const reloadCandidateProps =
        failedCandidateProps.length > 0
            ? failedCandidateProps
            : ['personnel_candidates', 'asset_candidates'];
    const evaluatedVersion = [personnelCandidatePage, assetCandidatePage]
        .map(candidatePageVersion)
        .find((version) => version !== null && version !== job.version);
    const candidatesStale = candidatesReady && evaluatedVersion !== undefined;
    const candidateError =
        candidatePageError(personnelCandidatePage) ??
        candidatePageError(assetCandidatePage);

    const arrival = usePersonnelArrival(personnel_prefill, candidatesReady);
    const {
        form,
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
        isDraftRestored,
        droppedChoices,
        shouldReviewRestored,
        reviewRestoredPersonnel,
        reviewRestoredAssets,
        clearSelections,
        unchecked,
        savedCount,
        leaveQuestion,
        confirmAndLeave,
    } = useDispatchAssignment(
        job.id,
        {
            personnel: personnelCandidates,
            assets: assetCandidates,
        },
        2,
        job.version,
        advice_prefill,
        suggestion_prefill,
        capabilities.assign_resources &&
            execution == null &&
            job.status.value !== 'cancelled',
        {
            personnel: job.personnel_assignments.map(({ user_id }) => user_id),
            assets: job.asset_assignments.map(
                ({ operational_asset_id }) => operational_asset_id,
            ),
        },
        arrival?.person,
    );
    const [leaveTarget, setLeaveTarget] = useState<
        'origin' | 'overview' | null
    >(null);
    const [reopenRequestKey, setReopenRequestKey] = useState(0);
    const [cancelRequestKey, setCancelRequestKey] = useState(0);
    const activationRequest = useActivation(job);
    const [activateConfirmOpen, setActivateConfirmOpen] = useState(false);
    const activationBlocked =
        activationRequest.blockers.length > 0 && !activationRequest.stale;
    // v3: the job opens on the M14 overview; "Assign crew & equipment" opens
    // the picker (M04) on the same page, so the assignment form is unchanged.
    const [assignMode, setAssignMode] = useState(
        () =>
            // Unsaved choices came back: they belong to the assign view.
            isDraftRestored ||
            Boolean(advice_prefill) ||
            Boolean(suggestion_prefill) ||
            Boolean(arrival?.person) ||
            ASSIGN_HASHES.includes(extractHash(pageUrl)),
    );
    const [prevJobId, setPrevJobId] = useState(job.id);
    const [prevPageUrl, setPrevPageUrl] = useState(pageUrl);

    if (job.id !== prevJobId) {
        setPrevJobId(job.id);
        setPrevPageUrl(pageUrl);
        const hash = extractHash(pageUrl);
        setAssignMode(
            Boolean(advice_prefill) ||
                Boolean(suggestion_prefill) ||
                ASSIGN_HASHES.includes(hash),
        );
    } else if (pageUrl !== prevPageUrl) {
        setPrevPageUrl(pageUrl);
        const hash = extractHash(pageUrl);

        if (
            Boolean(advice_prefill) ||
            Boolean(suggestion_prefill) ||
            ASSIGN_HASHES.includes(hash)
        ) {
            if (!assignMode) {
                setAssignMode(true);
            }
        }
    }

    useEffect(() => {
        const syncFromHash = () => {
            const hash = window.location.hash;
            setAssignMode(
                Boolean(advice_prefill) ||
                    Boolean(suggestion_prefill) ||
                    ASSIGN_HASHES.includes(hash),
            );
        };

        window.addEventListener('hashchange', syncFromHash);

        return () => window.removeEventListener('hashchange', syncFromHash);
    }, [advice_prefill, suggestion_prefill]);
    const [pinOpen, setPinOpen] = useState(false);
    const [requirementsOpen, setRequirementsOpen] = useState(false);
    const [rentalCancelOpen, setRentalCancelOpen] = useState(false);
    const [rentalCancelReason, setRentalCancelReason] = useState('');
    const [rentalCancelError, setRentalCancelError] = useState<string | null>(
        null,
    );
    const [rentalCancelPending, setRentalCancelPending] = useState(false);
    const rentalCancelReasonId = useId();
    const rentalCancelErrorId = useId();
    const rentalCancelTextareaRef = useRef<HTMLTextAreaElement | null>(null);
    const [gptBusy, setGptBusy] = useState(false);
    const [gptError, setGptError] = useState<string | null>(null);
    const [gptPollingCycle, setGptPollingCycle] = useState(0);
    const [gptPollingStoppedFor, setGptPollingStoppedFor] = useState<
        string | null
    >(null);
    const [gptAcceptOpen, setGptAcceptOpen] =
        useState<GptRecommendationViewModel | null>(null);
    const [gptRejectOpen, setGptRejectOpen] =
        useState<GptRecommendationViewModel | null>(null);
    const [gptModalTrigger, setGptModalTrigger] = useState<HTMLElement | null>(
        null,
    );
    const [rescheduleOpen, setRescheduleOpen] = useState(false);
    const rescheduleKey = `dispatch-reschedule:${job.id}/${job.version}/`;
    const [rescheduleStart, setRescheduleStart] = useKeptDraft(
        `${rescheduleKey}start`,
        '',
    );
    const [rescheduleEnd, setRescheduleEnd] = useKeptDraft(
        `${rescheduleKey}end`,
        '',
    );
    const [rescheduleReason, setRescheduleReason] = useKeptDraft(
        `${rescheduleKey}reason`,
        '',
    );
    // The version the open form was filled from. A refused save brings the newer
    // version with it; sending that one would overwrite the other change.
    const [rescheduleVersion, setRescheduleVersion] = useState(job.version);
    const [rescheduleError, setRescheduleError] = useState<string | null>(null);
    const [rescheduleFieldErrors, setRescheduleFieldErrors] = useState<
        Record<string, string>
    >({});
    const [reschedulePending, setReschedulePending] = useState(false);
    const rescheduleReasonId = useId();
    const rescheduleStartId = useId();
    const rescheduleEndId = useId();
    const [anotherDispatchOpen, setAnotherDispatchOpen] = useState(false);
    const [anotherStart, setAnotherStart] = useState('');
    const [anotherEnd, setAnotherEnd] = useState('');
    const [anotherError, setAnotherError] = useState<string | null>(null);
    const [anotherFieldErrors, setAnotherFieldErrors] = useState<
        Record<string, string>
    >({});
    const [anotherPending, setAnotherPending] = useState(false);
    const anotherStartId = useId();
    const anotherEndId = useId();

    return {
        arrival,
        flash,
        errors,
        auth,
        pageUrl,
        personnelCandidates,
        assetCandidates,
        personnelPage,
        assetPage,
        candidatesReady,
        failedCandidateProps,
        reloadCandidateProps,
        evaluatedVersion,
        candidatesStale,
        candidateError,
        form,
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
        isDraftRestored,
        droppedChoices,
        shouldReviewRestored,
        reviewRestoredPersonnel,
        reviewRestoredAssets,
        clearSelections,
        unchecked,
        savedCount,
        confirmAndLeave,
        leaveTarget,
        setLeaveTarget,
        leaveQuestion,
        reopenRequestKey,
        setReopenRequestKey,
        cancelRequestKey,
        setCancelRequestKey,
        activationRequest,
        activateConfirmOpen,
        setActivateConfirmOpen,
        activationBlocked,
        assignMode,
        setAssignMode,
        prevJobId,
        setPrevJobId,
        prevPageUrl,
        setPrevPageUrl,
        pinOpen,
        setPinOpen,
        requirementsOpen,
        setRequirementsOpen,
        rentalCancelOpen,
        setRentalCancelOpen,
        rentalCancelReason,
        setRentalCancelReason,
        rentalCancelError,
        setRentalCancelError,
        rentalCancelPending,
        setRentalCancelPending,
        rentalCancelReasonId,
        rentalCancelErrorId,
        rentalCancelTextareaRef,
        gptBusy,
        setGptBusy,
        gptError,
        setGptError,
        gptPollingCycle,
        setGptPollingCycle,
        gptPollingStoppedFor,
        setGptPollingStoppedFor,
        gptAcceptOpen,
        setGptAcceptOpen,
        gptRejectOpen,
        setGptRejectOpen,
        gptModalTrigger,
        setGptModalTrigger,
        rescheduleOpen,
        setRescheduleOpen,
        rescheduleStart,
        setRescheduleStart,
        rescheduleEnd,
        setRescheduleEnd,
        rescheduleReason,
        setRescheduleReason,
        rescheduleVersion,
        setRescheduleVersion,
        rescheduleError,
        setRescheduleError,
        rescheduleFieldErrors,
        setRescheduleFieldErrors,
        reschedulePending,
        setReschedulePending,
        rescheduleReasonId,
        rescheduleStartId,
        rescheduleEndId,
        anotherDispatchOpen,
        setAnotherDispatchOpen,
        anotherStart,
        setAnotherStart,
        anotherEnd,
        setAnotherEnd,
        anotherError,
        setAnotherError,
        anotherFieldErrors,
        setAnotherFieldErrors,
        anotherPending,
        setAnotherPending,
        anotherStartId,
        anotherEndId,
    };
}

export type DispatchDetailPageLocalState = ReturnType<
    typeof useDispatchDetailPageState
>;
