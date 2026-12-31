<?php

declare(strict_types=1);

namespace App\Shared\Support;

/** Typed search text as a literal substring for `LOWER(column) LIKE ? ESCAPE '!'`. */
final class LikePattern
{
    public static function contains(string $search): string
    {
        return '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower(trim($search))).'%';
    }
}
