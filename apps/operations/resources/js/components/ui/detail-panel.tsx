import type { PropsWithChildren } from 'react';
import { Drawer } from '@/components/ui/drawer';
import { cn } from '@/lib/utils';
import type { DetailPanelProps } from './detail-panel/detail-panel-types';
import { useDetailPanel } from './detail-panel/use-detail-panel';
import { DetailPanelTitleRow } from './detail-panel/detail-panel-title-row';
import { DetailPanelActions } from './detail-panel/detail-panel-actions';
import { DetailPanelBody } from './detail-panel/detail-panel-body';

export type {
    DetailPanelMode,
    ResolvedDetailPanelMode,
    DetailPanelState,
    DetailPanelPrimaryAction,
    DetailPanelSecondaryAction,
    DetailPanelMoreAction,
    DetailPanelTab,
    DetailPanelProps,
} from './detail-panel/detail-panel-types';

export function DetailLayoutContainer({
    children,
    className,
    hasDetail,
}: PropsWithChildren<{ className?: string; hasDetail?: boolean }>) {
    return (
        <div
            className={cn(
                '@container grid items-start gap-4',
                hasDetail === true
                    ? '@[64rem]:grid-cols-[minmax(0,1fr)_25rem]'
                    : hasDetail === false
                      ? undefined
                      : "has-[>[data-detail-mode='docked']]:@[64rem]:grid-cols-[minmax(0,1fr)_25rem]",
                className,
            )}
        >
            {children}
        </div>
    );
}

/**
 * Shared DS4 / X2 DetailPanel: fixed header, action bar directly under the title
 * (primary gold / locked reason, secondary actions, More ⋯ menu with Break-glass group),
 * readiness block, non-wrapping horizontal tabs, all 5 states, and read-only audit footer.
 */
export function DetailPanel(props: DetailPanelProps) {
    const detail = useDetailPanel(props);
    const {
        open,
        state,
        ariaLabel,
        returnFocusTo,
        dirtyBanner,
        auditFooter,
        className,
        resolvedMode,
        titleId,
        internalHeadingRef,
        handleAttemptClose,
        isDocked,
        showActionBar,
    } = detail;

    if (!open) {
        return null;
    }

    // Docked: a non-modal region beside the list. Overlay and sheet: a modal
    // drawer (the Drawer supplies role="dialog" and the accessible name).
    const panel = (
        <section
            role={isDocked ? 'region' : undefined}
            aria-label={isDocked ? ariaLabel : undefined}
            aria-labelledby={
                isDocked && !ariaLabel && state !== 'empty'
                    ? titleId
                    : undefined
            }
            data-detail-mode={resolvedMode}
            data-detail-state={state}
            className={cn(
                'flex flex-col',
                isDocked
                    ? 'detail-panel-docked w-full shrink-0 rounded-xl border border-line bg-surface text-ink lg:w-[25rem]'
                    : 'h-full min-h-0 overflow-hidden',
                isDocked && className,
            )}
        >
            {dirtyBanner && (
                <div
                    className={cn(
                        'border-b border-warning/30 bg-warning-soft px-4 py-2 text-xs font-medium text-warning-strong',
                        isDocked && 'rounded-t-xl',
                    )}
                >
                    {dirtyBanner}
                </div>
            )}

            {/* Header */}
            {/* v3 header (M02): ref · status · flags, 20/700 title, 13 px subtitle; the action bar sits under it. */}
            <header
                className={cn(
                    'bg-surface px-5 pt-5',
                    isDocked && !dirtyBanner && 'rounded-t-xl',
                    showActionBar ? 'pb-0' : 'border-b border-divider pb-4',
                )}
            >
                <DetailPanelTitleRow detail={detail} />

                <DetailPanelActions detail={detail} />
            </header>

            <DetailPanelBody detail={detail} />

            {/* Read-only audit footer */}
            {auditFooter && (
                <footer
                    className={cn(
                        'border-t border-line bg-surface-subtle/70 px-4 py-2.5 text-xs leading-5 text-ink-soft',
                        isDocked && 'rounded-b-xl',
                    )}
                >
                    {auditFooter}
                </footer>
            )}
        </section>
    );

    if (isDocked) {
        return panel;
    }

    return (
        <Drawer
            open
            onClose={handleAttemptClose}
            aria-labelledby={titleId}
            width={resolvedMode === 'sheet' ? 'full' : 'default'}
            returnFocusTo={returnFocusTo}
            initialFocusRef={internalHeadingRef}
            className={className}
        >
            {panel}
        </Drawer>
    );
}
