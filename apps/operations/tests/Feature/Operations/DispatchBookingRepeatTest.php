<?php

declare(strict_types=1);

use App\Modules\Dispatch\Enums\ServiceRequestStatus;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\ServiceRequest;
use App\Platform\Audit\Models\AuditEvent;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\Support\AssignmentFixtures as Fix;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->travelTo(Fix::at('2026-12-28 09:00'));
    $this->seed(RolePermissionSeeder::class);
    $this->manager = Fix::manager();
    $this->actingAs($this->manager);
});

/** @return array<string, mixed> */
function repeatBooking(string $commandId, array $values = []): array
{
    return [
        'client' => 'Northwind Corp.', 'title' => 'Night lift', 'site' => 'Pier 4', 'priority' => 'routine', 'work_stream' => 'service',
        'equipment_subtype' => 'mobile_crane', 'requirements' => ['Rigging plan'],
        'resource_requirements' => ['personnel' => ['driver' => 1], 'assets' => ['truck' => 1]],
        'scheduled_start' => '2026-12-30T08:00:00+08:00', 'scheduled_end' => '2026-12-30T12:00:00+08:00',
        'open_schedule' => true, 'schedule_date' => '2026-12-30', 'command_id' => $commandId, ...$values,
    ];
}

it('answers a repeated booking with the dispatch it already created', function (): void {
    $id = (string) Str::uuid();

    $first = $this->post('/operations/dispatch-jobs', repeatBooking($id))->assertSessionHasNoErrors()->assertRedirect();
    $flash = session('flash');
    $again = $this->post('/operations/dispatch-jobs', repeatBooking($id))->assertSessionHasNoErrors()->assertRedirect();

    expect(DispatchJob::query()->count())->toBe(1)
        ->and($again->headers->get('Location'))->toBe($first->headers->get('Location'))
        ->and(session('flash'))->toBe($flash)
        ->and(AuditEvent::query()->where('action', 'dispatch.created')->count())->toBe(1);
});

it('does not change or add a dispatch when the booking was edited after it was saved', function (): void {
    $id = (string) Str::uuid();
    $this->post('/operations/dispatch-jobs', repeatBooking($id));

    $this->post('/operations/dispatch-jobs', repeatBooking($id, ['title' => 'Day lift']))
        ->assertSessionHasErrors(['command_id' => 'This booking was already saved before your last changes. Find it in the list, or start over to book another one.']);

    expect(DispatchJob::query()->pluck('title')->all())->toBe(['Night lift']);
});

it('keeps the id of one user apart from another user', function (): void {
    $id = (string) Str::uuid();
    $this->post('/operations/dispatch-jobs', repeatBooking($id));
    $other = Fix::manager('Other Manager');

    $this->actingAs($other)->post('/operations/dispatch-jobs', repeatBooking($id, ['client' => 'Other Client']))->assertSessionHasNoErrors();

    expect(DispatchJob::query()->orderBy('id')->pluck('created_by')->all())->toBe([$this->manager->id, $other->id]);
});

it('does not use up the id when the booking was refused', function (): void {
    $id = (string) Str::uuid();
    $this->post('/operations/dispatch-jobs', repeatBooking($id, ['title' => '']))->assertSessionHasErrors('title');
    $this->post('/operations/dispatch-jobs', repeatBooking($id))->assertSessionHasNoErrors();

    expect(DispatchJob::query()->count())->toBe(1);
});

it('refuses an id that is not a UUID and still accepts a booking without one', function (): void {
    $this->post('/operations/dispatch-jobs', repeatBooking('not-a-uuid'))->assertSessionHasErrors('command_id');
    $this->post('/operations/dispatch-jobs', collect(repeatBooking(''))->except('command_id')->all())->assertSessionHasNoErrors();

    expect(DispatchJob::query()->count())->toBe(1);
});

it('converts an incoming request once per id, and again with a new one', function (): void {
    $client = Client::query()->create(['code' => 'CL-REPEAT', 'company_name' => 'Core 1 Client', 'status' => 'active']);
    $order = ServiceRequest::query()->create([
        'client_id' => $client->id, 'reference' => 'SR-1', 'project_name' => 'Tower lift', 'location' => 'Taguig', 'service_type' => 'crane',
        'status' => ServiceRequestStatus::Submitted, 'priority' => 'routine', 'requirements' => [], 'scheduled_date' => '2026-12-30', 'business_line' => 'service', 'created_by' => $this->manager->id,
    ]);
    $convert = fn (string $id) => $this->post('/operations/dispatch-jobs', [
        'service_request_id' => $order->id, 'scheduled_start' => '2026-12-30T08:00:00+08:00', 'scheduled_end' => '2026-12-30T12:00:00+08:00', 'command_id' => $id,
    ])->assertSessionHasNoErrors();
    $id = (string) Str::uuid();

    $convert($id);
    $convert($id);
    expect(DispatchJob::query()->count())->toBe(1);

    $convert((string) Str::uuid());
    expect(DispatchJob::query()->count())->toBe(2);
});
