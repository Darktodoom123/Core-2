import type {
    AssetViewModel,
    DispatchJobViewModel,
    DispatchResourceUserViewModel,
} from '@/types/workspace';

export interface ResourceRow {
    id: number;
    name: string;
    detail: string;
    status: string;
    unrecorded: boolean;
    warning: boolean;
    commitments: DispatchJobViewModel[];
    hasOverlap: boolean;
    user?: DispatchResourceUserViewModel;
    asset?: AssetViewModel;
}

export interface DispatchResourcesProps {
    users: DispatchResourceUserViewModel[];
    assets: AssetViewModel[];
    jobs: DispatchJobViewModel[];
    initialDate: string;
    initialQuery?: string;
    returnTo: string;
    refreshing: boolean;
    selectedJob?: DispatchJobViewModel | null;
    onSelectJob?: (id: number) => void;
    /** On its own page (Assign > Equipment): unit table + docked 400px inspector. */
    fullPage?: boolean;
}
