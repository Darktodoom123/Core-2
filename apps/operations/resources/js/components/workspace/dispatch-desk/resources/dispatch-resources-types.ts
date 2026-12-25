import type {
    AssetViewModel,
    DispatchJobViewModel,
    DispatchResourceUserViewModel,
} from '@/types/workspace';
import type { DispatchResourcesState } from './use-dispatch-resources';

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
    /** Optional externally-controlled resource tab (used by M15 Assign). */
    controlledKind?: 'people' | 'assets';
    /** On its own page (Assign) renders the Penpot M15 table + docked 400px inspector. */
    fullPage?: boolean;
}

export interface DispatchResourcesFullPageProps {
    state: DispatchResourcesState;
}
