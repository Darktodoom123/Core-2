<?php

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Attachments\Actions\UploadAttachmentAction;
use App\Platform\Attachments\Jobs\PruneExpiredAttachmentsJob;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Models\JobReport;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Storage::fake('private');
});

function createAttachUser(RoleName $role): User
{
    $user = User::factory()->create();
    $user->syncRoles([$role->value]);

    return $user;
}

it('allows uploading a valid attachment and computes sha256 checksum', function (): void {
    $user = createAttachUser(RoleName::OperationsManager);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ATT-001',
        'client' => 'Attachment Client',
        'title' => 'Attachment Dispatch',
        'site' => 'Site A',
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $user->id,
        'version' => 1,
    ]);

    $file = UploadedFile::fake()->create('site_plan.pdf', 1024, 'application/pdf');

    $response = $this->actingAs($user)
        ->postJson('/operations/attachments', [
            'file' => $file,
            'owner_type' => 'dispatch_job',
            'owner_id' => $job->id,
            'kind' => 'blueprint',
        ]);

    $response->assertStatus(201);
    $attachment = Attachment::query()->first();

    expect($attachment)->not()->toBeNull()
        ->and($attachment->original_filename)->toBe('site_plan.pdf')
        ->and($attachment->mime_type)->toBe('application/pdf')
        ->and($attachment->checksum_sha256)->not()->toBeEmpty()
        ->and($attachment->disk)->toBe('private')
        ->and($attachment->path)->toEndWith('.pdf')
        ->and($attachment->retention_until)->not()->toBeNull()
        ->and($attachment->retention_until->isFuture())->toBeTrue();

    Storage::disk('private')->assertExists($attachment->path);
    expect(AuditEvent::query()->where('action', 'attachment.uploaded')->exists())->toBeTrue();
});

it('keeps protected uploads off a public R2 bucket when both disk aliases target it', function (): void {
    config([
        'attachments.disk' => 'r2-private',
        'filesystems.disks.r2.bucket' => 'shared-bucket',
        'filesystems.disks.r2.endpoint' => 'https://account.r2.cloudflarestorage.com',
        'filesystems.disks.r2-private.bucket' => 'shared-bucket',
        'filesystems.disks.r2-private.endpoint' => 'https://account.r2.cloudflarestorage.com',
        'filesystems.disks.r2-private.key' => 'test-key',
        'filesystems.disks.r2-private.secret' => 'test-secret',
    ]);

    $user = createAttachUser(RoleName::OperationsManager);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ATT-PRIVATE-R2',
        'client' => 'Attachment Client',
        'title' => 'Private storage test',
        'site' => 'Site A',
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $user->id,
        'version' => 1,
    ]);

    $this->actingAs($user)->postJson('/operations/attachments', [
        'file' => UploadedFile::fake()->create('private.pdf', 1, 'application/pdf'),
        'owner_type' => 'dispatch_job',
        'owner_id' => $job->id,
    ])->assertCreated();

    $attachment = Attachment::query()->sole();
    expect($attachment->disk)->toBe('private');
    Storage::disk('private')->assertExists($attachment->path);
});

it('rejects invalid upload types and oversized files', function (): void {
    $user = createAttachUser(RoleName::OperationsManager);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ATT-002',
        'client' => 'Client',
        'title' => 'Title',
        'site' => 'Site',
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $user->id,
        'version' => 1,
    ]);

    // 1. Invalid MIME type (PHP script disguised as txt/html)
    $script = UploadedFile::fake()->create('malicious.php', 10, 'text/x-php');
    $this->actingAs($user)
        ->postJson('/operations/attachments', [
            'file' => $script,
            'owner_type' => 'dispatch_job',
            'owner_id' => $job->id,
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['file']);

    // 2. Oversized file (>15MB)
    $bigFile = UploadedFile::fake()->create('huge.pdf', 16000, 'application/pdf');
    $this->actingAs($user)
        ->postJson('/operations/attachments', [
            'file' => $bigFile,
            'owner_type' => 'dispatch_job',
            'owner_id' => $job->id,
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['file']);
});

it('rejects empty files and stores generated paths without traversal segments', function (): void {
    $user = createAttachUser(RoleName::OperationsManager);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ATT-BOUNDARY',
        'client' => 'Client',
        'title' => 'Boundary test',
        'site' => 'Site',
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $user->id,
        'version' => 1,
    ]);

    $emptyFile = Mockery::mock(UploadedFile::class);
    $emptyFile->shouldReceive('isValid')->andReturnTrue();
    $emptyFile->shouldReceive('getClientOriginalName')->andReturn('empty.pdf');
    $emptyFile->shouldReceive('getSize')->andReturn(0);
    $emptyFile->shouldReceive('getMimeType')->andReturn('application/pdf');

    expect(fn () => app(UploadAttachmentAction::class)->execute($user, $job, $emptyFile))
        ->toThrow(InvalidArgumentException::class, 'File cannot be empty.');

    $traversalPath = tempnam(sys_get_temp_dir(), 'core2-traversal-');
    if ($traversalPath === false) {
        throw new RuntimeException('Unable to create a traversal-file fixture.');
    }
    file_put_contents($traversalPath, '%PDF-1.4 unsafe name');
    $traversalFile = new UploadedFile($traversalPath, '../receipt.pdf', 'application/pdf', UPLOAD_ERR_OK, true);

    $attachment = app(UploadAttachmentAction::class)->execute($user, $job, $traversalFile);
    unlink($traversalPath);

    expect($attachment->path)->not->toContain('..')
        ->and($attachment->path)->not->toContain('receipt.pdf')
        ->and($attachment->original_filename)->toBe('receipt.pdf');
});

it('uses the detected MIME type rather than the client-provided extension', function (): void {
    $user = createAttachUser(RoleName::OperationsManager);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ATT-MIME',
        'client' => 'Client',
        'title' => 'Title',
        'site' => 'Site',
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $user->id,
        'version' => 1,
    ]);

    $response = $this->actingAs($user)->postJson('/operations/attachments', [
        'file' => UploadedFile::fake()->create('misleading.jpg', 20, 'application/pdf'),
        'owner_type' => 'dispatch_job',
        'owner_id' => $job->id,
    ]);

    $response->assertCreated();

    $attachment = Attachment::query()->sole();
    expect($attachment->mime_type)->toBe('application/pdf')
        ->and($attachment->path)->toEndWith('.pdf');
});

it('enforces maximum limit of 10 attachments per owner record', function (): void {
    $user = createAttachUser(RoleName::OperationsManager);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ATT-003',
        'client' => 'Client',
        'title' => 'Title',
        'site' => 'Site',
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $user->id,
        'version' => 1,
    ]);

    // Pre-populate 10 attachments
    for ($i = 0; $i < 10; $i++) {
        Attachment::query()->create([
            'owner_type' => (new DispatchJob)->getMorphClass(),
            'owner_id' => $job->id,
            'uploaded_by' => $user->id,
            'kind' => 'document',
            'disk' => 'local',
            'path' => "attachments/test/file_{$i}.pdf",
            'original_filename' => "file_{$i}.pdf",
            'mime_type' => 'application/pdf',
            'size_bytes' => 1024,
            'checksum_sha256' => md5("file_{$i}"),
        ]);
    }

    // 11th file should fail validation
    $file = UploadedFile::fake()->create('eleventh.pdf', 100, 'application/pdf');
    $this->actingAs($user)
        ->postJson('/operations/attachments', [
            'file' => $file,
            'owner_type' => 'dispatch_job',
            'owner_id' => $job->id,
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['file']);
});

it('enforces file isolation preventing unauthorized user from downloading private attachment', function (): void {
    $uploader = createAttachUser(RoleName::CraneOperator);
    $otherUser = User::factory()->create();
    $manager = createAttachUser(RoleName::OperationsManager);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ATT-ISO',
        'client' => 'Client',
        'title' => 'Title',
        'site' => 'Site',
        'status' => DispatchStatus::Working,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->subHour(),
        'scheduled_end' => now()->addHours(2),
        'created_by' => $uploader->id,
        'version' => 1,
    ]);

    $report = JobReport::query()->create([
        'dispatch_job_id' => $job->id,
        'author_id' => $uploader->id,
        'work_summary' => 'Work summary',
    ]);

    $fileContent = 'Confidential Report Content';
    $path = 'attachments/private/secret.pdf';
    Storage::disk('private')->put($path, $fileContent);

    $attachment = Attachment::query()->create([
        'owner_type' => (new JobReport)->getMorphClass(),
        'owner_id' => $report->id,
        'uploaded_by' => $uploader->id,
        'kind' => 'document',
        'disk' => 'private',
        'path' => $path,
        'original_filename' => 'secret.pdf',
        'mime_type' => 'application/pdf',
        'size_bytes' => strlen($fileContent),
        'checksum_sha256' => hash('sha256', $fileContent),
    ]);

    // A user without access cannot download
    $this->actingAs($otherUser)
        ->get("/operations/attachments/{$attachment->id}/download")
        ->assertStatus(403);

    // The operator who uploaded it has no web session to download with
    $this->actingAs($uploader)
        ->get("/operations/attachments/{$attachment->id}/download")
        ->assertRedirect(route('login'));

    // Manager can download and the audit event is recorded
    $this->actingAs($manager)
        ->get("/operations/attachments/{$attachment->id}/download")
        ->assertStatus(200);

    expect(AuditEvent::query()->where('action', 'attachment.downloaded')->exists())->toBeTrue();
});

it('returns not found when an authorized attachment file is missing from private storage', function (): void {
    $uploader = createAttachUser(RoleName::OperationsManager);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ATT-MISSING',
        'client' => 'Client',
        'title' => 'Missing attachment',
        'site' => 'Site',
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $uploader->id,
        'version' => 1,
    ]);

    $attachment = Attachment::query()->create([
        'owner_type' => $job->getMorphClass(),
        'owner_id' => $job->id,
        'uploaded_by' => $uploader->id,
        'kind' => 'document',
        'disk' => 'private',
        'path' => 'attachments/missing.pdf',
        'original_filename' => 'missing.pdf',
        'mime_type' => 'application/pdf',
        'size_bytes' => 1,
        'checksum_sha256' => hash('sha256', 'missing'),
    ]);

    $this->actingAs($uploader)
        ->get("/operations/attachments/{$attachment->id}/download")
        ->assertNotFound();
});

it('prunes expired generic attachments idempotently and records an audit event', function (): void {
    $user = createAttachUser(RoleName::OperationsManager);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ATT-RETENTION',
        'client' => 'Client',
        'title' => 'Retention dispatch',
        'site' => 'Site',
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $user->id,
        'version' => 1,
    ]);

    Storage::disk('private')->put('attachments/expired.pdf', 'expired');
    Storage::disk('private')->put('attachments/active.pdf', 'active');

    $expired = Attachment::query()->create([
        'owner_type' => $job->getMorphClass(),
        'owner_id' => $job->id,
        'uploaded_by' => $user->id,
        'kind' => 'document',
        'disk' => 'private',
        'path' => 'attachments/expired.pdf',
        'original_filename' => 'expired.pdf',
        'mime_type' => 'application/pdf',
        'size_bytes' => 7,
        'checksum_sha256' => hash('sha256', 'expired'),
        'retention_until' => now()->subMinute(),
    ]);
    $active = Attachment::query()->create([
        'owner_type' => $job->getMorphClass(),
        'owner_id' => $job->id,
        'uploaded_by' => $user->id,
        'kind' => 'document',
        'disk' => 'private',
        'path' => 'attachments/active.pdf',
        'original_filename' => 'active.pdf',
        'mime_type' => 'application/pdf',
        'size_bytes' => 6,
        'checksum_sha256' => hash('sha256', 'active'),
        'retention_until' => now()->addDay(),
    ]);

    (new PruneExpiredAttachmentsJob)->handle(app(RecordAuditEvent::class));

    expect(Attachment::query()->find($expired->id))->toBeNull()
        ->and(Attachment::query()->find($active->id))->not()->toBeNull()
        ->and(Storage::disk('private')->exists('attachments/expired.pdf'))->toBeFalse()
        ->and(Storage::disk('private')->exists('attachments/active.pdf'))->toBeTrue()
        ->and(AuditEvent::query()->where('action', 'attachment.expired')->count())->toBe(1);

    (new PruneExpiredAttachmentsJob)->handle(app(RecordAuditEvent::class));

    expect(AuditEvent::query()->where('action', 'attachment.expired')->count())->toBe(1);
});

it('prunes expired fuel receipts and clears the fuel log path', function (): void {
    $user = createAttachUser(RoleName::CraneOperator);
    $fuel = FuelRequest::query()->create([
        'reference' => 'FUEL-ATT-RETENTION',
        'requester_id' => $user->id,
        'quantity_litres' => 20,
        'fuel_type' => 'diesel',
        'purpose' => 'Retention test',
        'status' => FuelRequestStatus::Logged,
    ]);
    $path = 'attachments/fuel-expired.pdf';
    Storage::disk('private')->put($path, 'receipt');
    $log = FuelLog::query()->create([
        'fuel_request_id' => $fuel->id,
        'recorded_by' => $user->id,
        'quantity_litres' => 20,
        'receipt_path' => $path,
        'recorded_at' => now(),
    ]);
    $attachment = Attachment::query()->create([
        'owner_type' => $log->getMorphClass(),
        'owner_id' => $log->id,
        'uploaded_by' => $user->id,
        'kind' => 'fuel_receipt',
        'disk' => 'private',
        'path' => $path,
        'original_filename' => 'receipt.pdf',
        'mime_type' => 'application/pdf',
        'size_bytes' => 7,
        'checksum_sha256' => hash('sha256', 'receipt'),
        'retention_until' => now()->subDay(),
    ]);

    (new PruneExpiredAttachmentsJob)->handle(app(RecordAuditEvent::class));

    expect(Attachment::query()->find($attachment->id))->toBeNull()
        ->and($log->fresh()->receipt_path)->toBeNull()
        ->and(Storage::disk('private')->exists($path))->toBeFalse()
        ->and(AuditEvent::query()->where('action', 'attachment.expired')->exists())->toBeTrue();
});

it('registers bounded attachment retention cleanup with the scheduler', function (): void {
    expect(collect(app(Schedule::class)->events())
        ->contains(fn ($event): bool => str_contains($event->description ?? '', 'attachments:prune-expired')))
        ->toBeTrue();
});

it('removes the stored file when audit persistence fails after upload', function (): void {
    $user = createAttachUser(RoleName::OperationsManager);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ATT-AUDIT-FAIL',
        'client' => 'Client',
        'title' => 'Audit failure',
        'site' => 'Site',
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $user->id,
        'version' => 1,
    ]);

    DB::listen(function (QueryExecuted $query): void {
        if (str_contains(strtolower($query->sql), 'insert into "audit_events"')) {
            throw new RuntimeException('simulated audit persistence failure');
        }
    });

    $this->actingAs($user)
        ->postJson('/operations/attachments', [
            'file' => UploadedFile::fake()->create('audit-failure.pdf', 10, 'application/pdf'),
            'owner_type' => 'dispatch_job',
            'owner_id' => $job->id,
        ])
        ->assertServerError();

    expect(Attachment::query()->count())->toBe(0)
        ->and(Storage::disk('private')->allFiles())->toBe([]);
});

it('does not bypass owner policies via global reports or dispatch view_all permissions on downloads', function (): void {
    $uploader = createAttachUser(RoleName::SystemAdministrator);

    $reportsViewer = User::factory()->create(['is_active' => true]);
    $reportsViewer->givePermissionTo(PermissionName::ReportsViewAll->value);

    $dispatchViewer = User::factory()->create(['is_active' => true]);
    $dispatchViewer->givePermissionTo(PermissionName::DispatchViewAll->value);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-ATT-01',
        'name' => 'Grove Crane',
        'kind' => 'equipment',
        'status' => AssetStatus::Available,
    ]);

    $fuelRequest = FuelRequest::query()->create([
        'reference' => 'FR-BYPASS-01',
        'requester_id' => $uploader->id,
        'fuel_type' => 'diesel',
        'quantity_litres' => 100,
        'purpose' => 'Site refueling',
        'status' => FuelRequestStatus::Submitted,
    ]);

    $fuelLog = FuelLog::query()->create([
        'fuel_request_id' => $fuelRequest->id,
        'recorded_by' => $uploader->id,
        'quantity_litres' => 95,
        'receipt_path' => 'attachments/private/fuel_log_init.pdf',
        'recorded_at' => now(),
    ]);

    $credential = PersonnelCredential::query()->create([
        'user_id' => $uploader->id,
        'kind' => 'operator_certification',
        'credential_type' => 'license',
        'credential_number' => 'LIC-001',
        'issuing_authority' => 'LTO',
        'issued_at' => now()->subYear(),
        'expires_at' => now()->addYear(),
    ]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-BYPASS-01',
        'client' => 'Client',
        'title' => 'Bypass Check Dispatch',
        'site' => 'Site',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDays(2),
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'created_by' => $uploader->id,
        'version' => 1,
    ]);

    $report = JobReport::query()->create([
        'dispatch_job_id' => $job->id,
        'author_id' => $uploader->id,
        'work_summary' => 'Done',
    ]);

    $makeAttachment = function ($owner, string $name) use ($uploader): Attachment {
        $path = "attachments/private/{$name}.pdf";
        Storage::disk('private')->put($path, 'secret-pdf');

        return Attachment::query()->create([
            'owner_type' => $owner->getMorphClass(),
            'owner_id' => $owner->id,
            'disk' => 'private',
            'path' => $path,
            'original_filename' => "{$name}.pdf",
            'mime_type' => 'application/pdf',
            'size_bytes' => 10,
            'checksum_sha256' => hash('sha256', 'secret-pdf'),
            'kind' => 'document',
            'uploaded_by' => $uploader->id,
            'retention_until' => now()->addYear(),
        ]);
    };

    $assetAtt = $makeAttachment($asset, 'asset');
    $fuelReqAtt = $makeAttachment($fuelRequest, 'fuel_req');
    $fuelLogAtt = $makeAttachment($fuelLog, 'fuel_log');
    $credAtt = $makeAttachment($credential, 'cred');
    $jobAtt = $makeAttachment($job, 'job');
    $reportAtt = $makeAttachment($report, 'report');

    // ReportsViewAll / DispatchViewAll must NOT grant access to unrelated owner domains
    foreach ([$assetAtt, $fuelReqAtt, $fuelLogAtt] as $att) {
        $this->actingAs($reportsViewer)->get("/operations/attachments/{$att->id}/download")->assertForbidden();
        $this->actingAs($dispatchViewer)->get("/operations/attachments/{$att->id}/download")->assertForbidden();
    }

    // ReportsViewAll cannot bypass PersonnelCredentialPolicy (which only grants UsersManage / DispatchViewAll / self)
    $this->actingAs($reportsViewer)->get("/operations/attachments/{$credAtt->id}/download")->assertForbidden();

    // ReportsViewAll cannot bypass DispatchJobPolicy when it has no dispatch view permission
    $this->actingAs($reportsViewer)->get("/operations/attachments/{$jobAtt->id}/download")->assertForbidden();

    // Legitimate domain access preserved via owner policies, with nosniff header
    $this->actingAs($reportsViewer)
        ->get("/operations/attachments/{$reportAtt->id}/download")
        ->assertOk()
        ->assertHeader('X-Content-Type-Options', 'nosniff');

    $this->actingAs($dispatchViewer)
        ->get("/operations/attachments/{$jobAtt->id}/download")
        ->assertOk()
        ->assertHeader('X-Content-Type-Options', 'nosniff');
});

it('requires update or upload permission rather than view permission when storing attachments', function (): void {
    $author = User::factory()->create(['is_active' => true]);
    $author->givePermissionTo(PermissionName::ReportsViewOwn->value);

    $manager = createAttachUser(RoleName::OperationsManager);

    $dispatchViewerOnly = User::factory()->create(['is_active' => true]);
    $dispatchViewerOnly->givePermissionTo(PermissionName::DispatchViewAll->value);

    $reportsViewerOnly = User::factory()->create(['is_active' => true]);
    $reportsViewerOnly->givePermissionTo(PermissionName::ReportsViewAll->value);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-UPAUTH-01',
        'client' => 'Client',
        'title' => 'Upload Auth Check Dispatch',
        'site' => 'Site',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDays(2),
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'created_by' => $manager->id,
        'version' => 1,
    ]);

    $report = JobReport::query()->create([
        'dispatch_job_id' => $job->id,
        'author_id' => $author->id,
        'work_summary' => 'Field summary',
    ]);

    expect($dispatchViewerOnly->can('view', $job))->toBeTrue()
        ->and($reportsViewerOnly->can('view', $report))->toBeTrue();

    // View-only user cannot upload to DispatchJob
    $this->actingAs($dispatchViewerOnly)
        ->postJson('/operations/attachments', [
            'file' => UploadedFile::fake()->create('note.pdf', 10, 'application/pdf'),
            'owner_type' => 'dispatch_job',
            'owner_id' => $job->id,
        ])
        ->assertForbidden();

    // View-only ReportsViewAll user cannot upload to another user's JobReport
    $this->actingAs($reportsViewerOnly)
        ->postJson('/operations/attachments', [
            'file' => UploadedFile::fake()->create('report.pdf', 10, 'application/pdf'),
            'owner_type' => 'job_report',
            'owner_id' => $report->id,
        ])
        ->assertForbidden();

    // Author CAN upload to their own JobReport, and OperationsManager CAN upload to Draft DispatchJob
    $this->actingAs($author)
        ->postJson('/operations/attachments', [
            'file' => UploadedFile::fake()->create('author-proof.pdf', 10, 'application/pdf'),
            'owner_type' => 'job_report',
            'owner_id' => $report->id,
        ])
        ->assertCreated();

    $this->actingAs($manager)
        ->postJson('/operations/attachments', [
            'file' => UploadedFile::fake()->create('dispatch-doc.pdf', 10, 'application/pdf'),
            'owner_type' => 'dispatch_job',
            'owner_id' => $job->id,
        ])
        ->assertCreated();

    // Active non-rejected assigned crew holding ReportsViewOwn/DispatchUpdateOwnStatus can upload to coworker's JobReport;
    // rejected or ended crew cannot.
    $coworker = User::factory()->create(['is_active' => true]);
    $coworker->givePermissionTo(PermissionName::DispatchUpdateOwnStatus->value);
    $job->personnelAssignments()->create([
        'user_id' => $coworker->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $manager->id,
        'active_from' => now()->subHour(),
    ]);

    $rejectedCrew = User::factory()->create(['is_active' => true]);
    $rejectedCrew->givePermissionTo(PermissionName::ReportsViewOwn->value);
    $job->personnelAssignments()->create([
        'user_id' => $rejectedCrew->id,
        'assignment_type' => 'driver',
        'assigned_by' => $manager->id,
        'response_status' => AssignmentResponse::Rejected,
        'active_from' => now()->subHour(),
    ]);

    $this->actingAs($coworker)
        ->postJson('/operations/attachments', [
            'file' => UploadedFile::fake()->create('coworker-photo.pdf', 10, 'application/pdf'),
            'owner_type' => 'job_report',
            'owner_id' => $report->id,
        ])
        ->assertCreated();

    $this->actingAs($rejectedCrew)
        ->postJson('/operations/attachments', [
            'file' => UploadedFile::fake()->create('rejected-photo.pdf', 10, 'application/pdf'),
            'owner_type' => 'job_report',
            'owner_id' => $report->id,
        ])
        ->assertForbidden();
});

it('blocks cross-operator attachment uploads to another operators fuel request and fuel log', function (): void {
    $owner = User::factory()->create(['is_active' => true]);
    $owner->givePermissionTo([
        PermissionName::FuelRequest->value,
        PermissionName::FuelViewOwn->value,
        PermissionName::FuelRecord->value,
    ]);

    $otherOperator = User::factory()->create(['is_active' => true]);
    $otherOperator->givePermissionTo([
        PermissionName::FuelRequest->value,
        PermissionName::FuelViewOwn->value,
        PermissionName::FuelRecord->value,
    ]);

    $manager = createAttachUser(RoleName::OperationsManager);

    $fuelRequest = FuelRequest::query()->create([
        'reference' => 'FR-IDOR-ATT-01',
        'requester_id' => $owner->id,
        'fuel_type' => 'diesel',
        'quantity_litres' => 100,
        'purpose' => 'Attachment IDOR guard',
        'status' => FuelRequestStatus::Logged,
    ]);

    $fuelLog = FuelLog::query()->create([
        'fuel_request_id' => $fuelRequest->id,
        'recorded_by' => $owner->id,
        'quantity_litres' => 95,
        'recorded_at' => now(),
    ]);

    // Other operator without FuelViewAll cannot upload to owner's FuelRequest or FuelLog
    $this->actingAs($otherOperator)
        ->postJson('/operations/attachments', [
            'file' => UploadedFile::fake()->create('idor-req.pdf', 10, 'application/pdf'),
            'owner_type' => 'fuel_request',
            'owner_id' => $fuelRequest->id,
        ])
        ->assertForbidden();

    $this->actingAs($otherOperator)
        ->postJson('/operations/attachments', [
            'file' => UploadedFile::fake()->create('idor-log.pdf', 10, 'application/pdf'),
            'owner_type' => 'fuel_log',
            'owner_id' => $fuelLog->id,
        ])
        ->assertForbidden();

    // Owner CAN upload to own FuelRequest and FuelLog
    $this->actingAs($owner)
        ->postJson('/operations/attachments', [
            'file' => UploadedFile::fake()->create('owner-req.pdf', 10, 'application/pdf'),
            'owner_type' => 'fuel_request',
            'owner_id' => $fuelRequest->id,
        ])
        ->assertCreated();

    $this->actingAs($owner)
        ->postJson('/operations/attachments', [
            'file' => UploadedFile::fake()->create('owner-log.pdf', 10, 'application/pdf'),
            'owner_type' => 'fuel_log',
            'owner_id' => $fuelLog->id,
        ])
        ->assertCreated();

    // Manager with FuelViewAll + FuelVerify CAN upload to operator's FuelLog
    $this->actingAs($manager)
        ->postJson('/operations/attachments', [
            'file' => UploadedFile::fake()->create('manager-log.pdf', 10, 'application/pdf'),
            'owner_type' => 'fuel_log',
            'owner_id' => $fuelLog->id,
        ])
        ->assertCreated();
});

it('prunes expired storage files strictly outside the database transaction and keeps storage intact if DB rollback occurs', function (): void {
    $user = createAttachUser(RoleName::OperationsManager);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ATT-PRUNE-TX',
        'client' => 'Client',
        'title' => 'Prune transaction isolation',
        'site' => 'Site',
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $user->id,
        'version' => 1,
    ]);

    $path = 'attachments/rollback-safe.pdf';
    Storage::disk('private')->put($path, 'keep-me');

    $attachment = Attachment::query()->create([
        'owner_type' => $job->getMorphClass(),
        'owner_id' => $job->id,
        'uploaded_by' => $user->id,
        'kind' => 'document',
        'disk' => 'private',
        'path' => $path,
        'original_filename' => 'rollback-safe.pdf',
        'mime_type' => 'application/pdf',
        'size_bytes' => 7,
        'checksum_sha256' => hash('sha256', 'keep-me'),
        'retention_until' => now()->subMinute(),
    ]);

    DB::listen(function (QueryExecuted $query): void {
        if (str_contains(strtolower($query->sql), 'insert into "audit_events"')) {
            throw new RuntimeException('simulated prune audit failure');
        }
    });

    expect(fn () => (new PruneExpiredAttachmentsJob)->handle(app(RecordAuditEvent::class)))
        ->toThrow(RuntimeException::class, 'simulated prune audit failure');

    // Because storage deletion happens only after transaction commit, the file remains intact.
    expect(Attachment::query()->find($attachment->id))->not()->toBeNull()
        ->and(Storage::disk('private')->exists($path))->toBeTrue();
});

it('accepts WebP image uploads under the attachment file policy', function (): void {
    $user = createAttachUser(RoleName::OperationsManager);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ATT-WEBP',
        'client' => 'WebP Client',
        'title' => 'WebP Attachment Test',
        'site' => 'Site A',
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $user->id,
        'version' => 1,
    ]);

    $webp = UploadedFile::fake()->image('receipt.webp');

    $this->actingAs($user)
        ->postJson('/operations/attachments', [
            'file' => $webp,
            'owner_type' => 'dispatch_job',
            'owner_id' => $job->id,
            'kind' => 'fuel_receipt',
        ])
        ->assertCreated();

    $attachment = Attachment::query()->sole();
    expect($attachment->mime_type)->toBe('image/webp')
        ->and($attachment->path)->toEndWith('.webp');
});

it('serves allowlisted PDF and image attachments inline when requested while forcing attachment disposition for default downloads and non-allowlisted MIME types', function (): void {
    $manager = createAttachUser(RoleName::OperationsManager);
    $unauthorized = User::factory()->create(['is_active' => true]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-ATT-INLINE',
        'client' => 'Inline Client',
        'title' => 'Inline Preview Check',
        'site' => 'Site A',
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $manager->id,
        'version' => 1,
    ]);

    $createAttachment = function (string $filename, string $mime, string $content) use ($job, $manager): Attachment {
        $path = "attachments/inline/{$filename}";
        Storage::disk('private')->put($path, $content);

        return Attachment::query()->create([
            'owner_type' => $job->getMorphClass(),
            'owner_id' => $job->id,
            'uploaded_by' => $manager->id,
            'kind' => 'document',
            'disk' => 'private',
            'path' => $path,
            'original_filename' => $filename,
            'mime_type' => $mime,
            'size_bytes' => strlen($content),
            'checksum_sha256' => hash('sha256', $content),
        ]);
    };

    $pdf = $createAttachment('receipt.pdf', 'application/pdf', '%PDF-1.4 sample receipt');
    $png = $createAttachment('receipt.png', 'image/png', 'fake-png-bytes');
    $html = $createAttachment('unsafe.html', 'text/html', '<script>alert(1)</script>');
    $svg = $createAttachment('unsafe.svg', 'image/svg+xml', '<svg onload="alert(1)"/>');

    // Unauthorized user is still blocked with ?inline=1
    $this->actingAs($unauthorized)
        ->get("/operations/attachments/{$pdf->id}/download?inline=1")
        ->assertForbidden();

    // PDF with ?inline=1 streams inline with nosniff and records inline=true in audit event
    $pdfInline = $this->actingAs($manager)
        ->get("/operations/attachments/{$pdf->id}/download?inline=1")
        ->assertOk()
        ->assertHeader('Content-Type', 'application/pdf')
        ->assertHeader('X-Content-Type-Options', 'nosniff');
    expect((string) $pdfInline->headers->get('Content-Disposition'))->toStartWith('inline;');

    $inlineAudit = AuditEvent::query()->where('action', 'attachment.downloaded')->latest('id')->first();
    expect($inlineAudit)->not()->toBeNull()
        ->and($inlineAudit->after['inline'] ?? null)->toBeTrue();

    // Image with ?inline=1 streams inline with nosniff
    $pngInline = $this->actingAs($manager)
        ->get("/operations/attachments/{$png->id}/download?inline=1")
        ->assertOk()
        ->assertHeader('Content-Type', 'image/png')
        ->assertHeader('X-Content-Type-Options', 'nosniff');
    expect((string) $pngInline->headers->get('Content-Disposition'))->toStartWith('inline;');

    // Default /download (no inline param) keeps attachment disposition
    $pdfDownload = $this->actingAs($manager)
        ->get("/operations/attachments/{$pdf->id}/download")
        ->assertOk()
        ->assertHeader('X-Content-Type-Options', 'nosniff');
    expect((string) $pdfDownload->headers->get('Content-Disposition'))->toStartWith('attachment;');

    $downloadAudit = AuditEvent::query()->where('action', 'attachment.downloaded')->latest('id')->first();
    expect($downloadAudit)->not()->toBeNull()
        ->and($downloadAudit->after['inline'] ?? null)->toBeFalse();

    // Non-allowlisted MIME types (HTML, SVG) stay attachment even with ?inline=1
    foreach ([$html, $svg] as $unsafe) {
        $resp = $this->actingAs($manager)
            ->get("/operations/attachments/{$unsafe->id}/download?inline=1")
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        expect((string) $resp->headers->get('Content-Disposition'))->toStartWith('attachment;');

        $audit = AuditEvent::query()->where('action', 'attachment.downloaded')->latest('id')->first();
        expect($audit)->not()->toBeNull()
            ->and($audit->after['inline'] ?? null)->toBeFalse();
    }

    // Configure temporaryUrl support to prove ?inline=1 bypasses temporary_url redirects
    Storage::disk('private')->buildTemporaryUrlsUsing(
        fn (string $path): string => 'https://signed.example.test/'.$path,
    );

    $this->actingAs($manager)
        ->get("/operations/attachments/{$pdf->id}/download?temporary_url=1")
        ->assertRedirect('https://signed.example.test/attachments/inline/receipt.pdf');

    $inlineWithTempUrl = $this->actingAs($manager)
        ->get("/operations/attachments/{$pdf->id}/download?inline=1&temporary_url=1")
        ->assertOk()
        ->assertHeader('X-Content-Type-Options', 'nosniff');
    expect((string) $inlineWithTempUrl->headers->get('Content-Disposition'))->toStartWith('inline;');
});
