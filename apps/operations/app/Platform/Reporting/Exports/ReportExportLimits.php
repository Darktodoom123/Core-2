<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Exports;

use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Tracking\Exceptions\TrackingServiceUnavailableException;
use Illuminate\Validation\ValidationException;

/** Checks the size of an export before it is queued (FR-EXP-003). The job keeps its own guard. */
final class ReportExportLimits
{
    public const CSV_ROWS = 10000;

    public const PDF_ROWS = 1000;

    public function __construct(private readonly ReportExportCatalog $catalog) {}

    /**
     * `rows` is null when the tracking service cannot be reached to count them.
     *
     * @param  array<string, mixed>  $filters
     * @return array{rows: int|null, limit: array{csv: int, pdf: int}, ok: array{csv: bool, pdf: bool}, message: array{csv: string|null, pdf: string|null}, date_basis: string}
     */
    public function estimate(User $user, ReportExportType $type, array $filters): array
    {
        $dataset = $this->catalog->dataset($type);
        $rows = $this->countRows($dataset, $user, $filters);

        return [
            'rows' => $rows,
            'limit' => ['csv' => self::CSV_ROWS, 'pdf' => self::PDF_ROWS],
            'ok' => ['csv' => ($rows ?? 0) <= self::CSV_ROWS, 'pdf' => ($rows ?? 0) <= self::PDF_ROWS],
            'message' => ['csv' => self::message('csv', $rows), 'pdf' => self::message('pdf', $rows)],
            'date_basis' => $dataset->dateBasisLabel(),
        ];
    }

    /**
     * @param  array<string, mixed>  $filters
     *
     * @throws ValidationException when the file would be too large
     */
    public function assertFits(User $user, ReportExportType $type, string $format, array $filters): void
    {
        $message = self::message($format, $this->countRows($this->catalog->dataset($type), $user, $filters));
        if ($message !== null) {
            throw ValidationException::withMessages(['format' => $message]);
        }
    }

    /** @param array<string, mixed> $filters */
    private function countRows(ReportExportDataset $dataset, User $user, array $filters): ?int
    {
        try {
            return $dataset->count($user, $filters);
        } catch (TrackingServiceUnavailableException) {
            return null;
        }
    }

    private static function message(string $format, ?int $rows): ?string
    {
        if ($rows === null || $rows <= ($format === 'pdf' ? self::PDF_ROWS : self::CSV_ROWS)) {
            return null;
        }

        return match (true) {
            $rows > self::CSV_ROWS => 'This report has more than '.number_format(self::CSV_ROWS).' rows, the most a file can hold. Choose a shorter range.',
            default => 'This report has '.number_format($rows).' rows. A PDF holds at most '.number_format(self::PDF_ROWS).'. Choose CSV or a shorter range.',
        };
    }
}
