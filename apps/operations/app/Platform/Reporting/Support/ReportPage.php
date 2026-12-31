<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Support;

/** The page details every report table returns. */
final class ReportPage
{
    public const SIZE = 25;

    /** @return array{current_page: int, last_page: int, per_page: int, total: int} */
    public static function meta(int $page, int $total): array
    {
        return [
            'current_page' => $page,
            'last_page' => max(1, (int) ceil($total / self::SIZE)),
            'per_page' => self::SIZE,
            'total' => $total,
        ];
    }
}
