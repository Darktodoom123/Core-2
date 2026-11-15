<?php

namespace App\Modules\Assignment\Http\Requests\Api\V1;

use App\Platform\Identity\Enums\PermissionName;
use Illuminate\Foundation\Http\FormRequest;

final class ClaimHandoverByUnitRequest extends FormRequest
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
            'asset_code' => ['required', 'string', 'max:64'],
            'pin' => ['required', 'string', 'digits:4'],
        ];
    }
}
