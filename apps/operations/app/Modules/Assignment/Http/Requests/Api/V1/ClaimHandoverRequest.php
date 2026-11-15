<?php

namespace App\Modules\Assignment\Http\Requests\Api\V1;

use App\Platform\Identity\Enums\PermissionName;
use Illuminate\Foundation\Http\FormRequest;

final class ClaimHandoverRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user !== null
            && $user->is_active
            && $user->can(PermissionName::TrackingShareOwn->value);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'handover_token' => ['nullable', 'string', 'uuid'],
            'pin' => ['nullable', 'string', 'digits:4'],
        ];
    }

    public function hasValidCredentials(): bool
    {
        return $this->filled('handover_token') || $this->filled('pin');
    }
}
