import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { DetailPanelHookState } from './use-detail-panel';

export function DetailPanelTitleRow({
    detail,
}: {
    detail: DetailPanelHookState;
}) {
    const {
        state,
        eyebrow,
        referenceId,
        status,
        flags,
        title,
        subtitle,
        closeLabel,
        onClose,
        headingRef,
        titleId,
        internalHeadingRef,
        handleAttemptClose,
    } = detail;

    return (
        <div className="flex items-start justify-between gap-2">
            {state !== 'empty' ? (
                <div className="min-w-0 flex-1">
                    {eyebrow && (
                        <p className="mb-[5px] text-xs leading-[15px] font-bold text-ink-soft">
                            {eyebrow}
                        </p>
                    )}
                    {(referenceId || status || flags || state === 'dirty') && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                            {referenceId && (
                                <span className="text-[13px] font-semibold text-ink-soft">
                                    {referenceId}
                                </span>
                            )}
                            {status}
                            {flags}
                            {state === 'dirty' && (
                                <span className="inline-flex min-h-5 items-center rounded-full bg-pill-neutral px-2 py-0.5 text-xs font-medium text-ink-soft">
                                    Unsaved changes
                                </span>
                            )}
                        </div>
                    )}

                    <h2
                        id={titleId}
                        ref={(node) => {
                            internalHeadingRef.current = node;
                            if (headingRef) {
                                headingRef.current = node;
                            }
                        }}
                        tabIndex={-1}
                        className="mt-2 text-xl leading-[25px] font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        {title}
                    </h2>

                    {subtitle && (
                        <div className="mt-1 text-[13px] leading-4 text-ink-soft">
                            {subtitle}
                        </div>
                    )}
                </div>
            ) : (
                <div className="flex-1" />
            )}

            {onClose && (
                <Button
                    variant="quiet"
                    size="iconSm"
                    aria-label={closeLabel}
                    onClick={handleAttemptClose}
                    className="-mt-2 -mr-2 shrink-0 text-ink-soft"
                >
                    <X className="h-4 w-4" aria-hidden="true" />
                </Button>
            )}
        </div>
    );
}
