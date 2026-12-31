<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Http\Requests;

use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Support\ReportPeriod;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator as Validation;
use Illuminate\Validation\Validator;

/** The period and page every report takes (FR-RPT-001); each report adds who may open it and its own filters. */
abstract class ReportPeriodRequest extends FormRequest
{
    abstract protected function allows(User $user): bool;

    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User && $this->allows($user);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [...self::periodRules('from', 'to'), 'page' => ['bail', 'sometimes', 'nullable', 'integer', 'between:1,10000']];
    }

    /** @return array<string, list<string>> */
    public static function periodRules(string $from, string $to): array
    {
        $day = ['bail', 'nullable', 'string', 'date_format:Y-m-d', 'after_or_equal:2000-01-01', 'before:2100-01-01'];

        return [$from => [...$day, "required_with:{$to}"], $to => [...$day, "required_with:{$from}"]];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'from.required_with' => 'Choose both the first and the last day.',
            'to.required_with' => 'Choose both the first and the last day.',
            'from' => 'Choose a valid first day.',
            'to' => 'Choose a valid last day.',
            'page' => 'Choose a valid page.',
        ];
    }

    /** @return list<callable(Validator): void> */
    public function after(): array
    {
        return [fn (Validator $validator) => self::checkLength($validator, 'from', 'to')];
    }

    public static function checkLength(Validator $validator, string $from, string $to): void
    {
        $data = $validator->getData();
        if ($validator->errors()->hasAny([$from, $to]) || ! is_string($data[$from] ?? null) || ! is_string($data[$to] ?? null)) {
            return;
        }

        $days = ReportPeriod::day($data[$from])->diffInDays(ReportPeriod::day($data[$to]));
        if ($days < 0) {
            $validator->errors()->add($to, 'The last day must be the first day or later.');
        } elseif ($days >= ReportPeriod::MAX_DAYS) {
            $validator->errors()->add($to, 'Choose at most '.ReportPeriod::MAX_DAYS.' days.');
        }
    }

    /** The period of a history list that also works without one; null when neither day is given. */
    public static function optional(Request $request): ?ReportPeriod
    {
        return self::fromValid(self::periodValidator($request, 'from', 'to')->validate(), 'from', 'to');
    }

    /** The period in a page address; days that cannot be used are ignored, as the page's other filters are. */
    public static function fromAddress(Request $request, string $from, string $to): ?ReportPeriod
    {
        $validator = self::periodValidator($request, $from, $to);

        return $validator->fails() ? null : self::fromValid($validator->validated(), $from, $to);
    }

    private static function periodValidator(Request $request, string $from, string $to): Validator
    {
        return Validation::make($request->query(), self::periodRules($from, $to))
            ->after(static fn (Validator $validator) => self::checkLength($validator, $from, $to));
    }

    /** @param array<string, mixed> $days */
    private static function fromValid(array $days, string $from, string $to): ?ReportPeriod
    {
        return ($days[$from] ?? null) === null ? null : ReportPeriod::fromDates($days[$from], $days[$to]);
    }

    public function period(): ReportPeriod
    {
        return ReportPeriod::fromDates($this->validated('from'), $this->validated('to'));
    }

    public function page(): int
    {
        return (int) ($this->validated('page') ?? 1);
    }
}
