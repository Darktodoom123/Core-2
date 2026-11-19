<?php

declare(strict_types=1);

namespace App\Platform\Tracking\Http\Requests;

use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;

final class AssetLocationHistoryRequest extends FormRequest
{
    public const BUSINESS_TIMEZONE = 'Asia/Manila';

    public function authorize(): bool
    {
        /** @var User|null $user */
        $user = $this->user();
        $asset = $this->route('operationalAsset');

        return $user !== null
            && $user->can(PermissionName::TrackingViewAll->value)
            && $asset instanceof OperationalAsset
            && $user->can('view', $asset);
    }

    /** @return array<string, list<string>|string> */
    public function rules(): array
    {
        return [
            'date' => [
                'nullable',
                'date_format:Y-m-d',
                'after_or_equal:'.$this->earliestDay()->format('Y-m-d'),
                'before_or_equal:'.$this->today()->format('Y-m-d'),
            ],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'date.after_or_equal' => 'Trip history is kept for '.self::retentionDays().' days. Choose a more recent day.',
            'date.before_or_equal' => 'Choose today or an earlier day.',
        ];
    }

    /**
     * The validated business day (Asia/Manila), defaulting to today when no date was given.
     */
    public function businessDay(): CarbonImmutable
    {
        $date = $this->input('date');

        if (! is_string($date) || $date === '') {
            return $this->today();
        }

        return CarbonImmutable::createFromFormat('!Y-m-d', $date, self::BUSINESS_TIMEZONE);
    }

    public static function retentionDays(): int
    {
        return (int) config('hours_of_service.location_retention_days', 30);
    }

    private function today(): CarbonImmutable
    {
        return CarbonImmutable::now(self::BUSINESS_TIMEZONE)->startOfDay();
    }

    private function earliestDay(): CarbonImmutable
    {
        return $this->today()->subDays(self::retentionDays());
    }
}
