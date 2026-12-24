<?php

namespace App\Modules\HoursOfService\Http\Requests;

use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use Illuminate\Foundation\Http\FormRequest;

final class ForceCloseShiftRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User && (
            $user->can(PermissionName::AssignmentsOverride->value)
            || $user->can(PermissionName::SystemConfigure->value)
        );
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return [
            'reason' => ['required', 'string', 'min:6', 'max:500'],
            'ended_at' => ['nullable', 'date'],
        ];
    }
}
