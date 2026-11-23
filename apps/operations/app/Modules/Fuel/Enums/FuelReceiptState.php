<?php

namespace App\Modules\Fuel\Enums;

enum FuelReceiptState: string
{
    case ReceiptAttached = 'receipt_attached';
    case ExceptionPendingReview = 'exception_pending_review';
    case ExceptionReviewed = 'exception_reviewed';
    case ReceiptPruned = 'receipt_pruned';
    case Missing = 'missing';
}
