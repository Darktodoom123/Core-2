<?php

namespace App\Shared\Assets\Enums;

enum UnitLinkReleaseReason: string
{
    case Released = 'released';
    case ShiftEnded = 'shift_ended';
    case Handover = 'handover';
    case SafetyLockout = 'safety_lockout';
    case Reassigned = 'reassigned';
    case DispatchCancelled = 'dispatch_cancelled';
    case DispatchCompleted = 'dispatch_completed';
    case AccountSuspended = 'account_suspended';
    case OfficeOverride = 'office_override';
}
