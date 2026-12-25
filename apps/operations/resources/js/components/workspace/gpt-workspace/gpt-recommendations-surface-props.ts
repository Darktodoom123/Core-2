import type {
    GptRecommendationViewModel,
    PaginationMeta,
    WorkspaceCapabilities,
    WorkspaceSection,
} from '@/types/workspace';

export interface GptRecommendationsSurfaceProps {
    recommendations?: GptRecommendationViewModel[];
    historyPagination?: PaginationMeta;
    selectedRecommendation?: GptRecommendationViewModel | null;
    capabilities: WorkspaceCapabilities;
    onSectionChange?: (section: WorkspaceSection) => void;
}
