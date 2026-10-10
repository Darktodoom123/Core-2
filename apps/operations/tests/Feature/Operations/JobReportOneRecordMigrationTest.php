<?php

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Models\JobReport;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

uses(RefreshDatabase::class);

function oneRecordMigration(): Migration
{
    return require database_path('migrations/2026_10_10_100000_make_job_reports_one_record_per_job.php');
}

function legacyReportRow(DispatchJob $job, User $author, string $status, string $submittedAt): int
{
    return DB::table('job_reports')->insertGetId([
        'dispatch_job_id' => $job->id,
        'author_id' => $author->id,
        'work_summary' => "{$status} at {$submittedAt}",
        'status' => $status,
        'submitted_at' => $submittedAt,
        'created_at' => $submittedAt,
        'updated_at' => $submittedAt,
    ]);
}

it('keeps one report per job, moves the others\' files to it, and audits what it removed', function (): void {
    $author = User::factory()->create();
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-MIG-'.uniqid(),
        'client' => 'Migration client',
        'title' => 'Migration lift',
        'site' => 'Yard',
        'status' => DispatchStatus::Completed,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->subDay(),
        'scheduled_end' => now()->subDay()->addHours(4),
        'created_by' => $author->id,
        'version' => 1,
    ]);

    oneRecordMigration()->down();

    $rejected = legacyReportRow($job, $author, 'rejected', '2026-10-01 08:00:00');
    $approved = legacyReportRow($job, $author, 'approved', '2026-10-01 09:00:00');
    $draft = legacyReportRow($job, $author, 'draft', '2026-10-02 10:00:00');
    $file = Attachment::query()->create([
        'owner_type' => (new JobReport)->getMorphClass(),
        'owner_id' => $rejected,
        'uploaded_by' => $author->id,
        'kind' => 'report_attachment',
        'disk' => 'local',
        'path' => 'attachments/migration/'.uniqid().'.jpg',
        'original_filename' => 'site.jpg',
        'mime_type' => 'image/jpeg',
        'size_bytes' => 10,
        'checksum_sha256' => str_repeat('a', 64),
    ]);

    oneRecordMigration()->up();

    // The approved report wins over newer drafts and older rejected rows.
    // The kept record's device time starts from when it was submitted.
    expect(DB::table('job_reports')->value('recorded_at'))->toStartWith('2026-10-01 09:00:00');

    expect(DB::table('job_reports')->pluck('id')->all())->toBe([$approved])
        ->and($file->refresh()->owner_id)->toBe($approved)
        ->and(Schema::hasColumns('job_reports', ['status', 'rejection_reason', 'resubmitted_count']))->toBeFalse()
        ->and(AuditEvent::query()->where('action', 'job_report.merged_into_completion_record')->pluck('subject_id')->map(fn ($id): int => (int) $id)->sort()->values()->all())
        ->toBe([$rejected, $draft])
        // The kept row's dropped review status is audited too.
        ->and(AuditEvent::query()->where('action', 'job_report.review_data_retired')->sole()->before)
        ->toMatchArray(['status' => 'approved', 'resubmitted_count' => 0]);

    expect(fn () => DB::table('job_reports')->insert([
        'dispatch_job_id' => $job->id,
        'author_id' => $author->id,
        'work_summary' => 'Second record',
    ]))->toThrow(QueryException::class);
});
