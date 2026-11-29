<?php

namespace App\Modules\Dvir\Enums;

enum DvirInspectionOutcome: string
{
    case PASSED = 'passed';
    case DEFECT_FLAGGED = 'defect_flagged';
    case CRITICAL_DEFECT = 'critical_defect';
    case INCOMPLETE = 'incomplete';
}
