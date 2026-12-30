<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Http\Requests;

/** The same choices as an export request, without the format: the answer covers both. */
final class EstimateReportExportRequest extends StoreReportExportRequest
{
    public function rules(): array
    {
        return array_diff_key(parent::rules(), ['format' => true]);
    }
}
