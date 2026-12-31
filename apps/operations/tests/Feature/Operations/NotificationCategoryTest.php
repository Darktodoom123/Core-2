<?php

use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Notifications\OfficeAlertNotification;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    $this->manager = User::factory()->create();
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
});

function categoryNotice(User $user, array $data, string $type = OfficeAlertNotification::class, int $minutesAgo = 0): Notification
{
    $notice = Notification::query()->create([
        'type' => $type,
        'notifiable_type' => $user->getMorphClass(),
        'notifiable_id' => $user->id,
        'status' => 'unread',
        'data' => ['message' => 'Test', ...$data],
    ]);
    $notice->forceFill(['created_at' => now()->subMinutes($minutesAgo)])->save();

    return $notice;
}

it('counts every category on the server, beyond the rows on the page', function (): void {
    foreach (range(1, 101) as $index) {
        categoryNotice($this->manager, ['event' => 'dispatch.assigned', 'n' => $index]);
    }
    categoryNotice($this->manager, ['event' => 'safety.sos_received'], minutesAgo: 500);
    categoryNotice($this->manager, ['event' => 'inspection.lockout'], minutesAgo: 500);
    categoryNotice($this->manager, ['event' => 'fuel.submitted'], minutesAgo: 500);
    categoryNotice($this->manager, ['event' => 'dispatch.assigned', 'category' => 'fuel'], minutesAgo: 500);
    categoryNotice($this->manager, ['event' => 'account.changed'], minutesAgo: 500);
    categoryNotice($this->manager, [], type: 'sos.raised', minutesAgo: 500);
    categoryNotice(User::factory()->create(), ['event' => 'fuel.submitted']);

    $counts = ['safety' => 3, 'dispatch' => 101, 'fuel' => 2, 'system' => 1];

    $this->actingAs($this->manager)
        ->getJson('/operations/notifications')
        ->assertOk()
        ->assertJsonPath('total', 107)
        ->assertJsonPath('category_counts', $counts);

    $this->actingAs($this->manager)
        ->get('/?view=notifications')
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->has('notifications', 100)
            ->where('notifications_total', 107)
            ->where('notifications_category_counts', $counts));
});

it('returns only the asked category, including rows older than the first page', function (): void {
    foreach (range(1, 30) as $index) {
        categoryNotice($this->manager, ['event' => 'dispatch.assigned', 'n' => $index]);
    }
    $sos = categoryNotice($this->manager, ['event' => 'safety.sos_received'], minutesAgo: 900);

    $this->actingAs($this->manager)
        ->getJson('/operations/notifications?category=safety')
        ->assertOk()
        ->assertJsonPath('total', 1)
        ->assertJsonPath('data.0.id', $sos->id);
});

it('rejects an unknown category', function (): void {
    $this->actingAs($this->manager)
        ->getJson('/operations/notifications?category=payroll')
        ->assertUnprocessable()
        ->assertJsonValidationErrors('category');
});
