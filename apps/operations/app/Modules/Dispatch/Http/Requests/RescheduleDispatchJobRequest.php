<?php

namespace App\Modules\Dispatch\Http\Requests;

use App\Modules\Dispatch\Models\DispatchJob;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;

final class RescheduleDispatchJobRequest extends FormRequest
{
    public function authorize(): bool
    {
        $job = $this->route('dispatchJob');
        $user = $this->user();

        return $job instanceof DispatchJob
            && $user !== null
            && Gate::forUser($user)->allows('update', $job);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'scheduled_start' => ['required', 'date'],
            'scheduled_end' => ['required', 'date', 'after:scheduled_start'],
            'reason' => ['nullable', 'string', 'max:1000'],
            'version' => ['required', 'integer', 'min:1'],
        ];
    }
}
