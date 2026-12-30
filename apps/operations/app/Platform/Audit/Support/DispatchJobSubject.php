<?php

declare(strict_types=1);

namespace App\Platform\Audit\Support;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Models\AuditEvent;
use Illuminate\Support\Collection;

/** Audit rows about a dispatch, under every class name history recorded it by. */
final class DispatchJobSubject
{
    public const TYPES = ['App\\Models\\DispatchJob', DispatchJob::class, 'dispatch_job'];

    /**
     * @param  Collection<int, AuditEvent>  $events
     * @return Collection<string, string> reference keyed by job id
     */
    public static function references(Collection $events): Collection
    {
        $ids = $events
            ->whereIn('subject_type', self::TYPES)
            ->pluck('subject_id')
            ->filter(static fn (mixed $id): bool => ctype_digit((string) $id))
            ->unique()
            ->values();

        if ($ids->isEmpty()) {
            return collect();
        }

        return DispatchJob::withTrashed()
            ->whereKey($ids->all())
            ->pluck('reference', 'id')
            ->mapWithKeys(static fn (mixed $reference, int|string $id): array => [(string) $id => (string) $reference]);
    }
}
