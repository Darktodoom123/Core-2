import type { DispatchDetailPageProps } from '@/types/workspace';
import type { PersonnelPrefillViewModel } from '@/types/workspace-planning';

// The page props as the hook body sees them: renamed bindings, defaults applied.
export interface DispatchDetailPageInputs {
    job: DispatchDetailPageProps['job'];
    personnelCandidatePage: DispatchDetailPageProps['personnel_candidates'];
    assetCandidatePage: DispatchDetailPageProps['asset_candidates'];
    activation: DispatchDetailPageProps['activation'];
    execution: DispatchDetailPageProps['execution'];
    capabilities: DispatchDetailPageProps['capabilities'];
    project_context: DispatchDetailPageProps['project_context'];
    advice_prefill: DispatchDetailPageProps['advice_prefill'];
    suggestion_prefill: DispatchDetailPageProps['suggestion_prefill'];
    advice_notice: DispatchDetailPageProps['advice_notice'];
    personnel_prefill: PersonnelPrefillViewModel | null | undefined;
    pending_approval: DispatchDetailPageProps['pending_approval'];
    latest_gpt_recommendation: DispatchDetailPageProps['latest_gpt_recommendation'];
    navigation: Exclude<DispatchDetailPageProps['navigation'], undefined>;
    badges: DispatchDetailPageProps['badges'];
    timeline: Exclude<DispatchDetailPageProps['timeline'], undefined>;
    assignment_activity: Exclude<
        DispatchDetailPageProps['assignment_activity'],
        undefined
    >;
}
