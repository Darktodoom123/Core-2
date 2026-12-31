import { TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
    DispatchCrewCaution,
    PersonnelCandidateViewModel,
    SosIncidentViewModel,
} from '@/types/workspace';

const HOUR_LIMIT_LABELS: Record<string, string> = {
    hos_cap_reached_10h: 'Over 10 h today',
    hos_would_pass_10h: 'Would pass 10 h today',
};

/** Set when they are over the limit on the day of this job, or it takes them past it. */
export function hourLimitLabel(
    candidate: PersonnelCandidateViewModel,
): string | null {
    const danger = candidate.eligible
        ? candidate.warnings?.find(({ code }) => code in HOUR_LIMIT_LABELS)
        : undefined;

    return danger ? HOUR_LIMIT_LABELS[danger.code] : null;
}

export function HourLimitChip({ label }: { label: string }) {
    return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger-strong">
            <TriangleAlert className="size-3" aria-hidden="true" />
            {label}
        </span>
    );
}

/**
 * What to read before saving people who are picked: the dangers their rows show,
 * in the words used once they are saved. A warning; saving stays allowed.
 */
export function pickedDangers(
    people: PersonnelCandidateViewModel[],
    incidents: ReadonlyArray<SosIncidentViewModel>,
): string[] {
    return people.flatMap(({ id, name, eligible, warnings }) => [
        ...(eligible ? (warnings ?? []) : [])
            .filter(({ severity }) => severity === 'danger')
            .map(({ message }) => `${name}: ${message}`),
        ...(incidents.some((incident) => incident.worker.id === id)
            ? [`${name} has an active SOS`]
            : []),
    ]);
}

const SAYS_IT_ALL: ReadonlyArray<DispatchCrewCaution['code']> = [
    'open_sos',
    'extra_crew',
    'extra_equipment',
    'crane_type_not_covered',
];

/** One line that names the person and what will happen. */
export function cautionLine({
    code,
    name,
    message,
    summary,
    confirmed_by,
}: DispatchCrewCaution): string {
    const line = SAYS_IT_ALL.includes(code) ? summary : `${name}: ${message}`;

    return confirmed_by ? `${line} Checked by ${confirmed_by.name}.` : line;
}

export function dangerCautions(
    cautions: DispatchCrewCaution[] = [],
): DispatchCrewCaution[] {
    return cautions.filter(({ severity }) => severity === 'danger');
}

const TONES = {
    danger: 'border-danger/40 bg-danger-soft font-semibold text-danger-strong',
    warning: 'border-warning/40 bg-warning-soft text-warning-strong',
} as const;

/** What to know about the saved crew and units, dangers in their own box and first. */
export function CrewCautions({
    cautions = [],
    className,
}: {
    cautions?: DispatchCrewCaution[];
    className?: string;
}) {
    if (cautions.length === 0) {
        return null;
    }

    const groups = [
        { tone: 'danger', label: 'Crew dangers' },
        { tone: 'warning', label: 'Crew cautions' },
    ] as const;

    return (
        <div className={cn('space-y-2', className)}>
            {groups.map(({ tone, label }) => {
                const lines = cautions.filter(
                    ({ severity }) => severity === tone,
                );

                return lines.length === 0 ? null : (
                    <ul
                        key={tone}
                        aria-label={label}
                        data-crew-cautions={tone}
                        className={cn(
                            'space-y-1 rounded-lg border px-3 py-2 text-sm',
                            TONES[tone],
                        )}
                    >
                        {lines.map((caution) => (
                            <li
                                key={`${caution.user_id}-${caution.code}-${caution.summary}`}
                                className="flex items-start gap-2"
                            >
                                <TriangleAlert
                                    className="mt-0.5 size-4 shrink-0"
                                    aria-hidden="true"
                                />
                                <span className="min-w-0 break-words">
                                    {cautionLine(caution)}
                                </span>
                            </li>
                        ))}
                    </ul>
                );
            })}
        </div>
    );
}
