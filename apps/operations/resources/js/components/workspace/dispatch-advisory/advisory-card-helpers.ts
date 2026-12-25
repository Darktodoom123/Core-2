import type { ReactNode } from 'react';
import type { GptRecommendationViewModel } from '@/types/workspace';

export interface DispatchAdvisoryCardProps {
    jobId: number;
    recommendation?: GptRecommendationViewModel;
    automatic: boolean;
    busy: boolean;
    canRequest: boolean;
    canReview: boolean;
    canRetry: boolean;
    canViewHistory?: boolean;
    error: string | null;
    manualAssignmentUrl?: string;
    pollingStopped?: boolean;
    onRequest: () => void;
    onRetry: () => void;
    onRefreshStatus?: () => void;
    onReview: (
        selectedPersonnelIds?: number[],
        selectedAssetIds?: number[],
    ) => void;
    onReject: () => void;
    details?: ReactNode;
    appliedNotice?: string | null;
    embedded?: boolean;
}

export function getInitials(name?: string | null): string {
    if (!name) {
        return '';
    }

    const clean = name.trim();

    if (!clean) {
        return '';
    }

    const parts = clean.split(/\s+/);

    if (parts.length === 1) {
        return parts[0].substring(0, 2).toUpperCase();
    }

    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
