type PhaseDispatchImpact = {
    id: number;
    reference: string;
    title: string;
    status: string;
    scheduled_start: string | null;
    scheduled_end: string | null;
};

type PhaseReservationConflict = {
    allocation_id: number;
    asset_id: number;
    asset_code: string | null;
    asset_name: string | null;
    kind: string;
    starts_at: string;
    ends_at: string;
    reason: string;
    message: string;
};

export type PhasePreview = {
    affected_dispatches: PhaseDispatchImpact[];
    affected_count: number;
    reservation_conflicts: PhaseReservationConflict[];
    baseline_resets_to_draft: boolean;
    consequence: string;
};

interface PhasePreviewState {
    preview: PhasePreview | null;
    loading: boolean;
    error: string;
}

type PhasePreviewAction =
    | { type: 'PREVIEW_START' }
    | { type: 'PREVIEW_SUCCESS'; preview: PhasePreview }
    | { type: 'PREVIEW_ERROR'; message: string };

export function phasePreviewReducer(
    state: PhasePreviewState,
    action: PhasePreviewAction,
): PhasePreviewState {
    switch (action.type) {
        case 'PREVIEW_START':
            return { preview: state.preview, loading: true, error: '' };
        case 'PREVIEW_SUCCESS':
            return { preview: action.preview, loading: false, error: '' };
        case 'PREVIEW_ERROR':
            return { preview: null, loading: false, error: action.message };
    }
}

export type AllocationPreview = {
    conflicts: string[];
    affected_shifts: Array<{ id: number; reference: string }>;
    consequence: string;
};
interface AllocationPreviewState {
    preview: AllocationPreview | null;
    loading: boolean;
    error: string;
}

type AllocationPreviewAction =
    | { type: 'PREVIEW_START' }
    | { type: 'PREVIEW_SUCCESS'; preview: AllocationPreview }
    | { type: 'PREVIEW_ERROR'; message: string }
    | { type: 'INVALIDATE_PREVIEW' };

export function allocationPreviewReducer(
    state: AllocationPreviewState,
    action: AllocationPreviewAction,
): AllocationPreviewState {
    switch (action.type) {
        case 'PREVIEW_START':
            return { preview: null, loading: true, error: '' };
        case 'PREVIEW_SUCCESS':
            return { preview: action.preview, loading: false, error: '' };
        case 'PREVIEW_ERROR':
            return { preview: null, loading: false, error: action.message };
        case 'INVALIDATE_PREVIEW':
            return { preview: null, loading: false, error: state.error };
    }
}
