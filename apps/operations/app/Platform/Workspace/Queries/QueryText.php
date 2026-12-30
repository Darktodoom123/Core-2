<?php

declare(strict_types=1);

namespace App\Platform\Workspace\Queries;

final class QueryText
{
    /** Trimmed filter text. A query value like `?search[]=x` arrives as a list and counts as absent. */
    public static function from(mixed $value): string
    {
        return is_string($value) ? trim($value) : '';
    }
}
