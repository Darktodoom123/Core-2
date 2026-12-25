import type {
    AssetViewModel,
    ProjectPlanningViewModel,
} from '@/types/workspace';

export interface ProjectPlansProps {
    planning: ProjectPlanningViewModel;
    assets: AssetViewModel[];
}
