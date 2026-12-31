<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Data;

use App\Modules\Assignment\Support\CraneTypeCheck;
use App\Platform\Audit\Models\AuditEvent;

/**
 * A manager's recorded word that a person may operate a job's cranes. It holds
 * for the same job, person, crane types and certificates only (BR-ASG-009).
 *
 * @phpstan-import-type CraneOperator from CraneTypeState
 */
final readonly class RecordedCraneTypeConfirmation
{
    /**
     * @param  list<string>  $craneTypes
     * @param  list<string>  $certificateNames
     */
    private function __construct(
        private int $userId,
        private array $craneTypes,
        private array $certificateNames,
        public string $confirmedBy,
        public ?string $confirmedAt,
    ) {}

    public static function fromEvent(AuditEvent $event): self
    {
        return new self(
            (int) ($event->after['user_id'] ?? 0),
            CraneTypeCheck::types((array) ($event->after['job_crane_types'] ?? [])),
            array_values((array) ($event->after['certificate_names'] ?? [])),
            $event->actor->name,
            $event->occurred_at?->toIso8601String(),
        );
    }

    /**
     * @param  CraneOperator  $operator
     * @param  list<string>  $craneTypes
     */
    public function isFor(array $operator, array $craneTypes): bool
    {
        return $this->isAbout($operator) && $this->craneTypes === CraneTypeCheck::types($craneTypes);
    }

    /** @param  CraneOperator  $operator */
    public function covers(array $operator, string $craneType): bool
    {
        return $this->isAbout($operator) && in_array($craneType, $this->craneTypes, true);
    }

    /** @param  CraneOperator  $operator */
    private function isAbout(array $operator): bool
    {
        return $this->userId === $operator['user_id'] && $this->certificateNames === $operator['names'];
    }
}
