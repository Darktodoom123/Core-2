import {
    createContext,
    forwardRef,
    isValidElement,
    useContext,
    useEffect,
    useId,
    useState,
} from 'react';
import type { ComponentType, HTMLAttributes, KeyboardEvent, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/*
 * Compact surfaces for the operations workspace (Docs/design/Design.md,
 * "Surface rules"). A page is a set of flat section cards on the canvas:
 * rows inside a card sit flat with dividers, and a card never holds another
 * card. The page subject sits in a full-width ContextBand, and the controls
 * that change a list sit in a FilterBar at the top of its card.
 */

const SectionCardContext = createContext(false);

interface SectionCardLabel {
    id: string | undefined;
    register: (present: boolean) => void;
}

const SectionCardLabelContext = createContext<SectionCardLabel>({
    id: undefined,
    register: () => undefined,
});

export type SectionCardElevation = 0 | 1 | 2 | 3;
export type SectionCardTone = 'default' | 'inset' | 'flat' | 'alert';
export type SectionCardAccent = 'none' | 'brand-top' | 'brand-left';

export interface SectionCardProps extends HTMLAttributes<HTMLElement> {
    elevation?: SectionCardElevation;
    tone?: SectionCardTone;
    accent?: SectionCardAccent;
}

const ELEVATION_CLASSES: Record<SectionCardElevation, string> = {
    0: '',
    1: 'elevation-1',
    2: 'elevation-2',
    3: 'elevation-3',
};

export const SectionCard = forwardRef<HTMLElement, SectionCardProps>(
    (
        {
            className,
            children,
            elevation = 1,
            tone = 'default',
            accent = 'none',
            ...props
        },
        ref,
    ) => {
        const nested = useContext(SectionCardContext);
        const titleId = useId();
        // Only point aria-labelledby at a title that has actually rendered.
        const [hasTitle, setHasTitle] = useState(false);

        useEffect(() => {
            if (nested && import.meta.env.DEV) {
                console.error(
                    'SectionCard cannot be nested. Put rows, dividers or a heading inside a card instead of another card.',
                );
            }
        }, [nested]);

        const resolvedElevation: SectionCardElevation =
            tone === 'inset' || tone === 'flat' ? 0 : elevation;

        return (
            <SectionCardContext.Provider value>
                <SectionCardLabelContext.Provider
                    value={{ id: titleId, register: setHasTitle }}
                >
                    <section
                        ref={ref}
                        data-surface-card=""
                        data-elevation={resolvedElevation}
                        data-tone={tone}
                        data-accent={accent}
                        aria-labelledby={
                            props['aria-label'] === undefined && hasTitle
                                ? titleId
                                : undefined
                        }
                        className={cn(
                            'overflow-clip rounded-xl border border-border-raised bg-surface text-ink',
                            ELEVATION_CLASSES[resolvedElevation],
                            className,
                        )}
                        {...props}
                    >
                        {children}
                    </section>
                </SectionCardLabelContext.Provider>
            </SectionCardContext.Provider>
        );
    },
);
SectionCard.displayName = 'SectionCard';

export type SectionCardHeaderVariant = 'plain' | 'band' | 'eyebrow';

export interface SectionCardHeaderProps
    extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
    title: ReactNode;
    description?: ReactNode;
    actions?: ReactNode;
    headingLevel?: 2 | 3;
    variant?: SectionCardHeaderVariant;
}

export const SectionCardHeader = forwardRef<
    HTMLElement,
    SectionCardHeaderProps
>(
    (
        {
            className,
            title,
            description,
            actions,
            headingLevel = 2,
            variant = 'plain',
            ...props
        },
        ref,
    ) => {
        const { id, register } = useContext(SectionCardLabelContext);
        const Heading = headingLevel === 2 ? 'h2' : 'h3';

        useEffect(() => {
            register(true);

            return () => register(false);
        }, [register]);

        return (
            <header
                ref={ref}
                data-variant={variant}
                className={cn(
                    'flex flex-wrap items-center justify-between gap-x-3 gap-y-2',
                    variant === 'plain' && 'border-b border-line px-4 py-3',
                    variant === 'band' &&
                        'border-b border-border-raised bg-surface-subtle px-4 py-2.5',
                    variant === 'eyebrow' && 'px-4 pt-3 pb-1',
                    className,
                )}
                {...props}
            >
                <div className="min-w-0">
                    <Heading
                        id={id}
                        className={cn(
                            variant === 'plain'
                                ? 'text-[0.9375rem] leading-tight font-semibold text-ink'
                                : 'text-xs leading-tight font-semibold text-ink-soft',
                        )}
                    >
                        {title}
                    </Heading>
                    {description !== undefined && (
                        <p className="mt-0.5 text-xs text-ink-soft">
                            {description}
                        </p>
                    )}
                </div>
                {actions !== undefined && (
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {actions}
                    </div>
                )}
            </header>
        );
    },
);
SectionCardHeader.displayName = 'SectionCardHeader';

export interface SectionCardBodyProps extends HTMLAttributes<HTMLDivElement> {
    /** Rows fill the card edge to edge, separated by dividers. */
    flush?: boolean;
}

export const SectionCardBody = forwardRef<HTMLDivElement, SectionCardBodyProps>(
    ({ className, flush = false, ...props }, ref) => (
        <div
            ref={ref}
            className={cn(
                flush ? 'divide-y divide-line' : 'px-4 py-3',
                className,
            )}
            {...props}
        />
    ),
);
SectionCardBody.displayName = 'SectionCardBody';

export interface SectionCardFooterProps extends HTMLAttributes<HTMLElement> {
    sticky?: boolean;
}

export const SectionCardFooter = forwardRef<
    HTMLElement,
    SectionCardFooterProps
>(({ className, sticky = false, ...props }, ref) => (
    <footer
        ref={ref}
        data-sticky={sticky ? 'true' : undefined}
        className={cn(
            'flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-4 py-3 text-xs text-ink-soft',
            sticky && 'sticky bottom-0 z-10 shadow-[var(--shadow-up-2)]',
            className,
        )}
        {...props}
    />
));
SectionCardFooter.displayName = 'SectionCardFooter';

export interface ContextBandProps extends HTMLAttributes<HTMLElement> {
    /** Names the region for assistive technology, for example "Job context". */
    label: string;
}

export const ContextBand = forwardRef<HTMLElement, ContextBandProps>(
    ({ className, label, ...props }, ref) => (
        <section
            ref={ref}
            aria-label={label}
            className={cn(
                'w-full border-b border-line bg-surface px-4 py-3 text-ink sm:px-6',
                className,
            )}
            {...props}
        />
    ),
);
ContextBand.displayName = 'ContextBand';

export interface FilterBarProps extends HTMLAttributes<HTMLDivElement> {
    /** Names the group of controls, for example "Filter candidates". */
    label: string;
}

export const FilterBar = forwardRef<HTMLDivElement, FilterBarProps>(
    ({ className, label, ...props }, ref) => (
        <div
            ref={ref}
            role="group"
            aria-label={label}
            data-surface-well="true"
            className={cn(
                'ui-filter-well flex min-h-row flex-wrap items-center gap-2 border-b border-line px-3.5 py-2.5 text-ink-soft [&_input]:border-border-control [&_input]:bg-surface [&_select]:border-border-control [&_select]:bg-surface',
                className,
            )}
            {...props}
        />
    ),
);
FilterBar.displayName = 'FilterBar';

export type SegmentedTabIcon =
    | ReactNode
    | ComponentType<{
          className?: string;
          'aria-hidden'?: boolean | 'true' | 'false';
      }>;

export interface SegmentedTabItem<T extends string = string> {
    id?: T;
    value?: T;
    label: string;
    count?: number | string;
    icon?: SegmentedTabIcon;
    disabled?: boolean;
}

export interface SegmentedTabsProps<T extends string = string> {
    items?: SegmentedTabItem<T>[];
    options?: SegmentedTabItem<T>[];
    value: T;
    onChange: (value: T) => void;
    label: string;
    role?: 'tablist' | 'group';
    mode?: 'tablist' | 'group';
    idPrefix?: string;
    size?: 'sm' | 'md';
    className?: string;
}

function renderSegmentedIcon(icon: SegmentedTabIcon | undefined): ReactNode {
    if (!icon) {
        return null;
    }

    if (
        isValidElement(icon) ||
        typeof icon === 'string' ||
        typeof icon === 'number'
    ) {
        return icon;
    }

    const IconComponent = icon as ComponentType<{
        className?: string;
        'aria-hidden'?: boolean | 'true' | 'false';
    }>;

    return <IconComponent className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
}

/**
 * Penpot Pages 2–4 `#EAEFF5` segmented control with white elevated active pill
 * and inline count chip. Supports both `tablist` (roving arrow keys) and `group` (filter pills).
 */
export function SegmentedTabs<T extends string = string>({
    items,
    options,
    value,
    onChange,
    label,
    role,
    mode,
    idPrefix,
    size = 'md',
    className,
}: SegmentedTabsProps<T>) {
    const resolvedRole = role ?? mode ?? 'tablist';
    const isTablist = resolvedRole === 'tablist';
    const resolvedItems = (items ?? options ?? []).map((item) => ({
        ...item,
        key: (item.id ?? item.value) as T,
    }));

    const handleKeyDown = (
        event: KeyboardEvent<HTMLElement>,
        fallbackIndex?: number,
    ) => {
        if (!isTablist || resolvedItems.length < 2) {
            return;
        }

        const enabledIndices = resolvedItems
            .map((item, idx) => (item.disabled ? -1 : idx))
            .filter((idx) => idx >= 0);

        if (enabledIndices.length < 2) {
            return;
        }

        const activeIndex =
            fallbackIndex ??
            Math.max(
                0,
                resolvedItems.findIndex((item) => item.key === value),
            );
        const currentPos = Math.max(0, enabledIndices.indexOf(activeIndex));
        let targetIndex: number | undefined;

        if (event.key === 'ArrowRight') {
            targetIndex =
                enabledIndices[(currentPos + 1) % enabledIndices.length];
        } else if (event.key === 'ArrowLeft') {
            targetIndex =
                enabledIndices[
                    (currentPos - 1 + enabledIndices.length) %
                        enabledIndices.length
                ];
        } else if (event.key === 'Home') {
            targetIndex = enabledIndices[0];
        } else if (event.key === 'End') {
            targetIndex = enabledIndices[enabledIndices.length - 1];
        }

        if (targetIndex !== undefined) {
            event.preventDefault();
            event.stopPropagation();
            const targetItem = resolvedItems[targetIndex];
            if (targetItem) {
                onChange(targetItem.key);
                const container =
                    event.currentTarget.getAttribute('role') === 'tablist'
                        ? event.currentTarget
                        : event.currentTarget.parentElement;
                const buttons =
                    container?.querySelectorAll<HTMLButtonElement>('button');
                buttons?.[targetIndex]?.focus({ preventScroll: true });
            }
        }
    };

    return (
        <div
            role={resolvedRole}
            aria-label={label}
            onKeyDown={
                isTablist ? (event) => handleKeyDown(event) : undefined
            }
            className={cn(
                'inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-[10px] bg-surface-inset p-1 scrollbar-none',
                className,
            )}
        >
            {resolvedItems.map((item, index) => {
                const active = item.key === value;

                return (
                    <button
                        key={item.key}
                        id={idPrefix ? `${idPrefix}-tab-${item.key}` : undefined}
                        type="button"
                        role={isTablist ? 'tab' : undefined}
                        aria-selected={isTablist ? active : undefined}
                        aria-controls={
                            isTablist && idPrefix
                                ? `${idPrefix}-panel-${item.key}`
                                : undefined
                        }
                        aria-pressed={!isTablist ? active : undefined}
                        tabIndex={isTablist ? (active ? 0 : -1) : 0}
                        disabled={item.disabled}
                        onClick={() => onChange(item.key)}
                        onKeyDown={(event) => handleKeyDown(event, index)}
                        className={cn(
                            'inline-flex shrink-0 items-center gap-1.5 rounded-[7px] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-50',
                            size === 'sm'
                                ? 'min-h-8 px-2.5 text-xs [@media(pointer:coarse)]:min-h-10'
                                : 'min-h-8 px-3 text-[13px] [@media(pointer:coarse)]:min-h-10',
                            active
                                ? 'border border-line bg-surface font-semibold text-ink shadow-(--shadow-seg-active)'
                                : 'border border-transparent font-medium text-ink-soft hover:text-ink',
                        )}
                    >
                        {renderSegmentedIcon(item.icon)}
                        <span>{item.label}</span>
                        {item.count !== undefined && (
                            <span
                                aria-hidden="true"
                                className={cn(
                                    'inline-flex min-h-4 min-w-4 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums',
                                    active
                                        ? 'bg-surface-inset text-ink-soft'
                                        : 'bg-surface/75 text-muted',
                                )}
                            >
                                {item.count}
                            </span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}
