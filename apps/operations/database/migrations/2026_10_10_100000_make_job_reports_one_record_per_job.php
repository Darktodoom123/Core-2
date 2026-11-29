<?php

use App\Platform\Reporting\Models\JobReport;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Which row a job keeps when it has several: reviewed work first, drafts last. */
    private const KEEP_ORDER = ['approved' => 0, 'submitted' => 1, 'rejected' => 2, 'draft' => 3];

    /**
     * A job report is now the job's one completion record, with no review,
     * drafts or resubmission. Each job keeps one row; the others' files move
     * to it and every removed row is written to the audit trail first.
     */
    public function up(): void
    {
        $subjectType = (new JobReport)->getMorphClass();

        DB::table('job_reports')
            ->select('dispatch_job_id')
            ->groupBy('dispatch_job_id')
            ->havingRaw('count(*) > 1')
            ->orderBy('dispatch_job_id')
            ->pluck('dispatch_job_id')
            ->each(fn ($jobId) => DB::transaction(fn () => $this->keepOneReport((int) $jobId, $subjectType)));

        $this->auditRetiredReviewData($subjectType);

        Schema::table('job_reports', function (Blueprint $table): void {
            $table->dropIndex(['dispatch_job_id', 'status']);
            $table->dropIndex(['status']);
        });

        Schema::table('job_reports', function (Blueprint $table): void {
            $table->dropColumn(['status', 'rejection_reason', 'resubmitted_count']);
            $table->unique('dispatch_job_id');
            // When the saved version was recorded on the device; an older one replayed later is not applied.
            $table->timestamp('recorded_at')->nullable();
        });

        DB::table('job_reports')->update(['recorded_at' => DB::raw('COALESCE(submitted_at, updated_at)')]);
    }

    private function keepOneReport(int $jobId, string $subjectType): void
    {
        $reports = DB::table('job_reports')
            ->where('dispatch_job_id', $jobId)
            ->lockForUpdate()
            ->get()
            ->sortBy([
                fn (stdClass $a, stdClass $b): int => (self::KEEP_ORDER[$a->status] ?? 9) <=> (self::KEEP_ORDER[$b->status] ?? 9),
                fn (stdClass $a, stdClass $b): int => strcmp((string) ($b->submitted_at ?? $b->created_at), (string) ($a->submitted_at ?? $a->created_at)),
                fn (stdClass $a, stdClass $b): int => $b->id <=> $a->id,
            ])
            ->values();

        $kept = $reports->first();
        $now = now();

        foreach ($reports->slice(1) as $removed) {
            DB::table('attachments')
                ->where('owner_type', $subjectType)
                ->where('owner_id', $removed->id)
                ->update(['owner_id' => $kept->id, 'updated_at' => $now]);

            DB::table('audit_events')->insert([
                'actor_id' => null,
                'subject_type' => $subjectType,
                'subject_id' => (string) $removed->id,
                'action' => 'job_report.merged_into_completion_record',
                'before' => json_encode((array) $removed),
                'after' => json_encode(['kept_job_report_id' => (int) $kept->id]),
                'reason' => 'A job keeps one completion record; this report\'s files moved to the kept record.',
                'occurred_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            DB::table('job_reports')->where('id', $removed->id)->delete();
        }
    }

    /** Kept rows lose their review status, return note and resubmission count; keep them in the audit trail. */
    private function auditRetiredReviewData(string $subjectType): void
    {
        DB::table('job_reports')
            ->where(fn ($query) => $query
                ->where('status', '!=', 'submitted')
                ->orWhereNotNull('rejection_reason')
                ->orWhere('resubmitted_count', '>', 0))
            ->orderBy('id')
            ->select(['id', 'status', 'rejection_reason', 'resubmitted_count'])
            ->chunkById(200, function ($rows) use ($subjectType): void {
                $now = now();
                DB::table('audit_events')->insert($rows->map(fn ($row): array => [
                    'actor_id' => null,
                    'subject_type' => $subjectType,
                    'subject_id' => (string) $row->id,
                    'action' => 'job_report.review_data_retired',
                    'before' => json_encode([
                        'status' => $row->status,
                        'rejection_reason' => $row->rejection_reason,
                        'resubmitted_count' => (int) $row->resubmitted_count,
                    ]),
                    'after' => null,
                    'reason' => 'Job report review was retired; the record is now the job\'s completion record.',
                    'occurred_at' => $now,
                    'created_at' => $now,
                    'updated_at' => $now,
                ])->all());
            });
    }

    public function down(): void
    {
        Schema::table('job_reports', function (Blueprint $table): void {
            $table->dropColumn('recorded_at');
            $table->dropUnique(['dispatch_job_id']);
            $table->string('status', 24)->default('submitted')->index();
            $table->text('rejection_reason')->nullable();
            $table->unsignedInteger('resubmitted_count')->default(0);
            $table->index(['dispatch_job_id', 'status']);
        });

        // Merged reports stay in the audit trail; they are not recreated.
    }
};
