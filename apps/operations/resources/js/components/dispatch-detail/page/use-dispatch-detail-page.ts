import type { DispatchDetailPageProps } from '@/types/workspace';
import type { PersonnelPrefillViewModel } from '@/types/workspace-planning';
import { useDispatchDetailPageActions } from './use-dispatch-detail-page-actions';
import { useDispatchDetailPageState } from './use-dispatch-detail-page-state';

export function useDispatchDetailPage({
    job,
    personnel_candidates: personnelCandidatePage,
    asset_candidates: assetCandidatePage,
    activation,
    execution,
    capabilities,
    project_context,
    advice_prefill,
    suggestion_prefill,
    advice_notice,
    pending_approval,
    latest_gpt_recommendation,
    navigation = [],
    badges,
    timeline = [],
    assignment_activity = [],
    personnel_prefill,
}: DispatchDetailPageProps & {
    personnel_prefill?: PersonnelPrefillViewModel | null;
}) {
    // React Compiler cannot compile the dispatch detail page's conditional value blocks, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

    const props = {
        job,
        personnelCandidatePage,
        assetCandidatePage,
        activation,
        execution,
        capabilities,
        project_context,
        advice_prefill,
        suggestion_prefill,
        advice_notice,
        pending_approval,
        latest_gpt_recommendation,
        navigation,
        badges,
        timeline,
        assignment_activity,
        personnel_prefill,
    };
    const dispatchDetailPageState = useDispatchDetailPageState(props);
    const dispatchDetailPageActions = useDispatchDetailPageActions({
        ...props,
        ...dispatchDetailPageState,
    });

    return {
        ...props,
        ...dispatchDetailPageState,
        ...dispatchDetailPageActions,
    };
}

export type DispatchDetailPageState = ReturnType<typeof useDispatchDetailPage>;
