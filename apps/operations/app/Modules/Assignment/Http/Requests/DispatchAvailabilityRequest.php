<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Http\Requests;

use App\Platform\Identity\Enums\PermissionName;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

final class DispatchAvailabilityRequest extends FormRequest
{
    private const int MAX_DAYS = 31;

    public function authorize(): bool
    {
        return $this->user()?->canAny([
            PermissionName::DispatchCreate->value,
            PermissionName::AssignmentsViewAll->value,
        ]) ?? false;
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        $timestamp = ['bail', 'required', 'string', 'date', 'regex:/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/'];

        return [
            'starts_at' => $timestamp,
            'ends_at' => [...$timestamp, 'after:starts_at'],
            'exclude_job' => ['sometimes', 'integer', 'min:1'],
        ];
    }

    /** @return list<callable(Validator): void> */
    public function after(): array
    {
        return [function (Validator $validator): void {
            if ($validator->errors()->isEmpty() && $this->endsAt()->gt($this->startsAt()->addDays(self::MAX_DAYS))) {
                $validator->errors()->add('ends_at', 'Availability can be checked for at most '.self::MAX_DAYS.' days at a time.');
            }
        }];
    }

    public function startsAt(): CarbonImmutable
    {
        return CarbonImmutable::parse($this->string('starts_at')->toString())->utc();
    }

    public function endsAt(): CarbonImmutable
    {
        return CarbonImmutable::parse($this->string('ends_at')->toString())->utc();
    }

    public function excludedJobId(): ?int
    {
        return $this->filled('exclude_job') ? $this->integer('exclude_job') : null;
    }
}
