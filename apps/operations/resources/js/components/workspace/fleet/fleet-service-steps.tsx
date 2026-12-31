import { Check } from 'lucide-react';
import type { ServiceStep } from '@/components/workspace/fleet/fleet-next-step';
import { cn } from '@/lib/utils';

const STATE_WORDS: Record<ServiceStep['state'], string> = {
    done: 'Done',
    now: 'Now',
    later: 'Later',
};

/** The way back to service, in order, with the step the unit is on. */
export function FleetServiceSteps({
    assetCode,
    steps,
}: {
    assetCode: string;
    steps: ServiceStep[];
}) {
    return (
        <ol
            aria-label={`Steps to return ${assetCode} to service`}
            className="space-y-2 border-t border-line px-3 py-3"
        >
            {steps.map((step, index) => (
                <li
                    key={step.label}
                    aria-current={step.state === 'now' ? 'step' : undefined}
                    className="flex items-start gap-2.5"
                >
                    <span
                        className={cn(
                            'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums',
                            step.state === 'done'
                                ? 'border-transparent bg-success-soft text-success-strong'
                                : step.state === 'now'
                                  ? 'border-ink text-ink'
                                  : 'border-line text-ink-soft',
                        )}
                        aria-hidden="true"
                    >
                        {step.state === 'done' ? (
                            <Check className="size-3.5" />
                        ) : (
                            index + 1
                        )}
                    </span>
                    <div className="min-w-0 flex-1">
                        <p
                            className={cn(
                                'text-sm',
                                step.state === 'now'
                                    ? 'font-semibold text-ink'
                                    : 'text-ink-soft',
                            )}
                        >
                            {step.label}
                        </p>
                        <p className="text-xs leading-5 break-words text-ink-soft">
                            {step.detail}
                        </p>
                    </div>
                    <span className="shrink-0 text-xs font-medium text-ink-soft">
                        {STATE_WORDS[step.state]}
                    </span>
                </li>
            ))}
        </ol>
    );
}
