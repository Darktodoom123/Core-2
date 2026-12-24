<?php

namespace App\Shared\Assets\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Fleet\Enums\AssetDocumentCategory;
use App\Modules\Fleet\Enums\AssetDocumentStatus;
use App\Modules\Fleet\Models\AssetDocument;
use App\Platform\Attachments\Actions\UploadAttachmentAction;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class AssetDocumentController extends Controller
{
    public function store(Request $request, OperationalAsset $operationalAsset, UploadAttachmentAction $uploadAction, RecordAuditEvent $audit): JsonResponse|RedirectResponse
    {
        $isFleet = in_array($operationalAsset->kind, ['truck', 'vehicle'], true);
        Gate::authorize(($isFleet ? PermissionName::FleetUpdateStatus : PermissionName::EquipmentUpdateStatus)->value);

        $validated = $request->validate([
            'category' => ['required', 'string', Rule::in(AssetDocumentCategory::values())],
            'title' => ['nullable', 'string', 'max:255'],
            'document_number' => ['nullable', 'string', 'max:96'],
            'issuing_authority' => ['nullable', 'string', 'max:128'],
            'issued_at' => ['nullable', 'date'],
            'expires_at' => ['nullable', 'date', 'after_or_equal:issued_at'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'file' => ['required', 'file', 'max:10240', $this->allowedDocumentMimetypesRule()],
            // A renewal names the earlier permit it replaces; it must be the same asset and category.
            'supersedes_document_id' => [
                'nullable',
                'integer',
                Rule::exists('asset_documents', 'id')
                    ->where('operational_asset_id', $operationalAsset->id)
                    ->where('category', (string) $request->input('category'))
                    ->where('status', AssetDocumentStatus::Active->value),
            ],
        ]);

        $supersededId = isset($validated['supersedes_document_id']) ? (int) $validated['supersedes_document_id'] : null;

        // Remote storage I/O stays strictly outside the database transaction.
        $staged = $uploadAction->stageFile($request->file('file'));

        try {
            $document = DB::transaction(function () use ($request, $operationalAsset, $validated, $staged, $supersededId, $uploadAction, $audit): AssetDocument {
                $document = AssetDocument::query()->create([
                    'operational_asset_id' => $operationalAsset->id,
                    'category' => $validated['category'],
                    'document_type' => $validated['document_type'] ?? $validated['category'],
                    'title' => $validated['title'] ?? ucwords(str_replace('_', ' ', $validated['category'])),
                    'document_number' => $validated['document_number'] ?? 'N/A',
                    'issuing_authority' => $validated['issuing_authority'] ?? 'Self/Company',
                    'issued_at' => $validated['issued_at'] ?? null,
                    'expires_at' => $validated['expires_at'] ?? null,
                    'notes' => $validated['notes'] ?? null,
                    'status' => AssetDocumentStatus::Active,
                    'created_by' => $request->user()->id,
                ]);

                $attachment = $uploadAction->persistStaged(
                    uploader: $request->user(),
                    owner: $document,
                    staged: $staged,
                    kind: 'asset_document',
                );

                if ($supersededId !== null) {
                    AssetDocument::query()
                        ->whereKey($supersededId)
                        ->where('status', AssetDocumentStatus::Active->value)
                        ->lockForUpdate()
                        ->first()
                        ?->update([
                            'status' => AssetDocumentStatus::Superseded,
                            'updated_by' => $request->user()->id,
                        ]);
                }

                $audit->handle($request->user(), $operationalAsset, 'asset.document_added', null, [
                    'document_id' => $document->id,
                    'attachment_id' => $attachment->id,
                    'supersedes_document_id' => $supersededId,
                ]);

                return $document;
            });
        } catch (\Throwable $e) {
            $uploadAction->cleanupStaged($staged);
            throw $e;
        }

        if ($request->header('X-Inertia')) {
            return back()->with('flash', ['tone' => 'success', 'message' => 'Document added successfully.']);
        }

        return response()->json(['data' => $document->load('latestAttachment')], 201);
    }

    public function update(Request $request, OperationalAsset $operationalAsset, AssetDocument $document, RecordAuditEvent $audit): JsonResponse|RedirectResponse
    {
        $isFleet = in_array($operationalAsset->kind, ['truck', 'vehicle'], true);
        Gate::authorize(($isFleet ? PermissionName::FleetUpdateStatus : PermissionName::EquipmentUpdateStatus)->value);
        abort_unless($document->operational_asset_id === $operationalAsset->id, 404);

        $effectiveIssuedAt = $request->exists('issued_at')
            ? $request->input('issued_at')
            : $document->issued_at?->toDateString();
        $expiresAtRules = ['nullable', 'date'];
        if (is_string($effectiveIssuedAt) && trim($effectiveIssuedAt) !== '') {
            $expiresAtRules[] = 'after_or_equal:'.$effectiveIssuedAt;
        }

        $validated = $request->validate([
            'category' => ['sometimes', 'string', Rule::in(AssetDocumentCategory::values())],
            'title' => ['sometimes', 'string', 'max:255'],
            'document_number' => ['nullable', 'string', 'max:96'],
            'issuing_authority' => ['nullable', 'string', 'max:128'],
            'issued_at' => ['nullable', 'date'],
            'expires_at' => $expiresAtRules,
            'notes' => ['nullable', 'string', 'max:1000'],
            'status' => ['sometimes', Rule::enum(AssetDocumentStatus::class)],
        ]);

        DB::transaction(function () use ($request, $operationalAsset, $document, $validated, $audit): void {
            $locked = AssetDocument::query()->lockForUpdate()->findOrFail($document->id);
            if (isset($validated['status'])) {
                $targetStatus = AssetDocumentStatus::from((string) $validated['status']);
                if (! $locked->status->canTransitionTo($targetStatus)) {
                    throw ValidationException::withMessages([
                        'status' => "Cannot transition a {$locked->status->label()} document to {$targetStatus->label()}.",
                    ]);
                }
            }
            $before = $locked->toArray();
            $locked->fill($validated);
            if ($locked->issued_at !== null && $locked->expires_at !== null && $locked->expires_at->lt($locked->issued_at)) {
                throw ValidationException::withMessages([
                    'expires_at' => 'The expiration date must be on or after the issue date.',
                ]);
            }
            $locked->updated_by = $request->user()->id;
            $locked->save();

            $audit->handle($request->user(), $operationalAsset, 'asset.document_updated', $before, $locked->fresh()?->toArray());
        });

        if ($request->header('X-Inertia')) {
            return back()->with('flash', ['tone' => 'success', 'message' => 'Document updated successfully.']);
        }

        return response()->json(['data' => $document->fresh()->load('latestAttachment')]);
    }

    public function replace(Request $request, OperationalAsset $operationalAsset, AssetDocument $document, UploadAttachmentAction $uploadAction, RecordAuditEvent $audit): JsonResponse|RedirectResponse
    {
        $isFleet = in_array($operationalAsset->kind, ['truck', 'vehicle'], true);
        Gate::authorize(($isFleet ? PermissionName::FleetUpdateStatus : PermissionName::EquipmentUpdateStatus)->value);
        abort_unless($document->operational_asset_id === $operationalAsset->id, 404);

        $expiresAtRules = ['nullable', 'date'];
        if ($document->issued_at !== null) {
            $expiresAtRules[] = 'after_or_equal:'.$document->issued_at->toDateString();
        }

        $validated = $request->validate([
            'file' => ['required', 'file', 'max:10240', $this->allowedDocumentMimetypesRule()],
            'notes' => ['nullable', 'string', 'max:1000'],
            'expires_at' => $expiresAtRules,
        ]);

        if (! $document->status->isActive()) {
            throw ValidationException::withMessages([
                'status' => 'Only active documents can be replaced.',
            ]);
        }

        // Store the new file first (remote I/O stays outside the transaction).
        $attachment = $uploadAction->execute(
            uploader: $request->user(),
            owner: $document,
            file: $request->file('file'),
            kind: 'asset_document'
        );

        try {
            /** @var Collection<int, Attachment> $replaced */
            $replaced = DB::transaction(function () use ($request, $operationalAsset, $document, $validated, $attachment, $audit): Collection {
                $locked = AssetDocument::query()->lockForUpdate()->findOrFail($document->id);
                if (! $locked->status->isActive()) {
                    throw ValidationException::withMessages([
                        'status' => 'Only active documents can be replaced.',
                    ]);
                }
                if (array_key_exists('notes', $validated)) {
                    $locked->notes = $validated['notes'];
                }
                if (array_key_exists('expires_at', $validated)) {
                    $locked->expires_at = $validated['expires_at'];
                }
                $locked->updated_by = $request->user()->id;
                $locked->save();

                $replaced = $locked->attachments()->where('id', '!=', $attachment->id)->lockForUpdate()->get();
                Attachment::query()->whereKey($replaced->modelKeys())->delete();

                $audit->handle($request->user(), $operationalAsset, 'asset.document_replaced', null, [
                    'document_id' => $locked->id,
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
            return back()->with('flash', ['tone' => 'success', 'message' => 'Document replaced successfully.']);
        }

        return response()->json(['data' => $document->fresh()->load('latestAttachment')]);
    }

    public function destroy(Request $request, OperationalAsset $operationalAsset, AssetDocument $document, RecordAuditEvent $audit): JsonResponse|RedirectResponse
    {
        $isFleet = in_array($operationalAsset->kind, ['truck', 'vehicle'], true);
        Gate::authorize(($isFleet ? PermissionName::FleetUpdateStatus : PermissionName::EquipmentUpdateStatus)->value);
        abort_unless($document->operational_asset_id === $operationalAsset->id, 404);

        // Soft delete: the record and its file stay on hand as compliance evidence.
        DB::transaction(function () use ($request, $operationalAsset, $document, $audit): void {
            $locked = AssetDocument::query()->lockForUpdate()->findOrFail($document->id);
            $before = $locked->toArray();
            $locked->delete();

            $audit->handle($request->user(), $operationalAsset, 'asset.document_removed', $before, [
                'deleted_at' => $locked->deleted_at?->toIso8601String(),
            ]);
        });

        if ($request->header('X-Inertia')) {
            return back()->with('flash', ['tone' => 'success', 'message' => 'Document removed successfully.']);
        }

        return response()->json(['message' => 'Document removed successfully.']);
    }

    public function restore(Request $request, OperationalAsset $operationalAsset, AssetDocument $document, RecordAuditEvent $audit): JsonResponse|RedirectResponse
    {
        $isFleet = in_array($operationalAsset->kind, ['truck', 'vehicle'], true);
        Gate::authorize(($isFleet ? PermissionName::FleetUpdateStatus : PermissionName::EquipmentUpdateStatus)->value);
        // The route binds trashed models, so also reject a removed asset and a document that was never removed.
        abort_unless(! $operationalAsset->trashed() && $document->operational_asset_id === $operationalAsset->id && $document->trashed(), 404);

        $restored = DB::transaction(function () use ($request, $operationalAsset, $document, $audit): AssetDocument {
            $locked = AssetDocument::onlyTrashed()->lockForUpdate()->findOrFail($document->id);
            $before = ['deleted_at' => $locked->deleted_at?->toIso8601String()];
            $locked->updated_by = $request->user()->id;
            $locked->restore();

            $audit->handle($request->user(), $operationalAsset, 'asset.document_restored', $before, [
                'document_id' => $locked->id,
                'deleted_at' => null,
            ]);

            return $locked;
        });

        if ($request->header('X-Inertia')) {
            return back()->with('flash', ['tone' => 'success', 'message' => 'Document restored successfully.']);
        }

        return response()->json(['data' => $restored->load('latestAttachment')]);
    }

    private function allowedDocumentMimetypesRule(): string
    {
        $configured = array_keys((array) config('attachments.mime_extensions', []));
        $mimes = $configured !== []
            ? $configured
            : [
                'application/pdf',
                'image/jpeg',
                'image/png',
                'image/webp',
                'image/heic',
                'image/heif',
                'image/heic-sequence',
                'image/heif-sequence',
            ];

        return 'mimetypes:'.implode(',', $mimes);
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
