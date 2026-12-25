import { Button, Modal } from '@/components/ui';
import { FieldError } from './personnel-credential-helpers';
import type { PersonnelWorkspaceState } from './use-personnel-workspace';

export function CredentialReplaceModal({
    state,
}: {
    state: PersonnelWorkspaceState;
}) {
    const {
        replacingTarget,
        setReplacingTarget,
        modalTrigger,
        replaceForm,
        handleReplaceSubmit,
    } = state;

    return (
        <>
            {/* Replace File Modal */}
            {replacingTarget && (
                <Modal
                    open
                    returnFocusTo={modalTrigger}
                    onClose={() => {
                        if (!replaceForm.processing) {
                            setReplacingTarget(null);
                        }
                    }}
                    title="Replace file Attachment"
                    description={`${replacingTarget.user.name} · ${replacingTarget.cred.credential_type}`}
                    size="md"
                    footer={
                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={replaceForm.processing}
                                onClick={() => setReplacingTarget(null)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                form="replace-credential-form"
                                variant="primary"
                                disabled={replaceForm.processing}
                            >
                                {replaceForm.processing
                                    ? 'Uploading...'
                                    : 'Replace file'}
                            </Button>
                        </div>
                    }
                >
                    <form
                        id="replace-credential-form"
                        onSubmit={handleReplaceSubmit}
                        className="space-y-4"
                    >
                        <p className="text-xs text-ink-soft">
                            Replacing this file will archive the previous
                            version and attach the new file to credential{' '}
                            <span className="font-semibold text-ink">
                                {replacingTarget.cred.credential_number}
                            </span>
                            .
                        </p>
                        <div>
                            <label
                                htmlFor="replace-credential-file"
                                className="block text-xs font-semibold text-ink"
                            >
                                New File (PDF, PNG, JPEG &le; 10MB)
                            </label>
                            <input
                                id="replace-credential-file"
                                aria-invalid={Boolean(replaceForm.errors.file)}
                                aria-describedby={
                                    replaceForm.errors.file
                                        ? 'replace-credential-file-error'
                                        : undefined
                                }
                                type="file"
                                required
                                accept="application/pdf,image/png,image/jpeg"
                                onChange={(e) =>
                                    replaceForm.setData(
                                        'file',
                                        e.target.files?.[0] ?? null,
                                    )
                                }
                                className="mt-1 min-h-11 w-full text-xs text-ink-soft focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="replace-credential-file-error"
                                message={replaceForm.errors.file}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="replace-credential-expires-at"
                                className="block text-xs font-semibold text-ink"
                            >
                                New Expiration Date (if renewed)
                            </label>
                            <input
                                id="replace-credential-expires-at"
                                aria-invalid={Boolean(
                                    replaceForm.errors.expires_at,
                                )}
                                aria-describedby={
                                    replaceForm.errors.expires_at
                                        ? 'replace-credential-expires-at-error'
                                        : undefined
                                }
                                type="date"
                                value={replaceForm.data.expires_at}
                                onChange={(e) =>
                                    replaceForm.setData(
                                        'expires_at',
                                        e.target.value,
                                    )
                                }
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="replace-credential-expires-at-error"
                                message={replaceForm.errors.expires_at}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="replace-credential-notes"
                                className="block text-xs font-semibold text-ink"
                            >
                                Replacement Reason / Notes
                            </label>
                            <textarea
                                id="replace-credential-notes"
                                aria-invalid={Boolean(replaceForm.errors.notes)}
                                aria-describedby={
                                    replaceForm.errors.notes
                                        ? 'replace-credential-notes-error'
                                        : undefined
                                }
                                value={replaceForm.data.notes}
                                onChange={(e) =>
                                    replaceForm.setData('notes', e.target.value)
                                }
                                rows={2}
                                placeholder="e.g. Renewed license for 2026-2029 cycle."
                                className="mt-1 min-h-20 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="replace-credential-notes-error"
                                message={replaceForm.errors.notes}
                            />
                        </div>
                    </form>
                </Modal>
            )}
        </>
    );
}
