<?php

namespace App\Platform\Workspace\Http\Requests;

use App\Modules\Dispatch\Models\DispatchJob;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class DispatchDeskJobsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('viewAny', DispatchJob::class) ?? false;
    }

    protected function prepareForValidation(): void
    {
        $this->merge(['view' => $this->input('view', 'schedule')]);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $timestamp = ['bail', 'nullable', 'string', 'date', 'regex:/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/'];
        // "Needs attention" covers every date; any other schedule needs its period.
        $periodRequired = Rule::requiredIf(fn (): bool => $this->input('view') === 'schedule' && ! $this->boolean('attention'));

        return [
            'view' => ['required', Rule::in(['schedule', 'in-progress', 'history'])],
            'q' => ['nullable', 'string', 'max:200'],
            'source' => ['sometimes', Rule::in(['all', 'manual', 'service_request', 'rental_reservation'])],
            'page' => ['sometimes', 'integer', 'min:1', 'max:1000000'],
            'attention' => ['sometimes', 'boolean'],
            'delayed' => ['sometimes', 'boolean'],
            'stage' => ['sometimes', 'nullable', Rule::in(['dispatched', 'en_route', 'arrived', 'working'])],
            'outcome' => ['sometimes', 'nullable', Rule::in(['all', 'completed', 'cancelled'])],
            'needs_assignment' => ['sometimes', 'boolean'],
            'ends_after' => [...$timestamp, $periodRequired, 'required_with:starts_before'],
            'starts_before' => [...$timestamp, $periodRequired, 'required_with:ends_after', 'after:ends_after'],
        ];
    }

    /** @return array{view: string, q?: string|null, source?: string, page?: int|string, ends_after?: string|null, starts_before?: string|null, attention: bool, delayed: bool, stage: string|null, outcome: string, needs_assignment: bool} */
    public function filters(): array
    {
        /** @var array{view: string, q?: string|null, source?: string, page?: int|string, ends_after?: string|null, starts_before?: string|null, attention?: bool|string|int, delayed?: bool|string|int, stage?: string|null, outcome?: string|null, needs_assignment?: bool|string|int} $validated */
        $validated = $this->validated();
        $validated['attention'] = $this->boolean('attention');
        $validated['delayed'] = $this->boolean('delayed');
        $validated['stage'] = is_string($validated['stage'] ?? null) && $validated['stage'] !== '' ? $validated['stage'] : null;
        $validated['outcome'] = is_string($validated['outcome'] ?? null) && $validated['outcome'] !== '' ? $validated['outcome'] : 'all';
        $validated['needs_assignment'] = $this->boolean('needs_assignment');

        return $validated;
    }
}
