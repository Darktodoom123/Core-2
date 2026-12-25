import { AlertTriangle, Check, Clock, LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { normalizeConflicts } from '@/lib/gpt-advice';
import type { DispatchAdvisoryCardProps } from './advisory-card-helpers';

export function useDispatchAdvisoryCard({
    jobId,
    recommendation: rec,
    automatic,
    busy,
    canRequest,
    canReview,
    canRetry,
    canViewHistory = false,
    error,
    manualAssignmentUrl,
    pollingStopped = false,
    onRequest,
    onRetry,
    onRefreshStatus,
    onReview,
    onReject,
    details,
    appliedNotice,
    embedded = false,
}: DispatchAdvisoryCardProps) {
    const manualUrl = manualAssignmentUrl;
    const queued = rec?.status === 'draft';
    const processing = rec?.status === 'processing';
    const pending = busy || queued || processing;

    const currentRecKey = rec
        ? `${rec.id}:${rec.context_hash}:${rec.status}`
        : null;
    const defaultPersonnelIds = (rec?.proposed_personnel ?? [])
        .filter((person) => !person.optional)
        .map((person) => person.user_id);
    const defaultAssetIds = (rec?.proposed_assets ?? [])
        .filter((asset) => !asset.optional)
        .map((asset) => asset.operational_asset_id);
    const [selectionState, setSelectionState] = useState<{
        recKey: string | null;
        personnelIds: number[];
        assetIds: number[];
    }>(() => ({
        recKey: currentRecKey,
        personnelIds: defaultPersonnelIds,
        assetIds: defaultAssetIds,
    }));
    const selectedPersonnelIds =
        selectionState.recKey === currentRecKey
            ? selectionState.personnelIds
            : defaultPersonnelIds;
    const selectedAssetIds =
        selectionState.recKey === currentRecKey
            ? selectionState.assetIds
            : defaultAssetIds;
    const [clockNow, setClockNow] = useState(() => Date.now());
    const [elapsedState, setElapsedState] = useState<{
        key: string | null;
        seconds: number;
    }>({ key: currentRecKey, seconds: 0 });
    const elapsedSeconds =
        pending && elapsedState.key === currentRecKey
            ? elapsedState.seconds
            : 0;

    const togglePersonnel = (userId: number) => {
        setSelectionState((prev) => {
            const currentIds =
                prev.recKey === currentRecKey
                    ? prev.personnelIds
                    : defaultPersonnelIds;
            const currentAssets =
                prev.recKey === currentRecKey ? prev.assetIds : defaultAssetIds;

            return {
                recKey: currentRecKey,
                personnelIds: currentIds.includes(userId)
                    ? currentIds.filter((id) => id !== userId)
                    : [...currentIds, userId],
                assetIds: currentAssets,
            };
        });
    };

    const toggleAsset = (assetId: number) => {
        setSelectionState((prev) => {
            const currentIds =
                prev.recKey === currentRecKey ? prev.assetIds : defaultAssetIds;
            const currentPersonnel =
                prev.recKey === currentRecKey
                    ? prev.personnelIds
                    : defaultPersonnelIds;

            return {
                recKey: currentRecKey,
                personnelIds: currentPersonnel,
                assetIds: currentIds.includes(assetId)
                    ? currentIds.filter((id) => id !== assetId)
                    : [...currentIds, assetId],
            };
        });
    };

    const selectedPersonnelCount = selectedPersonnelIds.length;
    const selectedAssetCount = selectedAssetIds.length;
    const totalSelected = selectedPersonnelCount + selectedAssetCount;
    const conflicts = normalizeConflicts(rec?.conflicts);
    const hasConflicts = conflicts.length > 0;

    useEffect(() => {
        if (!pending) {
            return;
        }

        const timer = window.setInterval(() => {
            setElapsedState((prev) => ({
                key: currentRecKey,
                seconds: prev.key === currentRecKey ? prev.seconds + 1 : 1,
            }));
        }, 1000);

        return () => {
            window.clearInterval(timer);
        };
    }, [currentRecKey, pending]);

    useEffect(() => {
        if (!rec?.expires_at || rec.status === 'accepted') {
            return;
        }

        const targetMs = Date.parse(rec.expires_at);

        if (!Number.isFinite(targetMs)) {
            return;
        }

        const remainingMs = targetMs - Date.now();

        if (remainingMs <= 0) {
            const immediate = window.setTimeout(
                () => setClockNow(Date.now()),
                0,
            );

            return () => window.clearTimeout(immediate);
        }

        const timer = window.setTimeout(
            () => setClockNow(Date.now()),
            Math.min(remainingMs + 1, 2_147_483_647),
        );

        return () => window.clearTimeout(timer);
    }, [rec?.expires_at, rec?.status]);

    const isDecided =
        rec?.status === 'accepted' ||
        rec?.status === 'rejected' ||
        rec?.status === 'failed';
    const isProlonged = pending && elapsedSeconds >= 25;
    const expiresAt = rec?.expires_at ? Date.parse(rec.expires_at) : null;
    const expired =
        !isDecided &&
        (rec?.is_expired ||
            rec?.status === 'expired' ||
            (expiresAt !== null &&
                Number.isFinite(expiresAt) &&
                expiresAt <= clockNow));
    const stale = !isDecided && (rec?.is_stale || rec?.status === 'stale');
    const ready =
        rec?.status === 'pending_review' && !expired && !stale && !pending;
    const accepted = rec?.status === 'accepted';
    const personnel = rec?.proposed_personnel ?? [];
    const assets = rec?.proposed_assets ?? [];
    const hasResources = personnel.length > 0 || assets.length > 0;
    const hideProposalContent =
        pending || expired || stale || rec?.status === 'rejected';
    const showResources = !hideProposalContent && hasResources;
    const status = pending
        ? processing
            ? 'Checking resources'
            : 'Queued'
        : expired
          ? 'Expired'
          : stale
            ? 'Needs refresh'
            : accepted
              ? 'Applied'
              : rec?.status === 'failed'
                ? 'Unavailable'
                : rec?.status === 'rejected'
                  ? 'Declined'
                  : ready
                    ? 'Ready to review'
                    : automatic
                      ? 'Automatic'
                      : 'On request';
    const title = pending
        ? processing
            ? 'Finding suitable resources'
            : 'Suggestion queued'
        : expired || stale
          ? 'Refresh before applying'
          : rec?.status === 'failed'
            ? 'Suggestion unavailable'
            : rec?.status === 'rejected'
              ? 'Suggestion declined'
              : accepted
                ? 'Resource plan applied'
                : ready
                  ? hasResources
                      ? 'Suggested resources'
                      : 'No resources proposed'
                  : 'Waiting for a suggestion';
    const description = pending
        ? processing
            ? 'Checking crew availability, equipment fit, and scheduling conflicts.'
            : 'The resource check is queued. Your suggestion will appear here when ready.'
        : expired || stale
          ? 'Availability may have changed. Request a fresh suggestion before assigning resources.'
          : rec?.status === 'failed'
            ? rec.error_message ||
              'The resource check could not finish. Try again or review assignments manually.'
            : rec?.status === 'rejected'
              ? 'You can request another suggestion or choose resources in the assignment workspace.'
              : accepted
                ? 'This suggestion was confirmed. Review current assignments in the job details.'
                : ready
                  ? hasResources
                      ? 'Review the proposed crew and equipment in the assignment picker.'
                      : 'Review the advisory notes or choose resources in the assignment workspace.'
                  : automatic
                    ? 'Eligible jobs are checked automatically. Crew and equipment suggestions will appear here when ready.'
                    : 'Request a resource check to find suitable crew and equipment for this job.';
    const retry = Boolean(rec?.is_retryable && canRetry);
    const allowRequest = !pending && !ready && !retry && canRequest;
    const canRefreshExpired = (expired || stale) && (canRetry || canRequest);

    const badgeVariant = pending
        ? processing
            ? 'bg-brand-soft text-brand-strong'
            : 'bg-surface-subtle text-ink-soft'
        : ready || accepted
          ? 'border border-line bg-surface-subtle text-success-strong'
          : expired || stale
            ? 'border-line bg-surface-subtle text-ink-soft'
            : rec?.status === 'failed'
              ? 'bg-danger-soft text-danger-strong'
              : 'bg-surface-subtle text-ink-soft';

    const badgeIcon = processing ? (
        <LoaderCircle
            className="h-3 w-3 motion-safe:animate-spin"
            aria-hidden="true"
        />
    ) : ready || accepted ? (
        <Check className="h-3 w-3" aria-hidden="true" />
    ) : expired || stale ? (
        <span
            className="h-1.5 w-1.5 rounded-full bg-warning-strong"
            aria-hidden="true"
        />
    ) : rec?.status === 'failed' ? (
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
    ) : (
        <Clock className="h-3 w-3" aria-hidden="true" />
    );

    return {
        jobId,
        rec,
        automatic,
        busy,
        canRequest,
        canReview,
        canRetry,
        canViewHistory,
        error,
        manualAssignmentUrl,
        pollingStopped,
        onRequest,
        onRetry,
        onRefreshStatus,
        onReview,
        onReject,
        details,
        appliedNotice,
        embedded,
        manualUrl,
        queued,
        processing,
        pending,
        currentRecKey,
        defaultPersonnelIds,
        defaultAssetIds,
        selectionState,
        setSelectionState,
        selectedPersonnelIds,
        selectedAssetIds,
        clockNow,
        setClockNow,
        elapsedState,
        setElapsedState,
        elapsedSeconds,
        togglePersonnel,
        toggleAsset,
        selectedPersonnelCount,
        selectedAssetCount,
        totalSelected,
        conflicts,
        hasConflicts,
        isDecided,
        isProlonged,
        expiresAt,
        expired,
        stale,
        ready,
        accepted,
        personnel,
        assets,
        hasResources,
        hideProposalContent,
        showResources,
        status,
        title,
        description,
        retry,
        allowRequest,
        canRefreshExpired,
        badgeVariant,
        badgeIcon,
    };
}

export type DispatchAdvisoryCardState = ReturnType<
    typeof useDispatchAdvisoryCard
>;
