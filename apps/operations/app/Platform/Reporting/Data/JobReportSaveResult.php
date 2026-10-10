<?php

namespace App\Platform\Reporting\Data;

use App\Platform\Reporting\Models\JobReport;

/** The job's completion record after a save, and whether the sent version was applied. */
final readonly class JobReportSaveResult
{
    public function __construct(
        public JobReport $report,
        public bool $created,
        /** False when the record already held a version recorded later on a device. */
        public bool $applied,
    ) {}
}
