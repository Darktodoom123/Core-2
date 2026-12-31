import { AlertTriangle, CircleAlert, CircleCheck, Info } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import React, { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import type { WorkspaceFlash } from '@/types/workspace';

const FLASH_ICONS: Record<WorkspaceFlash['tone'], LucideIcon> = {
    success: CircleCheck,
    info: Info,
    warning: AlertTriangle,
    error: CircleAlert,
};

export function DispatchAlertBanners({
    flash,
    conflictMessage,
}: {
    flash: WorkspaceFlash | null;
    conflictMessage: string | null;
}) {
    const FlashIcon = flash ? (FLASH_ICONS[flash.tone] ?? Info) : Info;
    const flashIsError = flash?.tone === 'error';
    const flashRef = useRef<HTMLDivElement>(null);

    // An action near the bottom keeps the page's scroll, so its result would
    // be said above the screen. Waits a frame for a closing dialog.
    useEffect(() => {
        if (flash?.tone !== 'success') {
            return;
        }

        const frame = window.requestAnimationFrame(() =>
            flashRef.current?.scrollIntoView?.({ block: 'nearest' }),
        );

        return () => window.cancelAnimationFrame(frame);
    }, [flash]);

    return (
        <>
            {flash && (
                <div
                    ref={flashRef}
                    className={cn(
                        'flex scroll-mt-[calc(var(--sos-strip-offset,var(--sos-strip-h,0px))+5rem)] items-start gap-3 rounded-lg border px-4 py-3 text-sm',
                        flash.tone === 'success' &&
                            'border-toast-success-border bg-toast-success-bg text-toast-success-fg',
                        flash.tone === 'warning' &&
                            'border-warning bg-warning-soft text-warning-strong',
                        flash.tone === 'error' &&
                            'border-danger bg-danger-soft text-danger',
                        flash.tone === 'info' &&
                            'border-info bg-info-soft text-info-strong',
                    )}
                    role={flashIsError ? 'alert' : 'status'}
                    aria-live={flashIsError ? 'assertive' : 'polite'}
                    aria-atomic="true"
                >
                    <FlashIcon
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                    />
                    {flash.message}
                </div>
            )}

            {conflictMessage && (
                <div
                    className="flex items-start gap-3 rounded-lg border border-danger bg-danger-soft px-4 py-3 text-sm text-danger"
                    role="alert"
                    aria-live="assertive"
                    aria-atomic="true"
                >
                    <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                    />
                    <div>
                        <p className="font-semibold">
                            Dispatch update needs review
                        </p>
                        <p className="mt-1">{conflictMessage}</p>
                        <p className="mt-1 text-xs">
                            The server rechecked the current schedule, resource
                            state, and safety. Review the recorded blockers
                            below before trying again.
                        </p>
                    </div>
                </div>
            )}
        </>
    );
}
