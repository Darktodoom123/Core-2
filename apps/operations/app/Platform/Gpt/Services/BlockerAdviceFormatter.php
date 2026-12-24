<?php

namespace App\Platform\Gpt\Services;

final class BlockerAdviceFormatter
{
    /** The verified facts the model may choose to show. The validator uses the same list. */
    public const FOCUS_KEYS = ['availability', 'credential', 'readiness', 'schedule_conflicts', 'activation_constraints'];

    /**
     * @param  array<string, mixed>  $context
     * @param  list<array{id: int, focus: string}>  $rankedOptions
     * @return array<string, mixed>
     */
    public function build(array $context, array $rankedOptions): array
    {
        $approved = array_column($context['options'] ?? [], null, 'id');
        $options = [];
        foreach ($rankedOptions as $ranked) {
            $option = $approved[$ranked['id']];
            $focus = $ranked['focus'];
            $explanation = match ($focus) {
                'availability' => $option['evidence']['availability'] === 'not_recorded'
                    ? 'Availability is not recorded. Confirm it before assigning.'
                    : 'Recorded availability: '.str_replace('_', ' ', (string) $option['evidence']['availability']).'.',
                'credential' => $option['evidence']['credential'] === 'valid'
                    ? 'The required credential is valid at the scheduled start.'
                    : 'No role-specific credential is required for this assignment.',
                'readiness' => 'Recorded asset readiness: '.str_replace('_', ' ', (string) $option['evidence']['readiness']).'.',
                'schedule_conflicts' => 'No overlapping commitment was found for the scheduled window.',
                'activation_constraints' => $option['evidence']['activation_constraints'] === []
                    ? 'No activation requirement is outstanding.'
                    : implode(' ', $option['evidence']['activation_constraints']),
                default => throw new \UnexpectedValueException('Unsupported blocker evidence key.'),
            };
            $options[] = [...$option, 'explanation' => $explanation];
        }

        $resource = str_replace('_', ' ', (string) ($context['blocker']['assignment_type'] ?? 'resource'));

        return [
            'version' => 1,
            'job_version' => $context['job']['version'],
            'blocker' => $context['blocker'],
            'summary' => $options === []
                ? "No eligible {$resource} was found. Review resources manually."
                : 'These options passed recorded eligibility checks. Other readiness checks still apply.',
            'options' => $options,
        ];
    }
}
