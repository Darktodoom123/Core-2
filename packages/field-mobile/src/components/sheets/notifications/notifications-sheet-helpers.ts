import type { DispatchJob, OutboxCommand } from '../../../types/index';

export interface NotificationsSheetProps {
    visible: boolean;
    onClose: () => void;
    queuedCount?: number;
    failedCount?: number;
    conflictCount?: number;
    pendingResponseCount?: number;
    failedCommands?: OutboxCommand[];
    pendingJobs?: DispatchJob[];
    onRetryCommand?: (id: string) => void;
    onDiscardCommand?: (id: string) => void;
    onSyncNow?: () => void;
    onAcceptJob?: (jobId: number) => void;
    onDeclineJob?: (jobId: number) => void;
    isOnline?: boolean | null;
    /**
     * When false the sheet lists only items for the operator from other
     * people (assignments awaiting a response). Sync failures and queued
     * actions are left to the status pill and the outbox sheet.
     */
    includeSyncItems?: boolean;
}

export interface CommandDisplayInfo {
    title: string;
    description: string;
    badgeLabel: string;
}

export const getCommandDisplayInfo = (
    cmd: OutboxCommand,
): CommandDisplayInfo => {
    switch (cmd.type) {
        case 'activate_sos':
            return {
                title: 'Emergency SOS alert failed to send',
                description:
                    cmd.error?.message ||
                    'Your SOS distress signal could not reach dispatch. Tap Retry immediately or call dispatch directly.',
                badgeLabel: 'Critical Alert',
            };
        case 'submit_job_report':
            return {
                title: 'Job report upload failed',
                description:
                    cmd.error?.message ||
                    'Your submitted report is saved locally on this device. Tap Retry to upload.',
                badgeLabel: 'Sync Failed',
            };
        case 'transition_status':
            return {
                title: 'Status update failed',
                description:
                    cmd.error?.message ||
                    'Unable to synchronize job status with dispatch. Tap Retry.',
                badgeLabel: 'Sync Failed',
            };
        case 'respond_assignment':
            return {
                title: 'Assignment response failed',
                description:
                    cmd.error?.message ||
                    'Your job response could not be delivered to dispatch. Tap Retry.',
                badgeLabel: 'Sync Failed',
            };
        default:
            return {
                title: `Action needs review: ${cmd.type.replaceAll('_', ' ')}`,
                description:
                    cmd.error?.message ||
                    'This action could not be synchronized with dispatch.',
                badgeLabel: 'Failed',
            };
    }
};
