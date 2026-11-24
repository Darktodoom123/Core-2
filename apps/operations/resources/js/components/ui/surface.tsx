import {
    createContext,
    forwardRef,
    useContext,
    useEffect,
    useId,
    useState,
} from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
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
                'ui-filter-well flex min-h-row flex-wrap items-center gap-2 rounded-[10px] border-b border-border-raised/70 px-3 py-2 text-ink-soft [&_input]:border-border-control [&_input]:bg-surface [&_select]:border-border-control [&_select]:bg-surface',
                className,
            )}
            {...props}
        />
    ),
);
FilterBar.displayName = 'FilterBar';
