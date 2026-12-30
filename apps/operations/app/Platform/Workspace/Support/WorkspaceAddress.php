<?php

namespace App\Platform\Workspace\Support;

use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Http\Requests\ReportPeriodRequest;
use App\Platform\Reporting\Support\ReportPeriod;
use Illuminate\Http\Request;

/** What a workspace address asks for: its section, its props and its days. */
final class WorkspaceAddress
{
    /**
     * @param  list<array{id: string, key: string, label: string, group: string|null, params: array<string, string>}>  $navigation
     * @param  callable(): array<int, mixed>  $resolveActiveSos
     */
    public static function initialSection(Request $request, array $navigation, User $user, callable $resolveActiveSos): ?string
    {
        $requested = $request->query('view') ?? $request->query('section');

        if ($requested === 'exports') {
            // Administrators have no Job reports section; their exports are on the audit trail.
            $requested = collect($navigation)->contains('id', 'reports') ? 'reports' : 'audit';
        }

        if ($requested === 'sos' && ($user->can('sos.view') || $user->can('sos.respond') || count($resolveActiveSos()) > 0)) {
            return 'sos';
        }

        if ($requested === 'notifications') {
            return 'notifications';
        }

        if (is_string($requested) && collect($navigation)->contains('id', $requested)) {
            return $requested;
        }

        if ($requested === 'tracking' && ($user->can(PermissionName::TrackingViewAll->value) || $user->can(PermissionName::TrackingShareOwn->value))) {
            return 'tracking';
        }

        if ($requested === 'approvals' && self::canViewApprovalsSection($user)) {
            return 'approvals';
        }

        return $navigation[0]['id'] ?? null;
    }

    private static function canViewApprovalsSection(User $user): bool
    {
        return ApprovalRequest::pendingDispatchKindsFor($user) !== []
            || $user->can(PermissionName::DispatchApprovePriority->value)
            || $user->can(PermissionName::DispatchApproveChange->value)
            || $user->can(PermissionName::DispatchApproveCancel->value);
    }

    /** @return list<string>|null */
    public static function requestedPartialProps(Request $request): ?array
    {
        if (! $request->header('X-Inertia') || $request->header('X-Inertia-Partial-Component') !== 'workspace') {
            return null;
        }

        $header = $request->header('X-Inertia-Partial-Data');
        if (! is_string($header) || trim($header) === '') {
            return null;
        }

        $props = array_values(array_filter(
            array_map('trim', explode(',', $header)),
            static fn (string $prop): bool => $prop !== '',
        ));

        return $props === [] ? null : $props;
    }

    /**
     * The days of the completion record list. The report itself starts on this week, as
     * every report does; `days=all`, one job's records and other pages list every date.
     */
    public static function completionRecordDays(Request $request): ?ReportPeriod
    {
        if ($request->query('days') === 'all') {
            return null;
        }

        $opensReport = $request->query('report') === 'jobs' && ! $request->query('job_id') && ! $request->query('dispatch_id');

        return ReportPeriodRequest::fromAddress($request, 'from', 'to')
            ?? ReportPeriodRequest::fromAddress($request, 'report_from', 'report_to')
            ?? ($opensReport ? ReportPeriod::thisWeek() : null);
    }

    /**
     * The hours log left Assign for Reports; old links follow it with their filters.
     *
     * @param  list<array{id: string, key: string, label: string, group: string|null, params: array<string, string>}>  $navigation
     */
    public static function hoursReportUrl(Request $request, array $navigation): ?string
    {
        if ($request->query('assign_tab') !== 'hours' || ! collect($navigation)->contains('id', 'reports')) {
            return null;
        }

        $filters = array_filter(
            $request->only(['operator_id', 'flag', 'days', 'search']),
            static fn (mixed $value): bool => is_string($value) && $value !== '',
        );

        return '/?'.http_build_query(['view' => 'reports', 'report' => 'hours', ...$filters], '', '&', PHP_QUERY_RFC3986);
    }
}
