<?php

namespace App\Platform\Workspace\Http\Requests;

use App\Modules\Dispatch\Models\DispatchJob;
use Illuminate\Foundation\Http\FormRequest;

final class DispatchDeskIncomingRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('viewAny', DispatchJob::class) ?? false;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'page' => ['sometimes', 'integer', 'min:1', 'max:1000000'],
            'focus_service_request_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'type' => ['sometimes', 'nullable', 'string', 'in:all,service,rental'],
            'search' => ['sometimes', 'nullable', 'string', 'max:120'],
            'include_dispatched' => ['sometimes', 'boolean'],
        ];
    }

    /** @return array{page: int, focus_service_request_id: int|null, type: 'all'|'service'|'rental', search: string|null, include_dispatched: bool} */
    public function filters(): array
    {
        $rawType = $this->validated('type');
        $type = in_array($rawType, ['service', 'rental'], true) ? $rawType : 'all';
        $rawSearch = $this->validated('search');
        $search = is_string($rawSearch) ? trim($rawSearch) : '';

        return [
            'page' => (int) $this->validated('page', 1),
            'focus_service_request_id' => $this->validated('focus_service_request_id') === null
                ? null
                : (int) $this->validated('focus_service_request_id'),
            'type' => $type,
            'search' => $search !== '' ? $search : null,
            'include_dispatched' => $this->boolean('include_dispatched'),
        ];
    }
}
