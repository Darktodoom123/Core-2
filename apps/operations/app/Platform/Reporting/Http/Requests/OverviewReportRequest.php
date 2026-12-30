<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Http\Requests;

use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Reports\OverviewReport;

final class OverviewReportRequest extends ReportPeriodRequest
{
    protected function allows(User $user): bool
    {
        return OverviewReport::canView($user);
    }
}
