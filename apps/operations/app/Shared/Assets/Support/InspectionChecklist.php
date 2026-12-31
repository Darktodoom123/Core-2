<?php

declare(strict_types=1);

namespace App\Shared\Assets\Support;

/**
 * Reads a workshop inspection checklist (BR-AST-004): the web sends
 * `{item: ticked}`, the phone API a list of `{id, label, status}`.
 */
final class InspectionChecklist
{
    public const STANDARD_ITEMS = ['brakes', 'steering', 'tires_or_tracks', 'hydraulics', 'lights_and_signals'];

    private const NOT_OK_STATUSES = ['critical', 'attention', 'failed', 'bad', 'pending'];

    private const OK_STATUSES = ['good', 'ok', 'pass', 'passed'];

    private const WORK_ORDER_KEY = '/^work_order_(\d+)$/';

    /**
     * Why this checklist cannot support a Passed result, or null when it can.
     * A phone may send its own list of items instead; the standard ones are not expected there.
     *
     * @param  array<array-key, mixed>  $checklist
     * @param  list<int>  $repairedOrderIds  blocking orders whose repair this inspection must confirm
     */
    public static function passedProblem(array $checklist, array $repairedOrderIds = [], bool $allowsPhoneList = false): ?string
    {
        $isPhoneList = $allowsPhoneList && array_is_list($checklist);
        $expected = [
            ...($isPhoneList ? [] : array_fill_keys(self::STANDARD_ITEMS, null)),
            ...array_fill_keys(array_map(static fn (int $id): string => "work_order_{$id}", $repairedOrderIds), null),
        ];
        $notTicked = array_filter(
            array_replace($expected, $isPhoneList ? self::byItem($checklist) : $checklist),
            $isPhoneList
                ? static fn (mixed $value): bool => ! self::isPhoneItemOk($value)
                : static fn (mixed $value): bool => $value !== true,
        );

        if ($notTicked === []) {
            return null;
        }

        $orderIds = array_map(self::workOrderId(...), array_keys($notTicked));

        if (in_array(null, $orderIds, true)) {
            $labels = implode(', ', self::labels($notTicked));

            return "Passed needs every checklist item ticked. Not ticked: {$labels}. Tick an item only if you checked it and it is OK, or choose Failed or Conditional.";
        }

        $numbers = implode(' and ', array_map(static fn (?int $id): string => "#{$id}", $orderIds));

        return count($orderIds) === 1
            ? "Confirm that the defect on work order {$numbers} is fixed, or choose Failed or Conditional."
            : "Confirm that the defects on work orders {$numbers} are fixed, or choose Failed or Conditional.";
    }

    /**
     * Whether the checklist says that this order's defect is fixed.
     *
     * @param  array<array-key, mixed>|null  $checklist
     */
    public static function confirmsRepair(?array $checklist, int $workOrderId): bool
    {
        $items = $checklist ?? [];
        $key = "work_order_{$workOrderId}";

        return array_is_list($items)
            ? self::isPhoneItemOk(self::byItem($items)[$key] ?? null)
            : ($items[$key] ?? null) === true;
    }

    /**
     * Items recorded as not OK. A checklist that was never recorded has none.
     *
     * @param  array<array-key, mixed>|null  $checklist
     * @return list<string>
     */
    public static function notOkItems(?array $checklist): array
    {
        return self::labels(array_filter($checklist ?? [], static function (mixed $value): bool {
            $status = is_array($value) ? ($value['status'] ?? null) : $value;

            return $status === false
                || (is_string($status) && in_array(strtolower($status), self::NOT_OK_STATUSES, true));
        }));
    }

    /** Only a status known to mean OK counts; an unknown or missing one does not. */
    private static function isPhoneItemOk(mixed $item): bool
    {
        $status = is_array($item) ? ($item['status'] ?? null) : null;

        return is_string($status) && in_array(strtolower($status), self::OK_STATUSES, true);
    }

    /**
     * The phone's list by item id. When an id comes twice, the entry that is not OK counts.
     *
     * @param  list<mixed>  $checklist
     * @return array<array-key, mixed>
     */
    private static function byItem(array $checklist): array
    {
        $items = [];
        foreach ($checklist as $index => $item) {
            $id = is_array($item) ? ($item['id'] ?? null) : null;
            $key = is_string($id) && $id !== '' ? $id : $index;
            if (! array_key_exists($key, $items) || self::isPhoneItemOk($items[$key])) {
                $items[$key] = $item;
            }
        }

        return $items;
    }

    /**
     * @param  array<array-key, mixed>  $items
     * @return list<string>
     */
    private static function labels(array $items): array
    {
        return array_map(self::label(...), array_keys($items), array_values($items));
    }

    private static function label(int|string $key, mixed $value): string
    {
        $orderId = self::workOrderId($key);

        if ($orderId !== null) {
            return "Defect on work order #{$orderId}";
        }

        $name = is_array($value) ? ($value['label'] ?? $value['id'] ?? null) : (is_string($key) ? $key : null);

        return is_string($name) && $name !== '' ? ucfirst(str_replace('_', ' ', $name)) : 'Unnamed item';
    }

    private static function workOrderId(int|string $key): ?int
    {
        return preg_match(self::WORK_ORDER_KEY, (string) $key, $match) === 1 ? (int) $match[1] : null;
    }
}
