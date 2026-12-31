<?php

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function timelineJob(User $manager): DispatchJob
{
    return DispatchJob::query()->create([
        'reference' => 'DSP-TIMELINE-1',
        'client' => 'Laguna Solar Farm Builders',
        'title' => 'Transformer placement',
        'site' => 'Laguna Solar Farm',
        'scheduled_start' => now()->addDay()->startOfHour(),
        'scheduled_end' => now()->addDay()->startOfHour()->addHours(4),
        'priority' => DispatchPriority::Priority,
        'status' => DispatchStatus::Draft,
        'created_by' => $manager->id,
    ]);
}

it('lists the dispatch audit events oldest first in plain words with their actor', function () {
    $manager = User::factory()->create(['name' => 'Elena Morales']);
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $job = timelineJob($manager);

    AuditEvent::query()->create([
        'actor_id' => null,
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'action' => 'service_request.converted',
        'occurred_at' => now()->subHours(2),
    ]);
    AuditEvent::query()->create([
        'actor_id' => $manager->id,
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'action' => 'dispatch.resource_requirements_updated',
        'occurred_at' => now()->subHour(),
    ]);

    $this->actingAs($manager)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('dispatch-detail')
            ->has('timeline', 2)
            ->where('timeline.0.label', 'Created from Core 1 handoff')
            ->where('timeline.0.actor', 'system')
            ->where('timeline.1.label', 'Requirements edited')
            ->where('timeline.1.actor', 'Elena Morales'));
});

it('does not show another dispatch events', function () {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $job = timelineJob($manager);
    $other = DispatchJob::query()->create([
        ...$job->only(['client', 'title', 'site', 'scheduled_start', 'scheduled_end', 'priority', 'status', 'created_by']),
        'reference' => 'DSP-TIMELINE-2',
    ]);

    AuditEvent::query()->create([
        'actor_id' => $manager->id,
        'subject_type' => $other->getMorphClass(),
        'subject_id' => $other->id,
        'action' => 'dispatch.cancelled',
        'occurred_at' => now(),
    ]);

    $this->actingAs($manager)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertInertia(fn (Assert $page) => $page->has('timeline', 0));
});

it('gives the reason and the move for the events that record one, and no other reason', function () {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $job = timelineJob($manager);
    $record = fn (string $action, array $attributes = []) => AuditEvent::query()->create([
        'actor_id' => $manager->id,
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'action' => $action,
        'occurred_at' => now(),
        ...$attributes,
    ]);

    $record('dispatch.rescheduled', [
        'reason' => 'Client moved the lift',
        'before' => ['scheduled_start' => '2026-12-30T23:00:00.000000Z', 'scheduled_end' => '2026-12-31T03:00:00.000000Z'],
        'after' => ['scheduled_start' => '2026-12-31T01:00:00.000000Z', 'scheduled_end' => '2026-12-31T08:00:00.000000Z'],
    ]);
    $record('dispatch.cancelled', ['reason' => 'Site closed']);
    $record('dispatch.reopened');
    $record('dispatch.delay_reported', ['after' => ['reason_label' => 'Traffic', 'notes' => 'private']]);
    $record('dispatch.status_updated', ['reason' => 'Internal note']);

    $this->actingAs($manager)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertInertia(fn (Assert $page) => $page
            ->where('timeline.0.reason', 'Client moved the lift')
            ->where('timeline.0.moved', [
                'from' => '2026-12-30T23:00:00.000000Z',
                'to' => '2026-12-31T01:00:00.000000Z',
                'from_end' => '2026-12-31T03:00:00.000000Z',
                'to_end' => '2026-12-31T08:00:00.000000Z',
            ])
            ->where('timeline.1.reason', 'Site closed')
            ->where('timeline.1.moved', null)
            ->where('timeline.2.reason', null)
            ->where('timeline.3.reason', 'Traffic')
            ->where('timeline.4.reason', null));
});
