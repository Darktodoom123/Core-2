import type { UserRound } from 'lucide-react';
import { AlarmClock, MapPin } from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
    PlaceViewModel,
    SosEscalationContactSummary,
    SosIncidentViewModel,
} from '@/types/workspace';
import type { SosPressViewModel } from '@/types/workspace-sos';
import { useSosNow } from './sos-clock';
import {
    describeSosRepeat,
    escalationSecondsUntilDue,
    formatSosAge,
    formatSosClock,
    formatSosPressTime,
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

export function LiveAge({ value }: { value: string }) {
    const now = useSosNow();

    return <span>{formatSosAge(value, now)}</span>;
}

export function PressedAgain({
    incident,
    className,
}: {
    incident: Pick<SosIncidentViewModel, 'last_repeat_at'>;
    className?: string;
}) {
    const now = useSosNow();
    const text = describeSosRepeat(incident, now);

    return text ? <p className={className}>{text}</p> : null;
}

/** What the operator sent with each press, newest first (BR-SOS-009). */
export function SosPresses({
    presses,
    repeatCount,
}: {
    presses: SosPressViewModel[];
    repeatCount: number;
}) {
    const now = useSosNow();
    const unlisted = repeatCount + 1 - presses.length;

    return (
        <div className="border-b border-line px-4 py-3 md:px-5">
            <h3
                id="sos-presses-heading"
                className="text-xs font-semibold text-ink-soft"
            >
                SOS presses
            </h3>
            <ol
                aria-labelledby="sos-presses-heading"
                className="mt-1 divide-y divide-line"
            >
                {presses
                    .map((press, index) => (
                        <li key={`${press.at}-${index}`} className="py-2">
                            <p className="text-sm text-ink">
                                <span className="font-semibold tabular-nums">
                                    {formatSosPressTime(press.at, now)}
                                    {index === 0 && ' First alert'}
                                </span>
                                <span className="text-ink-soft">
                                    {' · '}
                                    {[
                                        press.category,
                                        press.dispatch_reference,
                                        press.unit_code,
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </span>
                            </p>
                            {press.note && (
                                <p className="mt-0.5 text-sm leading-6 break-words whitespace-pre-wrap text-ink">
                                    {press.note}
                                </p>
                            )}
                        </li>
                    ))
                    .reverse()}
            </ol>
            {unlisted > 0 && (
                <p className="mt-1 text-xs text-ink-soft">
                    {unlisted} more{' '}
                    {unlisted === 1 ? 'press is' : 'presses are'} saved.
                </p>
            )}
        </div>
    );
}

export function AcknowledgementCountdown({
    dueAt,
    escalatedAt,
}: {
    dueAt: string | null;
    escalatedAt: string | null;
}) {
    const now = useSosNow();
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
                    ? 'bg-danger text-surface'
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
