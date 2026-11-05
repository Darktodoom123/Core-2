<?php

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

/** @return array{0: User, 1: string, 2: DispatchJob} */
function operatorWithJob(string $reference = 'DISP-ETAG-001'): array
{
    $worker = User::factory()->create(['is_active' => true]);
    $worker->syncRoles([RoleName::CraneOperator->value]);

    $job = DispatchJob::query()->create([
        'reference' => $reference,
        'client' => 'Acme Corp',
        'title' => 'Site Transport',
        'site' => 'Site A',
        'priority' => DispatchPriority::Priority,
        'status' => DispatchStatus::Dispatched,
        'version' => 1,
        'created_by' => $worker->id,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'assigned_by' => $worker->id,
        'response_status' => AssignmentResponse::Pending,
        'created_at' => now(),
    ]);

    return [$worker, $worker->createToken('Mobile Token')->plainTextToken, $job];
}

it('labels the assigned job list with an ETag that must be revalidated', function (): void {
    [, $token] = operatorWithJob();

    $response = $this->withToken($token)->getJson('/api/v1/dispatch-jobs');

    $response->assertOk();
    expect($response->headers->get('ETag'))->not->toBeEmpty();
    expect($response->headers->get('Cache-Control'))
        ->toContain('private')
        ->toContain('no-cache');
});

it('answers 304 with no body when the list has not changed', function (): void {
    [, $token] = operatorWithJob();

    $etag = $this->withToken($token)->getJson('/api/v1/dispatch-jobs')->headers->get('ETag');

    $response = $this->withToken($token)
        ->withHeader('If-None-Match', $etag)
        ->getJson('/api/v1/dispatch-jobs');

    $response->assertStatus(304);
    expect($response->getContent())->toBe('');
});

it('sends the full list again once a job changes', function (): void {
    [, $token, $job] = operatorWithJob();

    $etag = $this->withToken($token)->getJson('/api/v1/dispatch-jobs')->headers->get('ETag');

    $job->update(['title' => 'Site Transport (changed)', 'version' => 2]);

    $response = $this->withToken($token)
        ->withHeader('If-None-Match', $etag)
        ->getJson('/api/v1/dispatch-jobs');

    $response->assertOk()
        ->assertJsonPath('data.0.version', 2)
        ->assertJsonPath('data.0.title', 'Site Transport (changed)');
    expect($response->headers->get('ETag'))->not->toBe($etag);
});

it('sends the full list again once an assignment changes', function (): void {
    [$worker, $token] = operatorWithJob();

    $etag = $this->withToken($token)->getJson('/api/v1/dispatch-jobs')->headers->get('ETag');

    DispatchPersonnelAssignment::query()
        ->where('user_id', $worker->id)
        ->update([
            'response_status' => AssignmentResponse::Accepted->value,
            'responded_at' => now(),
        ]);

    $this->withToken($token)
        ->withHeader('If-None-Match', $etag)
        ->getJson('/api/v1/dispatch-jobs')
        ->assertOk();
});

it('does not let one operator revalidate with another operator\'s ETag', function (): void {
    [, $tokenA] = operatorWithJob('DISP-ETAG-A');
    [, $tokenB] = operatorWithJob('DISP-ETAG-B');

    $etagA = $this->withToken($tokenA)->getJson('/api/v1/dispatch-jobs')->headers->get('ETag');

    // The test app keeps the first request's signed-in user on the guard;
    // a real second request starts fresh.
    app('auth')->forgetGuards();

    $this->withToken($tokenB)
        ->withHeader('If-None-Match', $etagA)
        ->getJson('/api/v1/dispatch-jobs')
        ->assertOk()
        ->assertJsonPath('data.0.reference', 'DISP-ETAG-B');
});

it('still requires authentication when an ETag is sent', function (): void {
    $this->withHeader('If-None-Match', '"anything"')
        ->getJson('/api/v1/dispatch-jobs')
        ->assertUnauthorized();
});
