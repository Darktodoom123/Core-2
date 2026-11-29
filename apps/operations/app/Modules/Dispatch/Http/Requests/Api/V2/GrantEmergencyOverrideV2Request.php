<?php

namespace App\Modules\Dispatch\Http\Requests\Api\V2;

use Illuminate\Foundation\Http\FormRequest;

class GrantEmergencyOverrideV2Request extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'reason' => ['required', 'string', 'max:1000'],
            'blocker_codes' => ['required', 'array', 'min:1'],
            'blocker_codes.*' => ['required', 'string', 'in:missing_mandatory_assignment,pending_mandatory_acceptance'],
            'expires_at' => ['required', 'date'],
            'plan_version_id' => ['nullable', 'integer', 'min:1'],
            'version' => ['required', 'integer', 'min:1'],
            'command_id' => ['nullable', 'string', 'max:128'],
        ];
    }
}
