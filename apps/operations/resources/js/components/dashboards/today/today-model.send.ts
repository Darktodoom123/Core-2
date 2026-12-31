import { TODAY_URL } from '@/components/dashboards/manager/manager-dashboard-model';
import {
    assignUrl,
    lacksPlan,
    notSentTag,
} from '@/components/workspace/dispatch-desk/dispatch-desk-helpers';
import type { DispatchJobViewModel } from '@/types/workspace';
import { joinFacts, startLabel } from './today-model.helpers';
import type { DoNowItem } from './today-model.helpers';

/** Due by tomorrow but never activated: ready, or short of its resource plan. */
export function readyToSendItems(
    jobs: DispatchJobViewModel[],
    now: number,
): DoNowItem[] {
    return jobs.flatMap((job) => {
        const tag = notSentTag(job);
        const unplanned = lacksPlan(job);
        const step = unplanned
            ? 'Add the resource plan'
            : 'Review and activate';

        return tag === null
            ? []
            : [
                  {
                      key: `send-${job.id}`,
                      jobId: job.id,
                      also: tag,
                      tone: 'warning',
                      icon: 'readiness',
                      title: unplanned
                          ? `${job.reference} is not sent: its resource plan is missing`
                          : `${job.reference} is ready but not sent`,
                      facts: joinFacts([job.title, job.site, job.client]),
                      when: startLabel(job, now),
                      actionLabel: unplanned
                          ? `${step} for ${job.reference}`
                          : `${step} ${job.reference}`,
                      action: {
                          kind: 'link',
                          label: step,
                          href: assignUrl(job, TODAY_URL),
                      },
                  } satisfies DoNowItem,
              ];
    });
}
