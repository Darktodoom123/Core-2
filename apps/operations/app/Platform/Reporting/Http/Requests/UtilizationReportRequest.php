<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Http\Requests;

use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Reports\UtilizationReport;
use Illuminate\Validation\Rule;

final class UtilizationReportRequest extends ReportPeriodRequest
{
    protected function allows(User $user): bool
    {
        return UtilizationReport::canView($user);
    }

    public function rules(): array
    {
        return [
            ...parent::rules(),
            'scope' => ['bail', 'sometimes', 'nullable', 'string', Rule::in(UtilizationReport::SCOPES)],
            'sort' => ['bail', 'sometimes', 'nullable', 'string', Rule::in(UtilizationReport::SORTS)],
        ];
    }

    public function messages(): array
    {
        return [...parent::messages(), 'scope' => 'Choose a valid group of units.', 'sort' => 'Choose a valid order.'];
    }

    public function scope(): string
    {
        return $this->validated('scope') ?? 'all';
    }

    public function sort(): string
    {
        return $this->validated('sort') ?? 'highest';
    }
}
