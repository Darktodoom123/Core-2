import {
    formatClockTime,
    jobInterval,
} from '@/components/dashboards/manager/manager-dashboard-model';
import {
    isUnderWay,
    lacksPlan,
    missingTag,
} from '@/components/workspace/dispatch-desk/dispatch-desk-helpers';
import type { DispatchJobViewModel } from '@/types/workspace';
import { dayHint, joinFacts } from './today-model.helpers';
import type { DoNowItem } from './today-model.helpers';

/** What solves a dispatch's row: the lowest gives the row its words and action. */
export const LEAD = {
    declined: 0,
    missing: 1,
    unit: 2,
    overlap: 3,
    send: 4,
    delayed: 5,
    late: 6,
    review: 7,
} as const;

export interface DoNowEntry {
    rank: number;
    lead: number;
    item: DoNowItem;
    /** For a unit's row: the first start among the dispatches it holds back. */
    blocksStart?: number;
}

interface Row {
    rank: number;
    item: DoNowItem;
    start: number;
    urgent: boolean;
}

const SOON_MS = 3_600_000;

/** Missing, declined, blocked, double booked, unsent or late. */
const holdsBack = (lead: number) => lead <= LEAD.send || lead === LEAD.late;

/** "has no crew", "needs more equipment" or "has not been sent". */
function problemPhrase(lead: number, job: DispatchJobViewModel): string | null {
    if (lead === LEAD.send) {
        return lacksPlan(job)
            ? 'is not sent: its resource plan is missing'
            : 'has not been sent';
    }

    const tag = lead === LEAD.missing ? missingTag(job) : null;

    if (tag === null) {
        return null;
    }

    return tag.startsWith('Needs more')
        ? tag.replace('Needs', 'needs')
        : `has no ${tag.replace('Needs ', '').replace(' and ', ' or ')}`;
}

/** "17:00", or "yesterday 23:00" when that is not today. */
function startTime(start: number, now: number): string {
    const date = new Date(start);
    const hint = dayHint(date, now).replace(/^(Yesterday|Tomorrow)/, (day) =>
        day.toLowerCase(),
    );

    return `${hint}${formatClockTime(date)}`;
}

function oneRow(
    group: DoNowEntry[],
    job: DispatchJobViewModel | undefined,
    now: number,
): Row {
    const [first, ...rest] = [...group].sort(
        (left, right) => left.lead - right.lead,
    );
    const start = job ? jobInterval(job)?.start.getTime() : first.blocksStart;
    const waiting = !job || !isUnderWay(job);
    const overdue = waiting && start !== undefined && start <= now;
    const problem = overdue && job ? problemPhrase(first.lead, job) : null;
    const folded = [
        ...new Set(
            rest
                // "Should have started" already says it is late.
                .filter((entry) => !(overdue && entry.lead === LEAD.late))
                .map((entry) => entry.item.also ?? entry.item.title),
        ),
    ];
    const blocks =
        first.blocksStart !== undefined ||
        (job !== undefined && group.some((entry) => holdsBack(entry.lead)));
    const item: DoNowItem = {
        ...first.item,
        tone: group.some((entry) => entry.item.tone === 'danger')
            ? 'danger'
            : first.item.tone,
        ...(problem && job && start !== undefined
            ? {
                  title: `${job.reference} should have started ${startTime(start, now)} and ${problem}`,
                  when: null,
              }
            : {}),
        ...(folded.length > 0
            ? {
                  folded: joinFacts(folded),
                  facts: joinFacts([...folded, first.item.facts]),
              }
            : {}),
    };

    return {
        rank: Math.min(...group.map((entry) => entry.rank)),
        item,
        start: start ?? Number.NEGATIVE_INFINITY,
        urgent:
            blocks && waiting && start !== undefined && start <= now + SOON_MS,
    };
}

/**
 * One row per dispatch, in Today's order (FR-DSP-055), after SOS:
 * 1. A dispatch nobody has set off on that is held back (declined, missing crew
 *    or equipment, blocked unit, double booked, not sent) or late, and starts
 *    within the hour or should already have: earliest start first.
 * 2. Everything else by kind (`rank`), the nearest start first within a kind.
 */
export function orderRows(
    entries: DoNowEntry[],
    jobs: DispatchJobViewModel[],
    now: number,
): DoNowItem[] {
    const jobById = new Map(jobs.map((job) => [job.id, job]));
    // A double booking is about two dispatches: on its own it keeps its row.
    const haveOwnRow = new Set(
        entries
            .filter((entry) => entry.lead !== LEAD.overlap)
            .map((entry) => entry.item.jobId),
    );
    const groups = new Map<string, DoNowEntry[]>();

    for (const entry of entries) {
        const { jobId, key } = entry.item;
        const group =
            jobId !== undefined && haveOwnRow.has(jobId) ? `job-${jobId}` : key;

        groups.set(group, [...(groups.get(group) ?? []), entry]);
    }

    return [...groups.values()]
        .map((group, index) => {
            const jobId = group[0].item.jobId;

            return {
                ...oneRow(
                    group,
                    jobId === undefined ? undefined : jobById.get(jobId),
                    now,
                ),
                index,
            };
        })
        .sort(
            (left, right) =>
                Number(left.rank > 0) - Number(right.rank > 0) ||
                Number(right.urgent) - Number(left.urgent) ||
                (left.urgent && left.start - right.start) ||
                left.rank - right.rank ||
                (left.start === right.start ? 0 : left.start - right.start) ||
                left.index - right.index,
        )
        .map((row) => row.item);
}
