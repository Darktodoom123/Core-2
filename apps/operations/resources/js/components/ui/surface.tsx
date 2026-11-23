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

export type SectionCardProps = HTMLAttributes<HTMLElement>;

export const SectionCard = forwardRef<HTMLElement, SectionCardProps>(
    ({ className, children, ...props }, ref) => {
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

        return (
            <SectionCardContext.Provider value>
                <SectionCardLabelContext.Provider
                    value={{ id: titleId, register: setHasTitle }}
                >
                    <section
                        ref={ref}
                        aria-labelledby={
                            props['aria-label'] === undefined && hasTitle
                                ? titleId
                                : undefined
                        }
                        className={cn(
                            'overflow-hidden rounded-xl border border-border-raised bg-surface text-ink elevation-1',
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

export interface SectionCardHeaderProps
    extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
    title: ReactNode;
    description?: ReactNode;
    actions?: ReactNode;
    headingLevel?: 2 | 3;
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
                className={cn(
                    'flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line px-4 py-3',
                    className,
                )}
                {...props}
            >
                <div className="min-w-0">
                    <Heading
                        id={id}
                        className="text-[0.9375rem] leading-tight font-semibold text-ink"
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
            className={cn(
                'flex min-h-row flex-wrap items-center gap-2 border-b border-border-raised bg-surface-subtle px-4 py-2 text-ink-soft',
                className,
            )}
            {...props}
        />
    ),
);
FilterBar.displayName = 'FilterBar';
