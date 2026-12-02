<?php

namespace App\Modules\Fuel\Enums;

enum FuelReceiptState: string
{
    case ReceiptAttached = 'receipt_attached';
    case ExceptionPendingReview = 'exception_pending_review';
    case ExceptionReviewed = 'exception_reviewed';
    case ReceiptPruned = 'receipt_pruned';
    case NotRequired = 'not_required';
    case Missing = 'missing';

    public function label(): string
    {
        return match ($this) {
            self::ReceiptAttached => 'Receipt attached',
            self::ExceptionPendingReview => 'Exception pending review',
            self::ExceptionReviewed => 'Exception reviewed',
            self::ReceiptPruned => 'Receipt pruned',
            self::NotRequired => 'Not required (authorized bowser)',
            self::Missing => 'Missing receipt',
        };
    }
}
