<?php

namespace App\Platform\Reporting\Http\Controllers\Api\V1;

use App\Platform\Idempotency\Services\IdempotentCommandService;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Actions\SubmitJobReport;
use App\Platform\Reporting\Http\Controllers\JobReportController as BaseJobReportController;
use App\Platform\Reporting\Http\Requests\StoreJobReportRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

class JobReportController extends BaseJobReportController
{
    /**
     * Saves the job's completion record, or updates it if the job already has
     * one. A command sent again with the same id gets the first answer back
     * and changes nothing. A version older than the stored one answers 200
     * with `applied: false` rather than a conflict, so the field app's queue
     * keeps going and the job can still be completed.
     */
    public function store(StoreJobReportRequest $request, SubmitJobReport $action, IdempotentCommandService $idempotency): JsonResponse
    {
        /** @var User $actor */
        $actor = $request->user();
        /** @var array{dispatch_job_id: int, recorded_at?: string|null, started_at?: string|null, ended_at?: string|null, ending_meter_value?: float|int|null, meter_type?: string|null, latitude?: float|null, longitude?: float|null, work_summary: string, remarks?: string|null, signer_name?: string|null, signer_role?: string|null, signed_at?: string|null, attachments?: array<int, mixed>} $validated */
        $validated = $request->validated();

        $execute = function () use ($action, $actor, $validated): JsonResponse {
            try {
                $result = $action->execute($actor, $validated);
            } catch (InvalidArgumentException $exception) {
                throw ValidationException::withMessages(['attachments' => $exception->getMessage()]);
            }

            return response()->json([
                'data' => $result->report->load(['job', 'author', 'attachments']),
                'applied' => $result->applied,
            ], $result->applied ? 201 : 200);
        };

        $commandId = $idempotency->resolveCommandId($request);
        if ($commandId === null) {
            return $execute();
        }

        /** @var JsonResponse */
        return $idempotency->process(
            $actor,
            $commandId,
            'job_report.store',
            null,
            $execute,
            $this->commandPayload($validated),
            wrapInTransaction: false,
        );
    }

    /**
     * What a replay must match: the fields, plus each file's checksum.
     *
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>
     */
    private function commandPayload(array $validated): array
    {
        $files = is_array($validated['attachments'] ?? null) ? $validated['attachments'] : [];

        return [
            ...collect($validated)->except(['attachments', 'command_id'])->all(),
            'attachments' => collect($files)
                ->filter(fn ($file): bool => $file instanceof UploadedFile)
                ->map(fn (UploadedFile $file): string|false => hash_file('sha256', $file->getRealPath()))
                ->values()
                ->all(),
        ];
    }
}
