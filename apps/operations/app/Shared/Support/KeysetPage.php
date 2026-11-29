<?php

namespace App\Shared\Support;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;

/**
 * Newest-first keyset paging on `{column} desc, id desc` for office history
 * lists. The cursor travels as `before_id` + `before_{column}`; the response
 * carries `meta.total`, `meta.has_more` and `meta.next`.
 */
final class KeysetPage
{
    /**
     * @template TModel of Model
     *
     * @param  Builder<TModel>  $query  already filtered
     * @param  callable(TModel): array<string, mixed>  $serialize
     * @return array{data: list<array<string, mixed>>, meta: array{total: int, has_more: bool, next: array<string, int|string>|null}}
     */
    public static function respond(
        Builder $query,
        Request $request,
        string $column,
        callable $serialize,
        int $defaultLimit = 20,
        int $maxLimit = 50,
    ): array {
        $limit = min(max($request->integer('limit', $defaultLimit), 1), $maxLimit);
        $cursorKey = "before_{$column}";

        $total = (clone $query)->count();
        $page = clone $query;
        $page->orderByDesc($column)->orderByDesc('id');

        $beforeId = $request->integer('before_id') ?: null;
        $beforeValue = $request->query($cursorKey);
        if ($beforeId !== null && is_string($beforeValue) && $beforeValue !== '') {
            try {
                $before = CarbonImmutable::parse($beforeValue);
            } catch (\Throwable) {
                abort(422, 'The history cursor is invalid.');
            }

            $page->where(function (Builder $q) use ($column, $before, $beforeId): void {
                $q->where($column, '<', $before)
                    ->orWhere(fn (Builder $tie) => $tie->where($column, $before)->where('id', '<', $beforeId));
            });
        }

        $page->limit($limit + 1);
        // getModels + eagerLoadRelations is what get() does, but keeps TModel for analysis.
        $fetched = $page->getModels();
        $hasMore = count($fetched) > $limit;
        $records = array_slice($page->eagerLoadRelations($fetched), 0, $limit);

        $last = $records === [] ? null : $records[array_key_last($records)];
        $lastValue = $last?->getAttribute($column);

        return [
            'data' => array_map($serialize, $records),
            'meta' => [
                'total' => $total,
                'has_more' => $hasMore,
                'next' => $hasMore && $last !== null && $lastValue instanceof \DateTimeInterface ? [
                    'before_id' => (int) $last->getKey(),
                    $cursorKey => CarbonImmutable::instance($lastValue)->toIso8601String(),
                ] : null,
            ],
        ];
    }
}
