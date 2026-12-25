import type { NetworkMonitor } from '../connectivity/networkMonitor';
import type { LastServerViewStores } from '../hooks/useLastServerView';
import type {
    OutboxRepository,
    PayloadHasher,
} from '../storage/outboxRepository';
import type { TrackingPauseStore } from '../storage/trackingPauseStore';
import type { UnitLinkStore } from '../storage/unitLinkStore';

export interface AppNavigatorProps {
    networkMonitor?: NetworkMonitor;
    outboxHasher?: PayloadHasher;
    outboxRepository?: OutboxRepository;
    unitLinkStore?: UnitLinkStore;
    trackingPauseStore?: TrackingPauseStore;
    lastServerViewStores?: LastServerViewStores;
    /** Called once sign-in is settled and the first jobs answer is in. */
    onReady?: () => void;
}
