<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Http\Requests;

use App\Modules\Assignment\Data\OperatorRosterFilters;
use App\Modules\Assignment\Queries\OperatorRosterQuery;
use App\Platform\Identity\Models\User;
use Illuminate\Foundation\Http\FormRequest;

final class OperatorRosterRequest extends FormRequest
{
    public function authorize(): bool
    {
        $viewer = $this->user();

        return $viewer instanceof User && OperatorRosterQuery::canView($viewer);
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return OperatorRosterFilters::rules();
    }

    public function filters(): OperatorRosterFilters
    {
        return OperatorRosterFilters::from($this->validated());
    }
}
