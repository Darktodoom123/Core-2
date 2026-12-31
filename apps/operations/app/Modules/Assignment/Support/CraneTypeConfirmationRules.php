<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Support;

use Illuminate\Validation\Rule;

/** The optional `crane_type_confirmations` of every web save that can ask (BR-ASG-009). */
final class CraneTypeConfirmationRules
{
    private const int MOST = 150;

    /** @return array<string, list<mixed>> */
    public static function rules(): array
    {
        return [
            'crane_type_confirmations' => ['sometimes', 'array', 'max:'.self::MOST],
            'crane_type_confirmations.*' => ['array:user_id,crane_type'],
            'crane_type_confirmations.*.user_id' => ['required', 'integer', 'min:1'],
            'crane_type_confirmations.*.crane_type' => ['required', 'string', Rule::in(CraneTypeCheck::confirmable())],
        ];
    }
}
