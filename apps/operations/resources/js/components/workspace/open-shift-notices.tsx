import { Link, usePage } from '@inertiajs/react';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui';
import { useKeptDraft } from '@/hooks/use-kept-draft';
import type { OpenShiftNotice, WorkspaceFlash } from '@/types/workspace-shell';

/** Flashes already taken in: a partial reload hands the same one back. */
const seen = new WeakSet<OpenShiftNotice[]>();

/**
 * A replaced person whose shift is still running (decision D6). It stays until
 * dismissed, in the page flow, so it covers neither the SOS strip nor work.
 */
export function OpenShiftNotices() {
    const incoming = (usePage().props as { flash?: WorkspaceFlash }).flash
        ?.open_shifts;
    const [notices, setNotices] = useKeptDraft<OpenShiftNotice[]>(
        'open-shifts',
        [],
    );
    const list = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!incoming?.length || seen.has(incoming)) {
            return;
        }

        seen.add(incoming);
        setNotices([
            ...notices.filter(
                (old) => !incoming.some((next) => next.user_id === old.user_id),
            ),
            ...incoming,
        ]);
        requestAnimationFrame(() =>
            list.current?.scrollIntoView?.({ block: 'nearest' }),
        );
        // Only a new flash is taken in; the kept list is read as it stands.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [incoming]);

    return (
        // Mounted while empty, so what arrives is announced.
        <div
            ref={list}
            aria-live="polite"
            className="scroll-mt-[calc(var(--sos-strip-offset,var(--sos-strip-h,0px))+5rem)]"
        >
            {notices.map((notice) => (
                <div
                    key={notice.user_id}
                    className="mx-3 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-warning/40 bg-warning-soft py-1 pr-1 pl-3 text-sm text-warning-strong min-[840px]:mr-6 min-[840px]:ml-8"
                >
                    <p className="min-w-0 flex-1 basis-60 py-1">
                        {notice.name}&apos;s shift is still open. They end it in
                        the app
                        {notice.can_close && ', or you can close it in Hours'}.
                    </p>
                    {notice.hours_url && (
                        <Link
                            href={notice.hours_url}
                            className="inline-flex min-h-11 items-center px-2 font-semibold underline underline-offset-2"
                        >
                            Open Hours
                        </Link>
                    )}
                    <Button
                        type="button"
                        variant="quiet"
                        className="min-h-11 min-w-11"
                        aria-label={`Dismiss the open shift notice for ${notice.name}`}
                        onClick={() =>
                            setNotices(
                                notices.filter(
                                    (old) => old.user_id !== notice.user_id,
                                ),
                            )
                        }
                    >
                        <X aria-hidden="true" className="size-4" />
                    </Button>
                </div>
            ))}
        </div>
    );
}
