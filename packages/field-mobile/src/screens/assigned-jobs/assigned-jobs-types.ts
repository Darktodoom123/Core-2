import type { DvirReadinessStatus } from '../../components/home/unit-card';
import type { HomeTile } from '../../components/layout/home-tile-grid';
import type { FieldApiClient } from '../../services/apiClient';
import type { TapNotice } from '../../services/notification-tap-notice';
import type {
    DispatchJob,
    DispatchStatus,
    DutyStatus,
    OutboxCommand,
    ReportDelayPayload,
    ShiftInfo,
    StandbyReason,
    WeatherTelemetry,
} from '../../types/index';

export interface AssignedJobsListScreenProps {
    jobs: DispatchJob[];
    selectedJobId?: number | null;
    outboxCommands: OutboxCommand[];
    isLoading: boolean;
    isOnline?: boolean | null;
    userName?: string | null;
    userRole?: string | null;
    shiftInfo?: ShiftInfo;
    locationSharingActive?: boolean;
    /** Set while home shows a saved view after an offline start. */
    lastServerViewAt?: string | null;
    locationTrackingError?: string | null;
    error?: string | null;
    /** Why a tapped notification could not open its job. */
    tapNotice?: TapNotice | null;
    onDismissTapNotice?: () => void;
    onSosHoldComplete: () => void;
    sosDisabled?: boolean;
    onRefresh: () => void;
    onSelectJob?: (jobId: number) => void;
    onAcceptAssignment?: (
        jobId: number,
        assignmentId: number,
        version: number,
    ) => void;
    onRejectAssignment?: (
        jobId: number,
        assignmentId: number,
        reason: string,
        version: number,
    ) => void;
    onTransitionStatus?: (
        jobId: number,
        nextStatus: DispatchStatus,
        version: number,
    ) => void;
    onChangeDutyStatus?: (
        dutyStatus: DutyStatus,
        standbyReason?: StandbyReason,
        remarks?: string,
    ) => void;
    onOpenDvir?: (mode?: 'pre_trip' | 'post_trip') => void;
    onOpenHos?: () => void;
    onOpenDocuments?: () => void;
    onOpenVehicle?: () => void;
    onOpenFuel?: () => void;
    onOpenForms?: () => void;
    onReleaseUnit?: (assetCode: string) => void;
    isUnitLinked?: boolean;
    linkedAssetCode?: string | null;
    linkedAssetName?: string | null;
    onLinkUnit?: (assetCode: string) => void;
    dvirStatus?: DvirReadinessStatus | 'passed';
    /** Asks dispatch for a replacement; the phone never switches units itself. */
    onRequestReplacement?: (note: string) => void;
    /** False when there is no job to send a replacement request with. */
    canRequestReplacement?: boolean;
    preTripDefectLockout?: boolean;
    onOpenRental?: () => void;
    onToggleLocationSharing?: () => void;
    onLogout?: () => void;
    onSyncNow?: () => void;
    onRetryCommand?: (commandId: string) => void;
    onDiscardCommand?: (commandId: string) => void;
    onAcknowledgeUnresolved?: (commandId: string) => void;
    onAcceptServerState?: (commandId: string) => void;
    onRetryNewVersion?: (commandId: string, newVersion: number) => void;
    onReportDelay?: (
        jobId: number,
        payload: ReportDelayPayload,
    ) => Promise<void> | void;
    weather?: WeatherTelemetry | null;
    isLoadingWeather?: boolean;
    weatherError?: string | null;
    onRefreshWeather?: () => void;
    apiClient?: FieldApiClient;
    onOpenProfile?: () => void;
    onOpenAccountSettings?: () => void;
    lastSuccessfulSyncAt?: string | null;
    isAuthenticated?: boolean;
    onRecaptureAttachment?: (commandId: string, oldUri: string) => void;
}

export type TileId =
    'hos' | 'dvir' | 'documents' | 'vehicle' | 'fuel' | 'forms' | 'rental';

export type TileItem = HomeTile<TileId>;
