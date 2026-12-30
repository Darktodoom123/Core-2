import { Button, Modal } from '@/components/ui';
import { CREDENTIAL_KINDS, FieldError } from './personnel-credential-helpers';
import type { PersonnelWorkspaceState } from './use-personnel-workspace';

export function CredentialUploadModal({
    state,
}: {
    state: PersonnelWorkspaceState;
}) {
    const {
        roster,
        setUploadTargetUserId,
        uploadMode,
        modalTrigger,
        uploadTargetUser,
        uploadForm,
        handleUploadSubmit,
    } = state;
    const people = roster?.people ?? [];

    return (
        <>
            {/* Upload Modal */}
            {uploadTargetUser && (
                <Modal
                    open
                    returnFocusTo={modalTrigger}
                    onClose={() => {
                        if (!uploadForm.processing) {
                            setUploadTargetUserId(null);
                        }
                    }}
                    title={`Add Credential for ${uploadTargetUser.name}`}
                    size="md"
                    footer={
                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={uploadForm.processing}
                                onClick={() => setUploadTargetUserId(null)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                form="add-credential-form"
                                variant="primary"
                                disabled={uploadForm.processing}
                            >
                                {uploadForm.processing
                                    ? 'Saving...'
                                    : 'Save credential'}
                            </Button>
                        </div>
                    }
                >
                    <form
                        id="add-credential-form"
                        onSubmit={handleUploadSubmit}
                        className="space-y-4"
                    >
                        {uploadMode === 'header' && people.length > 1 && (
                            <div>
                                <label
                                    htmlFor="upload-personnel-user"
                                    className="block text-xs font-semibold text-ink"
                                >
                                    Personnel member
                                </label>
                                <select
                                    id="upload-personnel-user"
                                    value={uploadTargetUser.id}
                                    onChange={(e) =>
                                        setUploadTargetUserId(
                                            Number(e.target.value),
                                        )
                                    }
                                    className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                >
                                    {people.map((u) => (
                                        <option key={u.id} value={u.id}>
                                            {u.name} ({u.role_label})
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                        <div>
                            <label
                                htmlFor="credential-kind"
                                className="block text-xs font-semibold text-ink"
                            >
                                Credential Kind
                            </label>
                            <select
                                id="credential-kind"
                                aria-invalid={Boolean(uploadForm.errors.kind)}
                                aria-describedby={
                                    uploadForm.errors.kind
                                        ? 'credential-kind-error'
                                        : undefined
                                }
                                value={uploadForm.data.kind}
                                onChange={(e) =>
                                    uploadForm.setData('kind', e.target.value)
                                }
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            >
                                {CREDENTIAL_KINDS.map((k) => (
                                    <option key={k.value} value={k.value}>
                                        {k.label}
                                    </option>
                                ))}
                            </select>
                            <FieldError
                                id="credential-kind-error"
                                message={uploadForm.errors.kind}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="credential-type"
                                className="block text-xs font-semibold text-ink"
                            >
                                Credential Type / Title
                            </label>
                            <input
                                id="credential-type"
                                aria-invalid={Boolean(
                                    uploadForm.errors.credential_type,
                                )}
                                aria-describedby={
                                    uploadForm.errors.credential_type
                                        ? 'credential-type-error'
                                        : undefined
                                }
                                type="text"
                                required
                                value={uploadForm.data.credential_type}
                                onChange={(e) =>
                                    uploadForm.setData(
                                        'credential_type',
                                        e.target.value,
                                    )
                                }
                                placeholder="e.g. Heavy Mobile Crane NC-III"
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="credential-type-error"
                                message={uploadForm.errors.credential_type}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="credential-number"
                                className="block text-xs font-semibold text-ink"
                            >
                                Credential / License Number
                            </label>
                            <input
                                id="credential-number"
                                aria-invalid={Boolean(
                                    uploadForm.errors.credential_number,
                                )}
                                aria-describedby={
                                    uploadForm.errors.credential_number
                                        ? 'credential-number-error'
                                        : undefined
                                }
                                type="text"
                                required
                                value={uploadForm.data.credential_number}
                                onChange={(e) =>
                                    uploadForm.setData(
                                        'credential_number',
                                        e.target.value,
                                    )
                                }
                                placeholder="e.g. TESDA-NC3-99120"
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="credential-number-error"
                                message={uploadForm.errors.credential_number}
                            />
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                                <label
                                    htmlFor="credential-authority"
                                    className="block text-xs font-semibold text-ink"
                                >
                                    Issuing Authority
                                </label>
                                <input
                                    id="credential-authority"
                                    aria-invalid={Boolean(
                                        uploadForm.errors.issuing_authority,
                                    )}
                                    aria-describedby={
                                        uploadForm.errors.issuing_authority
                                            ? 'credential-authority-error'
                                            : undefined
                                    }
                                    type="text"
                                    value={uploadForm.data.issuing_authority}
                                    onChange={(e) =>
                                        uploadForm.setData(
                                            'issuing_authority',
                                            e.target.value,
                                        )
                                    }
                                    placeholder="e.g. TESDA Central Office"
                                    className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                />
                                <FieldError
                                    id="credential-authority-error"
                                    message={
                                        uploadForm.errors.issuing_authority
                                    }
                                />
                            </div>
                            <div>
                                <label
                                    htmlFor="credential-issued-at"
                                    className="block text-xs font-semibold text-ink"
                                >
                                    Issued Date
                                </label>
                                <input
                                    id="credential-issued-at"
                                    aria-invalid={Boolean(
                                        uploadForm.errors.issued_at,
                                    )}
                                    aria-describedby={
                                        uploadForm.errors.issued_at
                                            ? 'credential-issued-at-error'
                                            : undefined
                                    }
                                    type="date"
                                    value={uploadForm.data.issued_at}
                                    onChange={(e) =>
                                        uploadForm.setData(
                                            'issued_at',
                                            e.target.value,
                                        )
                                    }
                                    className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                />
                                <FieldError
                                    id="credential-issued-at-error"
                                    message={uploadForm.errors.issued_at}
                                />
                            </div>
                        </div>
                        <div>
                            <label
                                htmlFor="credential-expires-at"
                                className="block text-xs font-semibold text-ink"
                            >
                                Expiration Date
                            </label>
                            <input
                                id="credential-expires-at"
                                aria-invalid={Boolean(
                                    uploadForm.errors.expires_at,
                                )}
                                aria-describedby={
                                    uploadForm.errors.expires_at
                                        ? 'credential-expires-at-error'
                                        : undefined
                                }
                                type="date"
                                value={uploadForm.data.expires_at}
                                onChange={(e) =>
                                    uploadForm.setData(
                                        'expires_at',
                                        e.target.value,
                                    )
                                }
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="credential-expires-at-error"
                                message={uploadForm.errors.expires_at}
                            />
                            <span className="mt-0.5 block text-[11px] text-ink-soft">
                                Leave blank if no expiration date is specified.
                            </span>
                        </div>
                        <div>
                            <label
                                htmlFor="credential-file"
                                className="block text-xs font-semibold text-ink"
                            >
                                Attachment File (PDF, PNG, JPEG &le; 10MB)
                            </label>
                            <input
                                id="credential-file"
                                aria-invalid={Boolean(uploadForm.errors.file)}
                                aria-describedby={
                                    uploadForm.errors.file
                                        ? 'credential-file-error'
                                        : undefined
                                }
                                type="file"
                                accept="application/pdf,image/png,image/jpeg"
                                onChange={(e) =>
                                    uploadForm.setData(
                                        'file',
                                        e.target.files?.[0] ?? null,
                                    )
                                }
                                className="mt-1 min-h-11 w-full text-xs text-ink-soft focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="credential-file-error"
                                message={uploadForm.errors.file}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="credential-notes"
                                className="block text-xs font-semibold text-ink"
                            >
                                Operational Notes / Conditions
                            </label>
                            <textarea
                                id="credential-notes"
                                aria-invalid={Boolean(uploadForm.errors.notes)}
                                aria-describedby={
                                    uploadForm.errors.notes
                                        ? 'credential-notes-error'
                                        : undefined
                                }
                                value={uploadForm.data.notes}
                                onChange={(e) =>
                                    uploadForm.setData('notes', e.target.value)
                                }
                                rows={2}
                                placeholder="Optional restrictions or endorsement details..."
                                className="mt-1 min-h-20 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="credential-notes-error"
                                message={uploadForm.errors.notes}
                            />
                        </div>
                    </form>
                </Modal>
            )}
        </>
    );
}
