<?php

namespace App\Platform\Identity\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Platform\Attachments\Actions\UploadAttachmentAction;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\PersonnelCredentialStatus;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use App\Platform\Identity\Queries\PersonnelCredentialRosterQuery;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Unique;
use Illuminate\Validation\ValidationException;

final class PersonnelController extends Controller
{
    public function credentialRoster(Request $request, PersonnelCredentialRosterQuery $roster): JsonResponse
    {
        Gate::authorize(PermissionName::UsersManage->value);
        $filters = $request->validate([
            'search' => ['sometimes', 'nullable', 'string', 'max:255'],
            'status' => ['sometimes', Rule::in(PersonnelCredentialRosterQuery::STATUSES)],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);

        return response()->json($roster->get(
            (string) ($filters['search'] ?? ''),
            (string) ($filters['status'] ?? 'all'),
            (int) ($filters['page'] ?? 1),
        ));
    }

    public function updateProfile(Request $request, User $user, RecordAuditEvent $audit): JsonResponse|RedirectResponse
    {
        Gate::authorize(PermissionName::UsersManage->value);
        $validated = $request->validate([
            'employee_number' => ['nullable', 'string', 'max:48', Rule::unique('personnel_profiles')->ignore($user->personnelProfile?->id)],
            'availability_status' => ['required', 'in:available,assigned,unavailable,on_leave'],
            'emergency_contact_name' => ['nullable', 'string', 'max:255'],
            'emergency_contact_phone' => ['nullable', 'string', 'max:32'],
        ]);
        $profile = DB::transaction(function () use ($request, $user, $validated, $audit) {
            $before = $user->personnelProfile()->lockForUpdate()->first()?->only(array_keys($validated));
            $profile = $user->personnelProfile()->updateOrCreate(['user_id' => $user->id], $validated);
            $audit->handle($request->user(), $user, 'personnel.profile_updated', $before, $profile->only(array_keys($validated)));

            return $profile;
        });

        if ($request->header('X-Inertia')) {
            return back()->with('flash', ['tone' => 'success', 'message' => 'Personnel profile updated.']);
        }

        return response()->json(['data' => $profile]);
    }

    public function storeCredential(Request $request, User $user, RecordAuditEvent $audit, UploadAttachmentAction $uploadAction): JsonResponse|RedirectResponse
    {
        Gate::authorize(PermissionName::UsersManage->value);
        $validated = $request->validate([
            'kind' => ['required', 'in:driver_license,operator_certification,qualification'],
            'credential_number' => ['required', 'string', 'max:96', $this->uniqueLiveNumber($request->input('kind'))],
            'credential_type' => ['required', 'string', 'max:64'],
            'issuing_authority' => ['nullable', 'string', 'max:128'],
            'issued_at' => ['nullable', 'date'],
            'expires_at' => ['nullable', 'date', 'after_or_equal:issued_at'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'file' => ['nullable', 'file', 'max:10240', 'mimetypes:application/pdf,image/jpeg,image/png,image/heic'],
        ]);

        $credential = PersonnelCredential::query()->create([
            'kind' => $validated['kind'],
            'credential_number' => $validated['credential_number'],
            'credential_type' => $validated['credential_type'],
            'issuing_authority' => $validated['issuing_authority'] ?? null,
            'issued_at' => $validated['issued_at'] ?? null,
            'expires_at' => $validated['expires_at'] ?? null,
            'notes' => $validated['notes'] ?? null,
            'user_id' => $user->id,
            'status' => 'active',
            'verified_by' => $request->user()->id,
            'verified_at' => now(),
        ]);

        $attachmentId = null;
        if ($request->hasFile('file')) {
            try {
                $attachment = $uploadAction->execute(
                    uploader: $request->user(),
                    owner: $credential,
                    file: $request->file('file'),
                    kind: 'personnel_credential'
                );
                $attachmentId = $attachment->id;
            } catch (\Throwable $e) {
                $credential->forceDelete();
                throw $e;
            }
        }

        try {
            $audit->handle($request->user(), $user, 'personnel.credential_added', null, ['credential_id' => $credential->id, 'kind' => $credential->kind, 'attachment_id' => $attachmentId]);
        } catch (\Throwable $e) {
            if (isset($attachment)) {
                $this->discardAttachment($attachment);
            }
            $credential->forceDelete();
            throw $e;
        }

        if ($request->header('X-Inertia')) {
            return back()->with('flash', ['tone' => 'success', 'message' => 'Credential added successfully.']);
        }

        return response()->json(['data' => $credential->load('latestAttachment')], 201);
    }

    public function updateCredential(Request $request, User $user, PersonnelCredential $credential, RecordAuditEvent $audit): JsonResponse|RedirectResponse
    {
        Gate::authorize(PermissionName::UsersManage->value);
        abort_unless($credential->user_id === $user->id, 404);

        $validated = $request->validate([
            'kind' => ['sometimes', 'in:driver_license,operator_certification,qualification'],
            'credential_number' => ['sometimes', 'string', 'max:96', $this->uniqueLiveNumber($request->input('kind', $credential->kind))->ignore($credential->id)],
            'credential_type' => ['sometimes', 'string', 'max:64'],
            'issuing_authority' => ['nullable', 'string', 'max:128'],
            'issued_at' => ['nullable', 'date'],
            'expires_at' => ['nullable', 'date', 'after_or_equal:issued_at'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'status' => ['sometimes', 'in:active,revoked,superseded'],
        ]);

        DB::transaction(function () use ($request, $user, $credential, $validated, $audit): void {
            $locked = PersonnelCredential::query()->lockForUpdate()->findOrFail($credential->id);

            if (isset($validated['status'])) {
                $currentStatus = $locked->statusEnum();
                $targetStatus = PersonnelCredentialStatus::from((string) $validated['status']);
                if ($currentStatus !== null && $currentStatus !== $targetStatus && ! $currentStatus->canTransitionTo($targetStatus)) {
                    throw ValidationException::withMessages([
                        'status' => "Cannot transition credential from '{$currentStatus->value}' to '{$targetStatus->value}'.",
                    ]);
                }
            }

            $before = $locked->toArray();
            $locked->update($validated);

            $audit->handle($request->user(), $user, 'personnel.credential_updated', $before, $locked->fresh()?->toArray());
        });

        if ($request->header('X-Inertia')) {
            return back()->with('flash', ['tone' => 'success', 'message' => 'Credential updated successfully.']);
        }

        return response()->json(['data' => $credential->fresh()->load('latestAttachment')]);
    }

    public function replaceCredential(Request $request, User $user, PersonnelCredential $credential, UploadAttachmentAction $uploadAction, RecordAuditEvent $audit): JsonResponse|RedirectResponse
    {
        Gate::authorize(PermissionName::UsersManage->value);
        abort_unless($credential->user_id === $user->id, 404);

        $validated = $request->validate([
            'file' => ['required', 'file', 'max:10240', 'mimetypes:application/pdf,image/jpeg,image/png,image/heic'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'expires_at' => ['nullable', 'date'],
        ]);

        // Store the new file first (remote I/O stays outside the transaction).
        $attachment = $uploadAction->execute(
            uploader: $request->user(),
            owner: $credential,
            file: $request->file('file'),
            kind: 'personnel_credential'
        );

        try {
            /** @var Collection<int, Attachment> $replaced */
            $replaced = DB::transaction(function () use ($request, $user, $credential, $validated, $attachment, $audit): Collection {
                $locked = PersonnelCredential::query()->lockForUpdate()->findOrFail($credential->id);
                if (array_key_exists('notes', $validated)) {
                    $locked->notes = $validated['notes'];
                }
                if (array_key_exists('expires_at', $validated)) {
                    $locked->expires_at = $validated['expires_at'];
                }
                $locked->save();

                $replaced = $locked->attachments()->where('id', '!=', $attachment->id)->lockForUpdate()->get();
                Attachment::query()->whereKey($replaced->modelKeys())->delete();

                $audit->handle($request->user(), $user, 'personnel.credential_replaced', null, [
                    'credential_id' => $locked->id,
                    'attachment_id' => $attachment->id,
                ]);

                return $replaced;
            });
        } catch (\Throwable $e) {
            $this->discardAttachment($attachment);
            throw $e;
        }

        // Old files are removed only after the database change has committed.
        $replaced->each(fn (Attachment $old) => $this->deleteStoredFile($old));

        if ($request->header('X-Inertia')) {
            return back()->with('flash', ['tone' => 'success', 'message' => 'Credential file replaced successfully.']);
        }

        return response()->json(['data' => $credential->fresh()->load('latestAttachment')]);
    }

    public function destroyCredential(Request $request, User $user, PersonnelCredential $credential, RecordAuditEvent $audit): JsonResponse|RedirectResponse
    {
        Gate::authorize(PermissionName::UsersManage->value);
        abort_unless($credential->user_id === $user->id, 404);

        // Soft delete: the record and its file stay on hand as compliance evidence.
        DB::transaction(function () use ($request, $user, $credential, $audit): void {
            $locked = PersonnelCredential::query()->lockForUpdate()->findOrFail($credential->id);
            $before = $locked->toArray();
            $locked->delete();

            $audit->handle($request->user(), $user, 'personnel.credential_removed', $before, [
                'deleted_at' => $locked->deleted_at?->toIso8601String(),
            ]);
        });

        if ($request->header('X-Inertia')) {
            return back()->with('flash', ['tone' => 'success', 'message' => 'Credential removed successfully.']);
        }

        return response()->json(['message' => 'Credential removed successfully.']);
    }

    public function restoreCredential(Request $request, User $user, PersonnelCredential $credential, RecordAuditEvent $audit): JsonResponse|RedirectResponse
    {
        Gate::authorize(PermissionName::UsersManage->value);
        // The route binds trashed models, so also reject a credential that was never removed.
        abort_unless($credential->user_id === $user->id && $credential->trashed(), 404);

        $restored = DB::transaction(function () use ($request, $user, $credential, $audit): PersonnelCredential {
            $locked = PersonnelCredential::onlyTrashed()->lockForUpdate()->findOrFail($credential->id);

            $numberInUse = PersonnelCredential::query()
                ->where('kind', $locked->kind)
                ->where('credential_number', $locked->credential_number)
                ->exists();
            if ($numberInUse) {
                throw ValidationException::withMessages([
                    'credential_number' => 'Another active credential already uses this number. Remove it before restoring this one.',
                ]);
            }

            $before = ['deleted_at' => $locked->deleted_at?->toIso8601String()];
            $locked->restore();

            $audit->handle($request->user(), $user, 'personnel.credential_restored', $before, [
                'credential_id' => $locked->id,
                'deleted_at' => null,
            ]);

            return $locked;
        });

        if ($request->header('X-Inertia')) {
            return back()->with('flash', ['tone' => 'success', 'message' => 'Credential restored successfully.']);
        }

        return response()->json(['data' => $restored->load('latestAttachment')]);
    }

    /** A credential number is unique per kind among credentials that have not been removed. */
    private function uniqueLiveNumber(mixed $kind): Unique
    {
        return Rule::unique('personnel_credentials', 'credential_number')
            ->where('kind', is_string($kind) ? $kind : '')
            ->whereNull('deleted_at');
    }

    private function discardAttachment(Attachment $attachment): void
    {
        $attachment->delete();
        $this->deleteStoredFile($attachment);
    }

    private function deleteStoredFile(Attachment $attachment): void
    {
        $disk = Storage::disk($attachment->disk);
        if ($disk->exists($attachment->path) && ! $disk->delete($attachment->path)) {
            Log::warning('attachment.file_cleanup_failed', ['attachment_id' => $attachment->id, 'disk' => $attachment->disk]);
        }
    }
}
