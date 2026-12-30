<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Http\Requests;

use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Reports\OperatorSummaryReport;
use Illuminate\Validation\Rule;

final class OperatorReportRequest extends ReportPeriodRequest
{
    protected function allows(User $user): bool
    {
        return OperatorSummaryReport::canView($user);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [...parent::rules(), 'first' => ['bail', 'sometimes', 'nullable', 'string', Rule::in(OperatorSummaryReport::FIRST)]];
    }

    public function first(): ?string
    {
        return $this->validated('first');
    }
}
