<?php

namespace App\Modules\CraneEquipment\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class StoreTowerCraneShiftLogRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return [
            'operational_asset_id' => ['required', 'integer', 'exists:operational_assets,id'],
            'dispatch_job_id' => ['nullable', 'integer', 'exists:dispatch_jobs,id'],
            'shift_date' => ['nullable', 'date'],
            'shift_type' => ['nullable', 'string', 'in:day,night,swing'],
            'pre_climb_passed' => ['sometimes', 'boolean'],
            'pre_climb_harness_inspected' => ['sometimes', 'boolean'],
            'pre_climb_ladder_cleared' => ['sometimes', 'boolean'],
            'anemometer_verified' => ['sometimes', 'boolean'],
            'operating_hours' => ['required', 'numeric', 'min:0', 'max:24'],
            'lift_count' => ['required', 'integer', 'min:0', 'max:10000'],
            'free_slew_engaged' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }
}
