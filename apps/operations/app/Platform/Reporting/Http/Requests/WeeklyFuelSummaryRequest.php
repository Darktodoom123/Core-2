<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Http\Requests;

use App\Modules\Fuel\Enums\FuelSource;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Reporting\Support\ReportPeriod;
use App\Shared\Time\ManilaWeek;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

final class WeeklyFuelSummaryRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null && $this->user()->canAny([
            PermissionName::FuelReport->value,
            PermissionName::FuelViewAll->value,
            PermissionName::ReportsViewAll->value,
        ]);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            ...ReportPeriodRequest::periodRules('from', 'to'),
            'date' => ['bail', 'sometimes', 'nullable', 'string', 'date_format:Y-m-d', 'after_or_equal:2000-01-01', 'before:2100-01-01'],
            'fuel_source' => ['bail', 'sometimes', 'nullable', 'string', Rule::enum(FuelSource::class)],
            'logs_page' => ['bail', 'sometimes', 'nullable', 'integer', 'between:1,10000'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'date' => 'Provide a valid date.',
            'from.required_with' => 'Choose both the first and the last day.',
            'to.required_with' => 'Choose both the first and the last day.',
            'from' => 'Choose a valid first day.',
            'to' => 'Choose a valid last day.',
            'fuel_source' => 'Choose a valid fuel source.',
            'logs_page' => 'Choose a valid page.',
        ];
    }

    /** @return list<callable(Validator): void> */
    public function after(): array
    {
        return [static fn (Validator $validator) => ReportPeriodRequest::checkLength($validator, 'from', 'to')];
    }

    /** `from`/`to` when given, otherwise the week holding `date`. */
    public function period(): ReportPeriod
    {
        return $this->validated('from') !== null
            ? ReportPeriod::fromDates($this->validated('from'), $this->validated('to'))
            : ReportPeriod::ofWeek(ManilaWeek::fromDate($this->validated('date')));
    }
}
