import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import type {
    DispatchAvailabilityViewModel,
    DispatchResourceRequirements,
} from '@/types/workspace';
import { AVAILABILITY_MAX_DAYS } from './use-dispatch-availability';
import type { AvailabilityState } from './use-dispatch-availability';

const PERSONNEL_NAMES = [
    ['crane_operator', 'crane operator'],
    ['driver', 'driver'],
] as const;

const ASSET_NAMES = [
    ['mobile_crane', 'mobile crane'],
    ['tower_crane', 'tower crane'],
    ['crane', 'crane'],
    ['truck', 'truck'],
    ['vehicle', 'vehicle'],
    ['equipment', 'other unit'],
] as const;

export interface AvailabilityLine {
    key: string;
    text: string;
    isShort: boolean;
}

function countLine(
    key: string,
    name: string,
    count: { free: number; total: number; not_ready?: number } | undefined,
    wanted: number | null,
): AvailabilityLine | null {
    if (!count || wanted === 0) {
        return null;
    }

    const isShort = wanted !== null && count.free < wanted;

    const notReady = count.not_ready
        ? `, ${count.not_ready} can't be sent yet`
        : '';

    return {
        key,
        text: `${count.free} of ${count.total} ${name}${count.total === 1 ? '' : 's'}${notReady}${isShort ? `, ${wanted} needed` : ''}`,
        isShort,
    };
}

/**
 * One line per requested type. Without a request (an order that names no crew
 * or unit type) every type the fleet has is listed, and none reads as short.
 */
export function availabilityLines(
    data: DispatchAvailabilityViewModel,
    requested?: DispatchResourceRequirements,
): AvailabilityLine[] {
    const lines = [
        ...ASSET_NAMES.map(([kind, name]) =>
            countLine(
                kind,
                name,
                requested || data.assets[kind]?.total
                    ? data.assets[kind]
                    : undefined,
                requested ? (requested.assets[kind] ?? 0) : null,
            ),
        ),
        ...PERSONNEL_NAMES.map(([type, name]) =>
            countLine(
                type,
                name,
                data.personnel[type],
                requested ? (requested.personnel[type] ?? 0) : null,
            ),
        ),
    ];

    return lines.filter((line): line is AvailabilityLine => line !== null);
}

export function hasRequest(requested: DispatchResourceRequirements): boolean {
    return [
        ...Object.values(requested.personnel),
        ...Object.values(requested.assets),
    ].some((count) => (count ?? 0) > 0);
}

const WAITING_TEXT = {
    no_window: 'Choose a start and end time to see what is free.',
    wrong_order: 'The end must be after the start to see what is free.',
    too_long: `Availability can be checked for up to ${AVAILABILITY_MAX_DAYS} days at a time.`,
    loading: 'Checking who and what is free…',
} as const;

function readySentence(lines: AvailabilityLine[]): string {
    return `Free then: ${lines.map((line) => line.text).join(' · ')}`;
}

/** Read out once, when an answer is in; never while the form is being filled. */
export function AvailabilityAnnouncer({
    state,
    requested,
}: {
    state: AvailabilityState;
    requested?: DispatchResourceRequirements;
}) {
    const lines =
        state.status === 'ready'
            ? availabilityLines(state.data, requested)
            : [];

    return (
        <p className="sr-only" role="status">
            {lines.length > 0 && readySentence(lines)}
            {state.status === 'error' && 'Availability could not be checked.'}
        </p>
    );
}

/** What is free in the chosen window. It informs; it reserves nothing. */
export function AvailabilityHint({
    state,
    requested,
    className,
}: {
    state: AvailabilityState;
    requested?: DispatchResourceRequirements;
    className?: string;
}) {
    const isWaitingForNeeds =
        requested !== undefined &&
        !hasRequest(requested) &&
        (state.status === 'loading' || state.status === 'ready');
    const lines =
        state.status === 'ready'
            ? availabilityLines(state.data, requested)
            : [];
    const isShort = lines.some((line) => line.isShort);

    return (
        <section
            aria-label="Availability"
            className={cn(
                'rounded-xl border px-4 py-3.5 text-[13px] leading-[19px]',
                isShort
                    ? 'border-warning/40 bg-warning-soft'
                    : 'border-line bg-surface-subtle',
                className,
            )}
        >
            {isWaitingForNeeds ? (
                <p className="text-ink-soft">
                    Add the crew or equipment you need to see what is free.
                </p>
            ) : state.status === 'error' ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-ink">
                        Availability could not be checked. You can still save.
                    </p>
                    <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={state.retry}
                    >
                        Try again
                    </Button>
                </div>
            ) : state.status === 'ready' ? (
                <>
                    <p className="flex items-start gap-2 font-semibold text-ink tabular-nums">
                        {isShort && (
                            <TriangleAlert
                                className="mt-0.5 size-4 shrink-0 text-warning"
                                aria-hidden="true"
                            />
                        )}
                        <span className="min-w-0">
                            {lines.length > 0
                                ? readySentence(lines)
                                : 'No crew or equipment is recorded for this yet.'}
                        </span>
                    </p>
                    <p className="mt-1 text-ink-soft">
                        Nothing is reserved until you assign.
                    </p>
                </>
            ) : (
                <p className="text-ink-soft">{WAITING_TEXT[state.status]}</p>
            )}
        </section>
    );
}
