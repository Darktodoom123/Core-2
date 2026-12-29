import { dispatchDetailHref } from '@/components/dashboards/manager/manager-dashboard-model';
import {
    currentDelay,
    delayLength,
    lateReason,
} from '@/components/workspace/dispatch-desk/dispatch-desk-helpers';
import type { DispatchJobViewModel } from '@/types/workspace';
import { ago, joinFacts } from './today-model.helpers';
import type { DoNowItem } from './today-model.helpers';

/** Running jobs whose crew reported a delay. */
export function delayedItems(
    jobs: DispatchJobViewModel[],
    now: number,
): DoNowItem[] {
    return jobs.flatMap((job) => {
        const delay = currentDelay(job);

        if (delay === null) {
            return [];
        }

        const reported = ago(delay.reported_at, now);

        return [
            {
                key: `delayed-${job.id}`,
                jobId: job.id,
                also: `Delayed: ${delay.reason_label}`,
                tone: 'warning',
                icon: 'delayed',
                title: `${job.reference} is delayed: ${delay.reason_label}`,
                facts: joinFacts([
                    delayLength(delay),
                    reported ? `reported ${reported}` : null,
                    job.site,
                ]),
                when: null,
                actionLabel: `Open delayed dispatch ${job.reference}`,
                action: {
                    kind: 'link',
                    label: 'Open dispatch',
                    href: dispatchDetailHref(job.id),
                },
            } satisfies DoNowItem,
        ];
    });
}

/** Jobs not started, or still open, past their planned time. Information only. */
export function lateItems(
    jobs: DispatchJobViewModel[],
    now: number,
): DoNowItem[] {
    return jobs.flatMap((job) => {
        const reason = lateReason(job, now);

        if (reason === null) {
            return [];
        }

        return [
            {
                key: `late-${job.id}`,
                jobId: job.id,
                also: reason,
                tone: 'warning',
                icon: 'delayed',
                title: `${job.reference} is late`,
                facts: joinFacts([reason, job.site]),
                when: null,
                actionLabel: `Open late dispatch ${job.reference}`,
                action: {
                    kind: 'link',
                    label: 'Open dispatch',
                    href: dispatchDetailHref(job.id),
                },
            } satisfies DoNowItem,
        ];
    });
}
