import { LifecycleAdminControls } from './lifecycle/lifecycle-admin-controls';
import { LifecycleCancelControls } from './lifecycle/lifecycle-cancel-controls';
import type { LifecycleControlsPanelProps } from './lifecycle/lifecycle-controls-types';
import { LifecycleEmergencyAbort } from './lifecycle/lifecycle-emergency-abort';
import { useLifecycleControls } from './lifecycle/use-lifecycle-controls';

export type { LifecycleControlsPanelProps } from './lifecycle/lifecycle-controls-types';

export function LifecycleControlsPanel(props: LifecycleControlsPanelProps) {
    const lifecycle = useLifecycleControls(props);
    const { canCancel, hasSecondaryAdminControls } = lifecycle;

    if (!canCancel && !hasSecondaryAdminControls) {
        return null;
    }

    return (
        <div className="space-y-3">
            <LifecycleCancelControls lifecycle={lifecycle} />

            <LifecycleAdminControls lifecycle={lifecycle} />

            <LifecycleEmergencyAbort lifecycle={lifecycle} />
        </div>
    );
}
