import { lazy } from 'react';

export const FieldExecutionWorkspace = lazy(() =>
    import('@/components/dispatch-detail/field-execution-workspace').then(
        (m) => ({ default: m.FieldExecutionWorkspace }),
    ),
);
export const LifecycleControlsPanel = lazy(() =>
    import('@/components/dispatch-detail/lifecycle-controls-panel').then(
        (m) => ({ default: m.LifecycleControlsPanel }),
    ),
);
export const ResourceRequirementEditor = lazy(() =>
    import('@/components/dispatch-resource-requirements/requirement-editor').then(
        (m) => ({ default: m.ResourceRequirementEditor }),
    ),
);
