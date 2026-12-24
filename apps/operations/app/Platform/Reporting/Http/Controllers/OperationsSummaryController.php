<?php

namespace App\Platform\Reporting\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Fuel\Enums\FuelSource;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Reporting\Actions\GenerateDailyOperationsSummary;
use App\Platform\Reporting\Actions\GenerateWeeklyFuelConsumptionSummary;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

class OperationsSummaryController extends Controller
{
    public function dailySummary(Request $request, GenerateDailyOperationsSummary $action): JsonResponse
    {
        $user = $request->user();

        if (
            ! $user->can(PermissionName::ReportsViewAll->value)
            && ! $user->can(PermissionName::ReportsViewDispatch->value)
            && ! $user->can(PermissionName::ReportsViewOwn->value)
        ) {
            abort(403, 'Unauthorized to view operational summary.');
        }

        $summary = $action->execute($user);

        // Audit daily summary view
        AuditEvent::query()->create([
            'actor_id' => $user->id,
            'subject_type' => $user->getMorphClass(),
            'subject_id' => $user->id,
            'action' => 'reports.daily_summary_viewed',
            'after' => [
                'summary_date' => $summary['summary_date'],
            ],
            'request_id' => $request->header('X-Request-ID') ?? $request->ip(),
            'ip_address' => $request->ip(),
            'occurred_at' => now(),
        ]);

        return response()->json(['data' => $summary]);
    }

    public function weeklyFuelSummary(Request $request, GenerateWeeklyFuelConsumptionSummary $action): JsonResponse
    {
        $user = $request->user();

        if (
            ! $user->can(PermissionName::FuelReport->value)
            && ! $user->can(PermissionName::FuelViewAll->value)
            && ! $user->can(PermissionName::ReportsViewAll->value)
        ) {
            abort(403, 'Unauthorized to view weekly fuel consumption summary.');
        }

        $dateParam = $request->query('date');
        $date = null;
        if (is_string($dateParam) && trim($dateParam) !== '') {
            try {
                $date = Carbon::parse(trim($dateParam));
            } catch (\Throwable) {
                throw ValidationException::withMessages([
                    'date' => 'Provide a valid date.',
                ]);
            }
        } elseif ($dateParam !== null && $dateParam !== '') {
            throw ValidationException::withMessages([
                'date' => 'Provide a valid date.',
            ]);
        }

        $rawFuelSource = $request->query('fuel_source');
        $fuelSource = null;
        if (is_string($rawFuelSource) && trim($rawFuelSource) !== '') {
            $fuelSource = FuelSource::tryFrom(trim($rawFuelSource));
            if ($fuelSource === null) {
                throw ValidationException::withMessages([
                    'fuel_source' => 'Choose a valid fuel source.',
                ]);
            }
        } elseif ($rawFuelSource !== null && $rawFuelSource !== '') {
            throw ValidationException::withMessages([
                'fuel_source' => 'Choose a valid fuel source.',
            ]);
        }

        $summary = $action->execute($user, $date, $fuelSource);

        AuditEvent::query()->create([
            'actor_id' => $user->id,
            'subject_type' => $user->getMorphClass(),
            'subject_id' => $user->id,
            'action' => 'reports.weekly_fuel_summary_viewed',
            'after' => [
                'week_starting' => $summary['week_starting'],
                'week_ending' => $summary['week_ending'],
            ],
            'request_id' => $request->header('X-Request-ID') ?? $request->ip(),
            'ip_address' => $request->ip(),
            'occurred_at' => now(),
        ]);

        return response()->json(['data' => $summary]);
    }
}
