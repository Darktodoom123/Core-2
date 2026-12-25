import type { AppNavigatorProps } from './appNavigatorTypes';
import { useAssetContext } from './state/useAssetContext';
import { useDutyStatus } from './state/useDutyStatus';
import { useFieldStatusRefresh } from './state/useFieldStatusRefresh';
import { useJobsAndPush } from './state/useJobsAndPush';
import { useNavigatorCore } from './state/useNavigatorCore';
import { useOutboxSyncAndSos } from './state/useOutboxSyncAndSos';
import { useRentalHandover } from './state/useRentalHandover';
import { useTrackingAndAssignments } from './state/useTrackingAndAssignments';
import { useUnitLocationAndSos } from './state/useUnitLocationAndSos';

export function useAppNavigatorState({
    networkMonitor,
    outboxHasher,
    outboxRepository,
    unitLinkStore,
    trackingPauseStore,
    lastServerViewStores,
    onReady,
}: AppNavigatorProps) {
    const props = {
        networkMonitor,
        outboxHasher,
        outboxRepository,
        unitLinkStore,
        trackingPauseStore,
        lastServerViewStores,
        onReady,
    };
    const navigatorCore = useNavigatorCore(props);
    const unitLocationAndSos = useUnitLocationAndSos({
        ...props,
        ...navigatorCore,
    });
    const jobsAndPush = useJobsAndPush({
        ...navigatorCore,
        ...unitLocationAndSos,
    });
    const fieldStatusRefresh = useFieldStatusRefresh({
        ...navigatorCore,
        ...unitLocationAndSos,
    });
    const outboxSyncAndSos = useOutboxSyncAndSos({
        ...navigatorCore,
        ...unitLocationAndSos,
        ...jobsAndPush,
        ...fieldStatusRefresh,
    });
    const dutyStatus = useDutyStatus({
        ...navigatorCore,
        ...unitLocationAndSos,
        ...jobsAndPush,
        ...outboxSyncAndSos,
    });
    const trackingAndAssignments = useTrackingAndAssignments({
        ...navigatorCore,
        ...unitLocationAndSos,
        ...jobsAndPush,
        ...outboxSyncAndSos,
        ...dutyStatus,
    });
    const rentalHandover = useRentalHandover({
        ...navigatorCore,
        ...jobsAndPush,
        ...outboxSyncAndSos,
        ...dutyStatus,
    });
    const assetContext = useAssetContext({
        ...props,
        ...navigatorCore,
        ...unitLocationAndSos,
        ...fieldStatusRefresh,
        ...outboxSyncAndSos,
        ...dutyStatus,
        ...trackingAndAssignments,
    });

    return {
        ...props,
        ...navigatorCore,
        ...unitLocationAndSos,
        ...jobsAndPush,
        ...fieldStatusRefresh,
        ...outboxSyncAndSos,
        ...dutyStatus,
        ...trackingAndAssignments,
        ...rentalHandover,
        ...assetContext,
    };
}

export type AppNavigatorState = ReturnType<typeof useAppNavigatorState>;
