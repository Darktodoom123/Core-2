import type { UserRound } from 'lucide-react';
import { AlarmClock, MapPin } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import type {
    PlaceViewModel,
    SosEscalationContactSummary,
    SosIncidentViewModel,
} from '@/types/workspace';
import {
    escalationSecondsUntilDue,
    formatSosAge,
    formatSosClock,
} from './sos-helpers';
import { useSosPlaceName } from './use-sos-place-name';

export interface SosIncidentDetailProps {
    incident: SosIncidentViewModel | null;
    escalationContacts?: SosEscalationContactSummary[];
    hideLocationMap?: boolean;
}

export function HeaderPlace({
    latitude,
    longitude,
    place: serverPlace,
    fallback,
    onDark = false,
}: {
    latitude: number | null | undefined;
    longitude: number | null | undefined;
    place?: PlaceViewModel | null;
    fallback: string | null;
    onDark?: boolean;
}) {
    const place = useSosPlaceName(latitude, longitude, serverPlace);
    const text =
        place.status === 'ready'
            ? [
                  place.primary,
                  place.secondary?.split(', ').slice(0, 3).join(', '),
              ]
                  .filter(Boolean)
                  .join(' · ')
            : place.status === 'loading'
              ? 'Finding address…'
              : place.status === 'none'
                ? fallback
                    ? `No GPS fix · job site: ${fallback}`
                    : 'No GPS fix'
                : null;

    if (!text) {
        return null;
    }

    return (
        <p
            className={cn(
                'mt-1 inline-flex items-start gap-1.5 text-sm font-medium',
                onDark ? 'text-white' : 'text-ink',
            )}
        >
            <MapPin
                className={cn(
                    'mt-0.5 h-4 w-4 shrink-0',
                    onDark ? 'text-white/90' : 'text-danger',
                )}
                aria-hidden="true"
            />
            <span>{text}</span>
        </p>
    );
}

export function firstName(name: string): string {
    return name.trim().split(/\s+/)[0] || 'worker';
}

function useNow(intervalMs = 1000): number {
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), intervalMs);

        return () => clearInterval(timer);
    }, [intervalMs]);

    return now;
}

export function LiveAge({ value }: { value: string }) {
    const now = useNow();

    return <span>{formatSosAge(value, now)}</span>;
}

export function AcknowledgementCountdown({
    dueAt,
    escalatedAt,
}: {
    dueAt: string | null;
    escalatedAt: string | null;
}) {
    const now = useNow();
    const due = dueAt ? new Date(dueAt).getTime() : Number.NaN;

    if (Number.isNaN(due)) {
        return null;
    }

    const remaining = escalationSecondsUntilDue(due, now);
    const overdue = remaining <= 0;

    return (
        <p
            className={cn(
                'mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold tabular-nums',
                overdue
                    ? 'bg-danger text-danger-contrast'
                    : remaining <= 60
                      ? 'bg-warning-soft text-warning-strong'
                      : 'bg-surface text-ink ring-1 ring-line',
            )}
            role="timer"
            aria-live="off"
        >
            <AlarmClock className="h-4 w-4" aria-hidden="true" />
            {overdue
                ? escalatedAt
                    ? `Escalated · unacknowledged for ${formatSosClock(-remaining)} past deadline`
                    : `Acknowledgement overdue by ${formatSosClock(-remaining)}`
                : `Acknowledge within ${formatSosClock(remaining)}`}
        </p>
    );
}

export function DetailPair({
    icon: Icon,
    label,
    value,
    className,
}: {
    icon?: typeof UserRound;
    label: string;
    value: string;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'grid grid-cols-[minmax(8rem,0.75fr)_minmax(0,1.25fr)] gap-3 border-b border-line py-2 text-sm',
                className,
            )}
        >
            <dt className="inline-flex items-center gap-1.5 text-ink-soft">
                {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
                {label}
            </dt>
            <dd className="min-w-0 font-medium break-words text-ink">
                {value}
            </dd>
        </div>
    );
}
