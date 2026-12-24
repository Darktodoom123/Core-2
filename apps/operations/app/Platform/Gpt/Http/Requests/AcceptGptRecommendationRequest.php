<?php

namespace App\Platform\Gpt\Http\Requests;

use App\Platform\Gpt\Models\GptRecommendation;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;

final class AcceptGptRecommendationRequest extends FormRequest
{
    public function authorize(): bool
    {
        $recommendation = $this->route('recommendation');

        return $recommendation instanceof GptRecommendation
            && Gate::forUser($this->user())->allows('decide', $recommendation);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'expected_version' => ['required', 'integer', 'min:1'],
        ];
    }
}
