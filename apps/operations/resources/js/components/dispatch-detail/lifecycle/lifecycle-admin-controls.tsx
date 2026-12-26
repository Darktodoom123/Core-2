import { Button } from '@/components/ui';
import type { LifecycleControlsState } from './use-lifecycle-controls';

export function LifecycleAdminControls({
    lifecycle,
}: {
    lifecycle: LifecycleControlsState;
}) {
    const {
        activeAction,
        dispatchAction,
        adminDetailsRef,
        refreshing,
        setAbortDialogOpen,
        setAbortError,
        reopenForm,
        archiveForm,
        restoreForm,
        reopenErrors,
        archiveErrors,
        restoreErrors,
        reopenError,
        archiveError,
        restoreError,
        isInField,
        archiveBlocked,
        canReopen,
        canArchive,
        canRestore,
        canEmergencyAbort,
        hasSecondaryAdminControls,
        handleReopen,
        handleArchive,
        handleRestore,
        refresh,
    } = lifecycle;

    return (
        <>
            {hasSecondaryAdminControls && (
                <details
                    ref={adminDetailsRef}
                    id="administrative-actions"
                    className="group overflow-hidden rounded-xl border border-line bg-surface"
                    aria-busy={
                        reopenForm.processing ||
                        archiveForm.processing ||
                        restoreForm.processing ||
                        refreshing
                    }
                >
                    <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring sm:px-5">
                        <span>
                            <span className="block font-semibold text-ink">
                                Administrative actions
                            </span>
                            <span className="mt-0.5 block text-xs text-ink-soft">
                                Reopening, archive, and restore controls.
                            </span>
                        </span>
                        <span className="text-sm text-ink-soft group-open:hidden">
                            Show
                        </span>
                        <span className="hidden text-sm text-ink-soft group-open:inline">
                            Hide
                        </span>
                    </summary>
                    <div className="space-y-4 px-4 py-4 sm:px-5">
                        {activeAction === 'reopen' ? (
                            <form onSubmit={handleReopen} className="space-y-3">
                                <h3 className="text-sm font-semibold">
                                    Reopen dispatch job
                                </h3>
                                <p className="text-xs text-ink-soft">
                                    Reopening will return this job to draft
                                    status so resources can be re-assigned and
                                    re-activated.
                                </p>
                                {reopenError && (
                                    <div
                                        className="rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger"
                                        role="alert"
                                        aria-live="assertive"
                                        aria-atomic="true"
                                    >
                                        <p>{reopenError}</p>
                                        {reopenErrors.version && (
                                            <Button
                                                type="button"
                                                variant="quiet"
                                                className="mt-2 text-danger"
                                                onClick={refresh}
                                                disabled={refreshing}
                                            >
                                                {refreshing
                                                    ? 'Refreshing...'
                                                    : 'Refresh current job'}
                                            </Button>
                                        )}
                                    </div>
                                )}
                                <div>
                                    <label
                                        htmlFor="reopen-reason"
                                        className="block text-xs font-medium text-ink"
                                    >
                                        Reopen reason (optional)
                                    </label>
                                    <textarea
                                        id="reopen-reason"
                                        rows={2}
                                        maxLength={1000}
                                        className="focus-visible:border-border-focus mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                        value={reopenForm.data.reason}
                                        onChange={(e) =>
                                            reopenForm.setData(
                                                'reason',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Reason for reopening cancelled dispatch..."
                                        aria-invalid={
                                            reopenForm.errors.reason
                                                ? 'true'
                                                : undefined
                                        }
                                        aria-describedby={
                                            reopenForm.errors.reason
                                                ? 'reopen-reason-error'
                                                : undefined
                                        }
                                    />
                                    {reopenForm.errors.reason && (
                                        <p
                                            id="reopen-reason-error"
                                            className="mt-1 text-xs text-danger"
                                            role="alert"
                                            aria-live="assertive"
                                            aria-atomic="true"
                                        >
                                            {reopenForm.errors.reason}
                                        </p>
                                    )}
                                </div>
                                <div className="flex gap-2">
                                    <Button
                                        type="submit"
                                        variant="primary"
                                        disabled={reopenForm.processing}
                                    >
                                        {reopenForm.processing
                                            ? 'Reopening...'
                                            : 'Confirm reopen to draft'}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="quiet"
                                        onClick={() =>
                                            dispatchAction({ type: 'CLOSE' })
                                        }
                                        disabled={reopenForm.processing}
                                    >
                                        Dismiss
                                    </Button>
                                </div>
                            </form>
                        ) : activeAction === 'archive' ? (
                            <form
                                onSubmit={handleArchive}
                                className="space-y-3"
                            >
                                <h3 className="text-sm font-semibold text-danger">
                                    Archive dispatch job
                                </h3>
                                <p className="text-xs text-ink-soft">
                                    Archiving soft-deletes this job and removes
                                    it from normal operational views.
                                </p>
                                {archiveError && (
                                    <div
                                        className="rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger"
                                        role="alert"
                                        aria-live="assertive"
                                        aria-atomic="true"
                                    >
                                        {archiveError}
                                    </div>
                                )}
                                <div>
                                    <label
                                        htmlFor="archive-reason"
                                        className="block text-xs font-medium text-ink"
                                    >
                                        Archive reason (optional)
                                    </label>
                                    <textarea
                                        id="archive-reason"
                                        rows={2}
                                        maxLength={1000}
                                        className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus-visible:border-danger focus-visible:ring-1 focus-visible:ring-danger focus-visible:outline-hidden"
                                        value={archiveForm.data.reason}
                                        onChange={(e) =>
                                            archiveForm.setData(
                                                'reason',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Reason for archiving this dispatch..."
                                        aria-invalid={
                                            archiveErrors.reason
                                                ? 'true'
                                                : undefined
                                        }
                                        aria-describedby={
                                            archiveErrors.reason
                                                ? 'archive-reason-error'
                                                : undefined
                                        }
                                    />
                                    {archiveErrors.reason && (
                                        <p
                                            id="archive-reason-error"
                                            className="mt-1 text-xs text-danger"
                                            role="alert"
                                            aria-live="assertive"
                                            aria-atomic="true"
                                        >
                                            {archiveForm.errors.reason}
                                        </p>
                                    )}
                                </div>
                                <div className="flex gap-2">
                                    <Button
                                        type="submit"
                                        variant="primary"
                                        className="bg-danger text-white hover:bg-danger/90"
                                        disabled={archiveForm.processing}
                                    >
                                        {archiveForm.processing
                                            ? 'Archiving...'
                                            : 'Confirm archive'}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="quiet"
                                        onClick={() =>
                                            dispatchAction({ type: 'CLOSE' })
                                        }
                                        disabled={archiveForm.processing}
                                    >
                                        Dismiss
                                    </Button>
                                </div>
                            </form>
                        ) : activeAction === 'restore' ? (
                            <form
                                onSubmit={handleRestore}
                                className="space-y-3"
                            >
                                <h3 className="text-sm font-semibold text-ink">
                                    Restore dispatch job
                                </h3>
                                <p className="text-xs text-ink-soft">
                                    Restoring will recover this archived
                                    dispatch back into operational views with
                                    its pre-archive status.
                                </p>
                                {restoreError && (
                                    <div
                                        className="rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger"
                                        role="alert"
                                        aria-live="assertive"
                                        aria-atomic="true"
                                    >
                                        {restoreError}
                                    </div>
                                )}
                                <div>
                                    <label
                                        htmlFor="restore-reason"
                                        className="block text-xs font-medium text-ink"
                                    >
                                        Restore reason (optional)
                                    </label>
                                    <textarea
                                        id="restore-reason"
                                        rows={2}
                                        maxLength={1000}
                                        className="focus-visible:border-border-focus mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                        value={restoreForm.data.reason}
                                        onChange={(e) =>
                                            restoreForm.setData(
                                                'reason',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Reason for restoring this dispatch..."
                                        aria-invalid={
                                            restoreErrors.reason
                                                ? 'true'
                                                : undefined
                                        }
                                        aria-describedby={
                                            restoreErrors.reason
                                                ? 'restore-reason-error'
                                                : undefined
                                        }
                                    />
                                    {restoreErrors.reason && (
                                        <p
                                            id="restore-reason-error"
                                            className="mt-1 text-xs text-danger"
                                            role="alert"
                                            aria-live="assertive"
                                            aria-atomic="true"
                                        >
                                            {restoreErrors.reason}
                                        </p>
                                    )}
                                </div>
                                <div className="flex gap-2">
                                    <Button
                                        type="submit"
                                        variant="primary"
                                        disabled={restoreForm.processing}
                                    >
                                        {restoreForm.processing
                                            ? 'Restoring…'
                                            : 'Confirm restore'}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="quiet"
                                        onClick={() =>
                                            dispatchAction({ type: 'CLOSE' })
                                        }
                                        disabled={restoreForm.processing}
                                    >
                                        Dismiss
                                    </Button>
                                </div>
                            </form>
                        ) : (
                            <div className="flex flex-wrap gap-2">
                                {canReopen && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        data-admin-action="reopen"
                                        onClick={() =>
                                            dispatchAction({
                                                type: 'OPEN',
                                                mode: 'reopen',
                                            })
                                        }
                                    >
                                        Reopen job as draft
                                    </Button>
                                )}
                                {canArchive && !archiveBlocked && (
                                    <Button
                                        type="button"
                                        variant="quiet"
                                        className="text-ink-soft hover:text-danger"
                                        data-admin-action="archive"
                                        onClick={() =>
                                            dispatchAction({
                                                type: 'OPEN',
                                                mode: 'archive',
                                            })
                                        }
                                    >
                                        Archive job
                                    </Button>
                                )}
                                {canRestore && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        data-admin-action="restore"
                                        onClick={() =>
                                            dispatchAction({
                                                type: 'OPEN',
                                                mode: 'restore',
                                            })
                                        }
                                    >
                                        Restore archived job
                                    </Button>
                                )}
                                {canArchive && archiveBlocked && (
                                    <p className="self-center text-xs text-ink-soft">
                                        Archive is unavailable while field work
                                        is active. Cancel or complete the
                                        dispatch first.
                                    </p>
                                )}
                            </div>
                        )}
                        {isInField && canEmergencyAbort && (
                            <div className="border-t border-line pt-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold text-danger">
                                            Break-glass
                                        </p>
                                        <p className="mt-0.5 text-xs text-ink-soft">
                                            Emergency admin override to stop a
                                            live dispatch and release all
                                            assigned crew and equipment.
                                        </p>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="dangerOutline"
                                        onClick={() => {
                                            setAbortError(null);
                                            setAbortDialogOpen(true);
                                        }}
                                    >
                                        Force-abort dispatch…
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>
                </details>
            )}
        </>
    );
}
