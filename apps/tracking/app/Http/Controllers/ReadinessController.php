<?php

namespace Tracking\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Throwable;
use Tracking\Http\Middleware\ValidateServiceSignature;

final class ReadinessController extends Controller
{
    public function __invoke(Request $request, ValidateServiceSignature $signatureValidator): JsonResponse
    {
        $isSigned = $signatureValidator->verify($request) === null;
        $migrationTable = (string) config('database.migrations.table', 'migrations');
        $migrationFiles = glob(database_path('migrations/*.php')) ?: [];

        try {
            DB::connection()->getPdo();

            if (! Schema::hasTable($migrationTable)) {
                return $this->unready(count($migrationFiles), 0, $isSigned);
            }

            $appliedMigrations = DB::table($migrationTable)->pluck('migration')->map(
                static fn (mixed $migration): string => (string) $migration,
            )->all();
            $expectedMigrations = array_map(
                static fn (string $path): string => pathinfo($path, PATHINFO_FILENAME),
                $migrationFiles,
            );
            $pendingMigrations = array_diff($expectedMigrations, $appliedMigrations);

            if ($pendingMigrations !== []) {
                return $this->unready(count($expectedMigrations), count($appliedMigrations), $isSigned);
            }

            $payload = [
                'status' => 'ready',
                'database' => 'ok',
                'migrations' => 'ok',
            ];

            if ($isSigned) {
                $payload['migrations_applied'] = count($appliedMigrations);
            }

            return response()->json($payload);
        } catch (Throwable) {
            return $this->unready(count($migrationFiles), 0, $isSigned);
        }
    }

    private function unready(int $expectedMigrations, int $appliedMigrations, bool $includeCounts): JsonResponse
    {
        $payload = [
            'status' => 'unready',
            'database' => 'unavailable',
            'migrations' => 'pending',
        ];

        if ($includeCounts) {
            $payload['migrations_expected'] = $expectedMigrations;
            $payload['migrations_applied'] = $appliedMigrations;
        }

        return response()->json($payload, 503);
    }
}
