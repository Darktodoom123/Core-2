import { useId } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { actionLinkClass } from '@/components/ui/button';
import { formatWhen } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { pumpTimeSource } from '../fuel-helpers';

/** One question of the weekly summary: a heading, a short note and its answer. */
export function WeeklyFuelSection({
    title,
    note,
    children,
}: {
    title: string;
    note?: ReactNode;
    children: ReactNode;
}) {
    const id = useId();

    return (
        <section
            aria-labelledby={id}
            className="space-y-3 border-b border-line px-4 py-4 sm:px-5"
        >
            <div>
                <h3 id={id} className="text-sm font-semibold text-ink">
                    {title}
                </h3>
                {note && <p className="mt-0.5 text-xs text-ink-soft">{note}</p>}
            </div>
            {children}
        </section>
    );
}

/** How a refuel in the summary opens its fuel request. */
export interface OpenFuelRequest {
    href: (requestId: number) => string;
    open: (requestId: number) => void;
}

/** When a refuel that was logged late was really pumped. */
export function PumpedLine({
    pumpedAt,
    isProxyRecorded,
}: {
    pumpedAt: string | null | undefined;
    isProxyRecorded: boolean | undefined;
}) {
    if (!pumpedAt) {
        return null;
    }

    return (
        <span className="block basis-full text-xs text-ink-soft tabular-nums">
            {`Pumped ${formatWhen(pumpedAt)} (${pumpTimeSource(isProxyRecorded)})`}
        </span>
    );
}

/** "Logged Wed 18 Nov, 12:00 · FUEL-REQ-105", opening the request behind a refuel. */
export function RefuelLink({
    id,
    requestId,
    reference,
    recordedAt,
    onOpen,
}: {
    id: string;
    requestId: number;
    reference: string;
    recordedAt: string | null;
    onOpen: OpenFuelRequest;
}) {
    const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
            return;
        }

        event.preventDefault();
        onOpen.open(requestId);
    };

    return (
        <a
            id={id}
            href={onOpen.href(requestId)}
            onClick={handleClick}
            className={cn(
                actionLinkClass,
                'shrink flex-wrap gap-x-1.5 underline',
            )}
        >
            <span className="tabular-nums">{`Logged ${formatWhen(recordedAt)}`}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono break-all">{reference}</span>
        </a>
    );
}
