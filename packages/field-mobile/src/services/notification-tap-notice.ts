export type TapNoticeKind = 'cancelled' | 'offline' | 'reassigned';

/**
 * What Home tells the operator after a notification tap could not open the
 * job it named: it was cancelled, the phone was offline, or dispatch moved
 * the operator off it.
 */
export interface TapNotice {
    kind: TapNoticeKind;
    jobId: number;
    reference: string;
    title?: string | null;
    /** Offline only: runs the tap again once there is signal. */
    onRetry?: () => void;
}

export interface TapNoticeCopy {
    title: string;
    body: string;
}

export function tapNoticeCopy(notice: TapNotice): TapNoticeCopy {
    switch (notice.kind) {
        case 'cancelled': {
            const job = notice.title
                ? `${notice.reference} · ${notice.title}`
                : notice.reference;

            return {
                title: 'Job cancelled',
                body: `Dispatch cancelled ${job}. It's no longer on your schedule.`,
            };
        }
        case 'offline':
            return {
                title: "Can't open this job right now",
                body: "You're offline, so this job's latest details couldn't be checked.",
            };
        default:
            return {
                title: "You're no longer on this job",
                body: `Dispatch reassigned ${notice.reference}. Your current jobs are in Dispatch.`,
            };
    }
}
