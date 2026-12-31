<?php

namespace App\Modules\Dispatch\Http\Requests;

use App\Modules\Assignment\Support\CraneTypeConfirmationRules;
use Illuminate\Foundation\Http\FormRequest;

final class ActivateDispatchJobRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return [
            'version' => ['required', 'integer', 'min:1'],
            ...CraneTypeConfirmationRules::rules(),
        ];
    }
}
