import { AlertTriangle, Ban, Clock } from 'lucide-react';
import type { ReactNode } from 'react';
import { CraneTypeNotStated } from '@/components/personnel/crane-type-confirmation';
import { CredentialLine } from '@/components/personnel/credential-line';
import { ActiveSosMark } from '@/components/sos/active-sos';
import { cn } from '@/lib/utils';
import type { PersonnelCandidateViewModel } from '@/types/workspace';
import { CandidateDay } from './candidate-day';
import { CandidateStateChip, RowTag } from './candidate-list';
import { hourLimitLabel } from './crew-caution';
import { DeclinedThisJobNote } from './declined-crew';
import { ConflictDetails, toCredentialLine } from './dispatch-detail-helpers';
import { personnelHasCaution } from './resource-picker.helpers';

const PILL =
    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium';
const NEUTRAL_PILL = 'border-line bg-surface-subtle text-ink';
const WARNING_PILL = 'border-warning/35 bg-warning-soft text-warning-strong';

export interface PersonnelCandidateRowProps {
    candidate: PersonnelCandidateViewModel;
    selected: boolean;
    canAssign: boolean;
    onToggle: (candidate: PersonnelCandidateViewModel) => void;
    /** A radio picks the one replacement; a checkbox adds to a crew. */
    control?: 'checkbox' | 'radio';
    disabled?: boolean;
    /** Already on this job, so not a choice here. */
    assigned?: boolean;
    /** Sits right after the control in the tab order. */
    afterControl?: ReactNode;
}

/** One person, the same for assigning and for reassigning. */
export function PersonnelCandidateRow({
    candidate,
    selected,
    canAssign,
    onToggle,
    control = 'checkbox',
    disabled = !candidate.eligible,
    assigned = false,
    afterControl,
}: PersonnelCandidateRowProps) {
    const isRadio = control === 'radio';
    const prefix = isRadio ? 'picker-personnel' : 'personnel';
    const detailsId = `${prefix}-${candidate.id}-details`;
    const inputId = `${prefix}-${candidate.id}-select`;
    const hasCaution = personnelHasCaution(candidate);
    const hourLimit = hourLimitLabel(candidate);
    // The roster calls the same people "Check availability first".
    const isUnsure =
        candidate.eligible && candidate.availability.value !== 'available';
    const rowState = !candidate.eligible
        ? 'blocked'
        : hourLimit
          ? 'danger'
          : hasCaution
            ? 'warning'
            : 'eligible';

    return (
        <li
            data-candidate-state={rowState}
            className={cn(
                // Holds the hidden text and the radio, so focusing them never scrolls a dialog.
                'relative flex min-h-row items-start gap-2.5 px-4 py-2.5 transition-colors max-lg:min-h-row-touch max-sm:flex-wrap',
                selected
                    ? 'bg-row-selected shadow-[inset_0_0_0_1px_var(--color-row-selected-border)]'
                    : 'hover:bg-surface-subtle/60',
            )}
            onClick={(event) => {
                const onControl = (event.target as HTMLElement).closest(
                    'input, label, button, a, summary, select, textarea',
                );

                if (isRadio && !disabled && !onControl) {
                    onToggle(candidate);
                }
            }}
        >
            {canAssign && (
                <span className="relative flex min-h-6 shrink-0 items-center">
                    <input
                        id={inputId}
                        type={control}
                        name={isRadio ? 'resource-replacement' : undefined}
                        checked={selected}
                        disabled={disabled}
                        onChange={() => onToggle(candidate)}
                        aria-label={
                            isRadio
                                ? `${selected ? 'Deselect' : 'Select'} ${candidate.name} as ${candidate.assignment_label}`
                                : undefined
                        }
                        aria-describedby={detailsId}
                        className="h-5 w-5 cursor-pointer accent-[var(--color-ink)] disabled:cursor-not-allowed"
                    />
                    {afterControl}
                </span>
            )}
            <div className="min-w-0 flex-1">
                <p className="text-sm leading-6 break-words">
                    <RowName
                        candidate={candidate}
                        inputId={canAssign ? inputId : null}
                    />{' '}
                    <span className="text-xs text-ink-soft">
                        {candidate.assignment_label}
                    </span>
                </p>
                <RowFacts candidate={candidate} id={detailsId} />
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1 pt-0.5 max-sm:w-full max-sm:flex-row max-sm:flex-wrap max-sm:pl-7.5">
                <ActiveSosMark workerId={candidate.id} />
                {assigned ? (
                    <span className="text-xs font-semibold text-ink-soft">
                        Assigned
                    </span>
                ) : (
                    <CandidateStateChip
                        eligible={candidate.eligible}
                        warning={hasCaution || isUnsure}
                        warningNote={
                            hasCaution
                                ? 'Caution'
                                : isUnsure
                                  ? 'Check availability'
                                  : undefined
                        }
                        hourLimit={hourLimit}
                    />
                )}
                {selected && <RowTag state="selected" />}
                {candidate.already_assigned && !selected && !assigned && (
                    <RowTag state="saved" />
                )}
            </div>
        </li>
    );
}

function RowName({
    candidate,
    inputId,
}: {
    candidate: PersonnelCandidateViewModel;
    inputId: string | null;
}) {
    if (inputId === null) {
        return <span className="font-semibold text-ink">{candidate.name}</span>;
    }

    return (
        <label
            htmlFor={inputId}
            className={cn(
                'cursor-pointer font-semibold',
                candidate.eligible ? 'text-ink' : 'text-ink-soft',
            )}
        >
            {candidate.name}
            <span className="sr-only"> as {candidate.assignment_label}</span>
        </label>
    );
}

function RowFacts({
    candidate,
    id,
}: {
    candidate: PersonnelCandidateViewModel;
    id: string;
}) {
    const warnings = candidate.warnings ?? [];

    return (
        <div id={id} className="mt-1 space-y-1 text-xs leading-5 text-ink-soft">
            <div className="flex flex-wrap items-center gap-1.5">
                <CredentialLine
                    credential={toCredentialLine(candidate.credential)}
                />
                {!candidate.on_job_now && (
                    <span
                        className={cn(
                            PILL,
                            candidate.availability.value === 'available'
                                ? NEUTRAL_PILL
                                : WARNING_PILL,
                        )}
                    >
                        Availability: {candidate.availability.label}
                    </span>
                )}
                <HoursToday candidate={candidate} />
            </div>
            <CraneTypeNotStated certificate={candidate.crane_certificate} />
            <CandidateDay candidate={candidate} />
            <DeclinedThisJobNote declined={candidate.declined_this_job} />
            {warnings.length > 0 && (
                <ul className="space-y-0.5 text-xs leading-4">
                    {warnings.map((warning) => (
                        <li
                            key={warning.code}
                            className={cn(
                                'flex items-start gap-1 font-medium break-words',
                                warning.severity === 'danger'
                                    ? 'text-danger-strong'
                                    : 'text-warning-strong',
                            )}
                        >
                            <AlertTriangle
                                className="mt-0.5 h-3 w-3 shrink-0"
                                aria-hidden="true"
                            />
                            <span>{warning.message}</span>
                        </li>
                    ))}
                </ul>
            )}
            {!candidate.eligible && (
                <ConflictDetails
                    reasons={candidate.reasons}
                    conflicts={candidate.schedule_conflicts}
                />
            )}
        </div>
    );
}

/** Left out when a warning line already states the hours. */
function HoursToday({ candidate }: { candidate: PersonnelCandidateViewModel }) {
    const hos = candidate.hos_summary;
    const saidByWarning = (candidate.warnings ?? []).some(({ code }) =>
        code.startsWith('hos_'),
    );

    if (!hos || saidByWarning) {
        return null;
    }

    // Hours of today say nothing about a job on another day.
    const counts = candidate.hos_applies_to_job !== false;
    const atCap = counts && hos.dole_limit_reached;
    const nearCap = counts && !atCap && hos.dole_warning;

    return (
        <span
            className={cn(
                PILL,
                'tabular-nums',
                atCap
                    ? 'border-danger/30 bg-danger-soft text-danger-strong'
                    : nearCap
                      ? WARNING_PILL
                      : NEUTRAL_PILL,
            )}
        >
            {atCap ? (
                <Ban className="h-3 w-3 shrink-0" aria-hidden="true" />
            ) : (
                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            )}
            {hos.hours_elapsed.toFixed(1)} / {hos.limit_cap_hours} h today
            {atCap ? ' · 10 h cap' : nearCap ? ' · 9 h warning' : ''}
        </span>
    );
}
