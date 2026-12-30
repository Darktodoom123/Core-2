<?php

namespace App\Platform\Reporting\Exports;

use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use Generator;

interface ReportExportDataset
{
    public function type(): ReportExportType;

    public function authorize(User $actor): bool;

    /** Which date of a record decides whether it is in the period, in the reader's words. */
    public function dateBasisLabel(): string;

    /** @return list<string> */
    public function headers(): array;

    /**
     * How many rows the file would have.
     *
     * @param  array<string, mixed>  $filters
     */
    public function count(User $actor, array $filters): int;

    /** @param array<string, mixed> $filters
     * @return Generator<int, list<string|int|float|null>>
     */
    public function rows(User $actor, array $filters): Generator;

    /**
     * The totals shown above the same report on screen, as label and value.
     *
     * @param  array<string, mixed>  $filters
     * @return list<array{0: string, 1: string|int|float|null}>
     */
    public function summary(User $actor, array $filters): array;
}
