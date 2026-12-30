<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Http\Requests;

use App\Platform\Reporting\AssetWeekly\AssetWeeklyReportBuilder;
use Illuminate\Foundation\Http\FormRequest;

final class AssetUtilizationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null && AssetWeeklyReportBuilder::canView($this->user());
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return [
            'week' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'from' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
        ];
    }

    /** Any day of the wanted week, from `from` or else `week`; null is the current week. */
    public function day(): ?string
    {
        return $this->validated('from') ?? $this->validated('week');
    }
}
