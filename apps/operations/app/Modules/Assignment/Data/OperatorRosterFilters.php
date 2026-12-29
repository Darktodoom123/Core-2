<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Data;

use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

final readonly class OperatorRosterFilters
{
    public const string TIMEZONE = 'Asia/Manila';

    /** In the order the roster lists them. */
    public const array STATES = ['blocked', 'ready', 'check', 'unavailable'];

    /** @param  CarbonImmutable  $day  00:00 Manila */
    private function __construct(
        public ?string $search,
        public ?string $state,
        public CarbonImmutable $day,
        public int $page,
    ) {}

    /** @return array<string, list<mixed>> */
    public static function rules(): array
    {
        return [
            'search' => ['bail', 'nullable', 'string', 'max:80'],
            'state' => ['bail', 'nullable', 'string', Rule::in(['all', ...self::STATES])],
            'date' => ['bail', 'nullable', 'string', 'date_format:Y-m-d', 'after_or_equal:2000-01-01', 'before:2100-01-01'],
            'page' => ['bail', 'nullable', 'integer', 'min:1', 'max:100000'],
        ];
    }

    /** @param  array<string, mixed>  $values  already checked against rules() */
    public static function from(array $values): self
    {
        $search = trim((string) ($values['search'] ?? ''));
        $state = $values['state'] ?? null;
        $date = $values['date'] ?? null;

        return new self(
            $search === '' ? null : $search,
            is_string($state) && $state !== 'all' ? $state : null,
            is_string($date) ? CarbonImmutable::parse($date, self::TIMEZONE)->startOfDay() : CarbonImmutable::today(self::TIMEZONE),
            max(1, (int) ($values['page'] ?? 1)),
        );
    }

    /** The Assign page address uses `operator_*` names; a value that is not valid counts as absent. */
    public static function fromAddress(Request $request): self
    {
        $values = [];
        foreach (array_keys(self::rules()) as $name) {
            $values[$name] = $request->query("operator_{$name}");
        }
        $refused = Validator::make($values, self::rules())->errors()->keys();

        return self::from(array_diff_key($values, array_flip($refused)));
    }

    public function isToday(): bool
    {
        return $this->day->isSameDay(CarbonImmutable::now(self::TIMEZONE));
    }
}
