<?php

declare(strict_types=1);

namespace App\Platform\Workspace\Queries;

use Illuminate\Contracts\Database\Query\Expression;
use Illuminate\Database\Grammar;

/** A JSON value compared as a number (0 when absent), in the syntax of whichever database runs the query. */
final readonly class JsonInteger implements Expression
{
    /** @param string $path a column and keys such as `jobs.plan->crew->driver`; never user input */
    public function __construct(private string $path) {}

    public function getValue(Grammar $grammar): string
    {
        // NULL would make a negated comparison unknown and drop the row.
        return "COALESCE(CAST({$grammar->wrap($this->path)} AS INTEGER), 0)";
    }
}
