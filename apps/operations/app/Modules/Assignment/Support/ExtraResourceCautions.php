<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Support;

use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Services\DispatchResourceRequirements;
use Illuminate\Support\Collection;

/**
 * Says before activation that more people or units are saved than the typed plan
 * asks for. The plan is a minimum (FR-DSP-011), so this never blocks.
 *
 * @phpstan-type ExtraCaution array{user_id: null, name: '', code: 'extra_crew'|'extra_equipment', severity: 'warning', message: string, summary: string}
 */
final class ExtraResourceCautions
{
    /** @return list<ExtraCaution> */
    public static function for(DispatchJob $job): array
    {
        if (! in_array($job->status, [DispatchStatus::Draft, DispatchStatus::PendingApproval, DispatchStatus::Scheduled], true)) {
            return [];
        }

        $plan = $job->resource_requirements;

        return [
            ...self::side('extra_crew', $plan['personnel'] ?? null, $job->personnelAssignments->whereNull('active_until'), DispatchResourceRequirements::PERSONNEL_TYPES),
            ...self::side('extra_equipment', $plan['assets'] ?? null, $job->assetAssignments->whereNull('active_until'), DispatchResourceRequirements::ASSET_TYPES),
        ];
    }

    /**
     * @param  'extra_crew'|'extra_equipment'  $code
     * @param  Collection<int, mixed>  $assignments
     * @param  list<string>  $types
     * @return list<ExtraCaution>
     */
    private static function side(string $code, mixed $quantities, Collection $assignments, array $types): array
    {
        if (! is_array($quantities) || array_sum($quantities) === 0) {
            return [];
        }

        $cautions = [];
        foreach ($types as $type) {
            $asked = (int) ($quantities[$type] ?? 0);
            $assigned = $assignments->where('assignment_type', $type)->count();
            if ($assigned <= $asked) {
                continue;
            }

            $text = sprintf('%d %s %s assigned; the job asks for %s', $assigned, self::noun($type, $assigned), $assigned === 1 ? 'is' : 'are', $asked === 0 ? 'none' : $asked);
            $cautions[] = ['user_id' => null, 'name' => '', 'code' => $code, 'severity' => 'warning', 'message' => $text, 'summary' => $text];
        }

        return $cautions;
    }

    private static function noun(string $type, int $count): string
    {
        $noun = $type === 'equipment' ? 'equipment item' : str_replace('_', ' ', $type);

        return $count === 1 ? $noun : "{$noun}s";
    }
}
