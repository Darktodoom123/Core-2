<?php

namespace App\Shared\Assets\Http\Requests;

use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

final class StoreOperationalAssetRequest extends FormRequest
{
    /** @var list<string> */
    private const TRIMMED_FIELDS = [
        'code',
        'name',
        'subtype',
        'registration_number',
        'serial_number',
        'manufacturer',
        'model',
        'capacity_unit',
        'location',
        'purchase_date',
    ];

    protected function prepareForValidation(): void
    {
        $normalised = [];

        foreach (self::TRIMMED_FIELDS as $field) {
            if (! $this->has($field)) {
                continue;
            }

            $value = $this->input($field);
            $value = is_string($value) ? trim($value) : $value;
            $normalised[$field] = $value === '' ? null : $value;
        }

        $this->merge($normalised);
    }

    public function authorize(): bool
    {
        $kind = $this->input('kind');

        return Gate::forUser($this->user())->allows('create', [OperationalAsset::class, is_string($kind) ? $kind : null]);
    }

    /** @return array<string, array<int, mixed>|string> */
    public function rules(): array
    {
        $kinds = array_merge(OperationalAsset::FLEET_KINDS, OperationalAsset::EQUIPMENT_KINDS);

        return [
            'code' => ['required', 'string', 'max:64', 'unique:operational_assets,code'],
            'name' => ['required', 'string', 'max:255'],
            'kind' => ['required', 'string', Rule::in($kinds)],
            'subtype' => ['nullable', 'string', 'max:255'],
            'registration_number' => ['nullable', 'string', 'max:64', 'unique:operational_assets,registration_number'],
            'serial_number' => ['nullable', 'string', 'max:64', 'unique:operational_assets,serial_number'],
            'manufacturer' => ['nullable', 'string', 'max:255'],
            'model' => ['nullable', 'string', 'max:255'],
            'rated_capacity' => ['nullable', 'numeric', 'gt:0', 'max:9999999999.99'],
            'capacity_unit' => ['nullable', 'string', 'max:24', 'required_with:rated_capacity'],
            'purchase_date' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            'location' => ['nullable', 'string', 'max:255'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'serial_number.unique' => 'Another asset already uses this serial number.',
        ];
    }
}
