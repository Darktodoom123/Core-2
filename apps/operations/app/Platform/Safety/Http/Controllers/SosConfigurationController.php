<?php

namespace App\Platform\Safety\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Safety\Actions\UpsertSosEmergencyContact;
use App\Platform\Safety\Http\Requests\StoreSosEmergencyContactRequest;
use App\Platform\Safety\Models\SosEmergencyContact;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

final class SosConfigurationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('configure', SosEmergencyContact::class);

        $query = $request->boolean('include_inactive', false)
            ? SosEmergencyContact::query()->orderBy('escalation_order')->orderBy('id')
            : SosEmergencyContact::query()->active();

        return response()->json([
            'data' => $query->get()->map(fn (SosEmergencyContact $contact): array => $this->serializeContact($contact))->values()->all(),
        ]);
    }

    public function store(StoreSosEmergencyContactRequest $request, UpsertSosEmergencyContact $action): JsonResponse
    {
        Gate::authorize('configure', SosEmergencyContact::class);
        /** @var array{name: string, role_label: string, phone_e164: string, escalation_order: int, is_active: bool} $data */
        $data = [
            ...$request->validated(),
            'is_active' => $request->boolean('is_active', true),
        ];
        $contact = $action->handle($data, new SosEmergencyContact, $request->user());

        return response()->json(['data' => ['id' => $contact->id, 'name' => $contact->name]], 201);
    }

    public function update(StoreSosEmergencyContactRequest $request, SosEmergencyContact $sosEmergencyContact, UpsertSosEmergencyContact $action): JsonResponse
    {
        Gate::authorize('configure', SosEmergencyContact::class);
        /** @var array{name: string, role_label: string, phone_e164: string, escalation_order: int, is_active: bool} $data */
        $data = [
            ...$request->validated(),
            'is_active' => $request->boolean('is_active', $sosEmergencyContact->is_active),
        ];
        $contact = $action->handle($data, $sosEmergencyContact, $request->user());

        return response()->json(['data' => ['id' => $contact->id, 'name' => $contact->name]]);
    }

    public function deactivate(Request $request, SosEmergencyContact $sosEmergencyContact, RecordAuditEvent $audit): JsonResponse
    {
        Gate::authorize('configure', SosEmergencyContact::class);
        $before = [
            'name' => $sosEmergencyContact->name,
            'role_label' => $sosEmergencyContact->role_label,
            'escalation_order' => $sosEmergencyContact->escalation_order,
            'is_active' => $sosEmergencyContact->is_active,
        ];
        $sosEmergencyContact->update(['is_active' => false]);
        $audit->handle($request->user(), $sosEmergencyContact, 'safety.sos_contact_deactivated', $before, [
            ...$before,
            'is_active' => false,
        ]);

        return response()->json(['data' => ['id' => $sosEmergencyContact->id, 'is_active' => false]]);
    }

    public function reorder(Request $request, RecordAuditEvent $audit): JsonResponse
    {
        Gate::authorize('configure', SosEmergencyContact::class);

        /** @var array{contact_ids: list<int|string>} $validated */
        $validated = $request->validate([
            'contact_ids' => ['required', 'array', 'min:1'],
            'contact_ids.*' => ['required', 'integer', 'distinct', 'exists:sos_emergency_contacts,id'],
        ]);

        /** @var list<int> $orderedIds */
        $orderedIds = array_map(static fn (int|string $id): int => (int) $id, $validated['contact_ids']);

        /** @var list<array{id: int, name: string, role_label: string, escalation_order: int, is_active: bool}> $reordered */
        $reordered = DB::transaction(function () use ($orderedIds, $request, $audit): array {
            $sortedIds = $orderedIds;
            sort($sortedIds);

            /** @var Collection<int, SosEmergencyContact> $contacts */
            $contacts = SosEmergencyContact::query()
                ->whereIn('id', $sortedIds)
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            $before = [];
            $after = [];
            $updated = [];

            foreach ($orderedIds as $index => $contactId) {
                $contact = $contacts->get($contactId);
                if (! $contact instanceof SosEmergencyContact) {
                    continue;
                }

                $before[] = [
                    'id' => $contact->id,
                    'name' => $contact->name,
                    'escalation_order' => $contact->escalation_order,
                ];

                $nextOrder = $index + 1;
                if ($contact->escalation_order !== $nextOrder) {
                    $contact->update(['escalation_order' => $nextOrder]);
                }

                $after[] = [
                    'id' => $contact->id,
                    'name' => $contact->name,
                    'escalation_order' => $nextOrder,
                ];
                $updated[] = $this->serializeContact($contact);
            }

            $auditSubject = $contacts->first();
            if ($auditSubject instanceof SosEmergencyContact) {
                $audit->handle(
                    $request->user(),
                    $auditSubject,
                    'safety.sos_contacts_reordered',
                    ['order' => $before],
                    ['order' => $after],
                );
            }

            return $updated;
        });

        return response()->json(['data' => $reordered]);
    }

    /** @return array{id: int, name: string, role_label: string, escalation_order: int, is_active: bool} */
    private function serializeContact(SosEmergencyContact $contact): array
    {
        return [
            'id' => $contact->id,
            'name' => $contact->name,
            'role_label' => $contact->role_label,
            'escalation_order' => $contact->escalation_order,
            'is_active' => $contact->is_active,
        ];
    }
}
