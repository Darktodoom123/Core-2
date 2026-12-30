<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Http\Requests;

use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Reports\DispatchOutcomeReport;
use Illuminate\Validation\Rule;

final class DispatchReportRequest extends ReportPeriodRequest
{
    protected function allows(User $user): bool
    {
        return DispatchOutcomeReport::canView($user);
    }

    public function rules(): array
    {
        return [...parent::rules(), 'outcome' => ['bail', 'sometimes', 'nullable', 'string', Rule::in(DispatchOutcomeReport::FILTERS)]];
    }

    public function messages(): array
    {
        return [...parent::messages(), 'outcome' => 'Choose a valid outcome.'];
    }

    public function outcome(): string
    {
        return $this->validated('outcome') ?? 'all';
    }
}
