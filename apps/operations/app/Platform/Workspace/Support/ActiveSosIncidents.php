<?php

declare(strict_types=1);

namespace App\Platform\Workspace\Support;

use App\Platform\Identity\Models\User;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Schema;

/**
 * Unresolved SOS incidents for the v3 SOS strip, which stays on every in-app
 * screen while an incident is open. Empty for users who may not view SOS.
 */
final class ActiveSosIncidents
{
    private const string MODEL = 'App\\Platform\\Safety\\Models\\SosIncident';

    /** @var array<string, bool> */
    private static array $tableExists = [];

    /** @return array<int, array<string, mixed>> */
    public static function for(User $user): array
    {
        if (! $user->can('sos.view') || ! self::available()) {
            return [];
        }

        /** @var class-string<Model> $modelClass */
        $modelClass = self::MODEL;

        /** @var Collection<int, Model> $incidents */
        $incidents = $modelClass::query()
            ->whereIn('status', ['active', 'escalated', 'acknowledged'])
            ->with([
                'reporter:id,name,phone',
                'dispatchJob:id,reference,title,site',
                'dispatchJob.assetAssignments' => static fn ($assignments) => $assignments
                    ->where(static fn ($open) => $open->whereNull('active_until')->orWhere('active_until', '>', now())),
                'dispatchJob.assetAssignments.asset:id,code,name',
                'operationalAsset:id,code,name',
                'acknowledgedBy:id,name,phone',
                'resolvedBy:id,name,phone',
                'cancelledBy:id,name,phone',
                'deliveryAttempts',
            ])
            ->latest('received_at')
            ->limit(100)
            ->get();

        $serverNow = now()->toIso8601ZuluString('millisecond');

        // The countdown runs on the server's time, whatever the device's clock says.
        return array_map(
            static fn (array $incident): array => [...$incident, 'server_now' => $serverNow],
            OperationsWorkspaceViewModel::activeSosIncidents($incidents, $user->can('sos.respond')),
        );
    }

    /** The workspace can be deployed ahead of the safety migration. */
    private static function available(): bool
    {
        if (! class_exists(self::MODEL)) {
            return false;
        }

        $connection = Schema::getConnection();
        $key = $connection->getName().':'.(string) $connection->getDatabaseName();

        if (! (self::$tableExists[$key] ?? false)) {
            if (! Schema::hasTable('sos_incidents')) {
                return false;
            }

            self::$tableExists[$key] = true;
        }

        return true;
    }
}
