<?php

namespace App\Platform\Reporting\Http\Requests;

use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\HoursOfService\Queries\ShiftHistoryQuery;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Reporting\Reports\DispatchOutcomeReport;
use App\Platform\Reporting\Reports\UtilizationReport;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class StoreReportExportRequest extends FormRequest
{
    private const DAY = ['bail', 'nullable', 'string', 'date_format:Y-m-d', 'after_or_equal:2000-01-01', 'before:2100-01-01'];

    public function authorize(): bool
    {
        return $this->user() !== null && $this->user()->can('create', ReportExport::class);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $type = $this->exportType();
        $needsBothDays = $type?->coversPeriod() === true;

        return [
            'export_type' => ['required', 'string', Rule::in(ReportExportType::requestableValues())],
            'format' => ['required', 'string', Rule::in(['csv', 'pdf'])],
            'date_from' => [...self::DAY, Rule::when($needsBothDays, ['required_with:date_to'])],
            'date_to' => [
                ...self::DAY,
                Rule::when($needsBothDays, ['required_with:date_from']),
                Rule::when($this->filled('date_from'), ['after_or_equal:date_from']),
            ],
            'fuel_source' => ['bail', 'nullable', 'string', Rule::enum(FuelSource::class)],
            'outcome' => ['bail', 'nullable', 'string', Rule::in(DispatchOutcomeReport::FILTERS)],
            'scope' => ['bail', 'nullable', 'string', Rule::in($type === ReportExportType::Utilization ? UtilizationReport::SCOPES : ['all', 'fleet', 'equipment'])],
            'operator_id' => ['bail', 'nullable', 'integer', 'min:1'],
            'flag' => ['bail', 'nullable', 'string', Rule::in(ShiftHistoryQuery::FLAGS)],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'date_from.required_with' => 'Choose both the first and the last day.',
            'date_to.required_with' => 'Choose both the first and the last day.',
        ];
    }

    /** @return list<callable(Validator): void> */
    public function after(): array
    {
        return [function (Validator $validator): void {
            if ($this->exportType()?->coversPeriod() === true) {
                ReportPeriodRequest::checkLength($validator, 'date_from', 'date_to');
            }
        }];
    }

    /** @return array<string, mixed> only the chosen filters this export uses */
    public function filters(): array
    {
        $used = $this->exportType()?->filters() ?? [];

        return array_filter(array_intersect_key($this->validated(), array_flip($used)));
    }

    private function exportType(): ?ReportExportType
    {
        $type = $this->input('export_type');

        return is_string($type) ? ReportExportType::tryFrom($type) : null;
    }
}
