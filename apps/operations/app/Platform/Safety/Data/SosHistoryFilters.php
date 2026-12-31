<?php

declare(strict_types=1);

namespace App\Platform\Safety\Data;

/** What the SOS history list was asked for. Days are Manila calendar days. */
final readonly class SosHistoryFilters
{
    public function __construct(
        public ?string $search,
        public string $outcome,
        public ?string $from,
        public ?string $to,
        public bool $includeOpen,
        public int $page,
    ) {}
}
