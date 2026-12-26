import { Link } from '@inertiajs/react';
import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/utils';

/**
 * v3 buttons (Penpot "v3 · All screens"): 8 px radius, 14/600 labels, 1 px borders.
 * Gold primary #FFBF00 with a #9A7200 edge; white secondary with a #7A8494 edge.
 * Heights: xs 28, sm 32, md 36, lg 40 (header and dialogs), xl 44 (hero). Coarse pointers keep 44 px.
 * Disabled is a flat grey control, not a faded one.
 */
export const buttonVariants = cva(
    'inline-flex items-center justify-center gap-2 rounded-lg border font-semibold whitespace-nowrap transition-[color,background-color,border-color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:border-disabled-border disabled:bg-disabled-bg disabled:text-disabled-fg disabled:shadow-none aria-disabled:cursor-not-allowed aria-disabled:border-disabled-border aria-disabled:bg-disabled-bg aria-disabled:text-disabled-fg aria-disabled:shadow-none select-none max-md:min-h-11 [@media(pointer:coarse)]:min-h-11',
    {
        variants: {
            variant: {
                primary:
                    'ui-btn-primary border-brand-edge bg-brand text-brand-contrast hover:bg-brand-hover active:bg-brand-active',
                secondary:
                    'ui-btn-secondary border-border-control bg-surface text-ink active:bg-surface-inset',
                quiet: 'border-transparent text-ink-soft hover:bg-surface-subtle hover:text-ink active:bg-surface-inset',
                danger: 'border-transparent bg-danger-solid text-danger-contrast hover:bg-sos-final active:bg-sos-final',
                dangerOutline:
                    'border-danger-edge bg-surface text-danger hover:bg-danger-row active:bg-danger-soft',
                accent: 'border-transparent bg-accent text-white hover:bg-accent-strong active:bg-accent-strong dark:text-brand-contrast',
                outline:
                    'border-border-control bg-transparent text-ink hover:bg-surface-subtle active:bg-surface-inset',
            },
            size: {
                xs: 'h-7 px-2.5 text-xs',
                sm: 'h-8 px-3 text-xs',
                md: 'h-9 px-4 text-sm',
                lg: 'h-10 px-4 text-sm',
                xl: 'h-11 px-4 text-sm',
                icon: 'h-10 w-10 p-0 max-md:min-w-11 [@media(pointer:coarse)]:min-w-11',
                iconSm: 'h-8 w-8 p-0 max-md:min-w-11 [@media(pointer:coarse)]:min-w-11',
            },
        },
        defaultVariants: {
            variant: 'secondary',
            size: 'md',
        },
    },
);

export const actionLinkClass =
    'inline-flex min-h-7 shrink-0 items-center gap-1 rounded-xs text-xs font-semibold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 max-md:min-w-11 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11';

export type ActionLinkProps =
    | ({
          href: string;
      } & Omit<ComponentPropsWithoutRef<typeof Link>, 'href'>)
    | ({
          href?: undefined;
      } & ButtonHTMLAttributes<HTMLButtonElement>);

/**
 * Calm Cobalt (`--color-brand-link`) inline text action link or button with
 * WCAG 2.2 AA touch/pointer sizing (28 px desktop, 44 px coarse/mobile).
 */
export function ActionLink(props: ActionLinkProps) {
    if (typeof props.href === 'string') {
        const { href, className, children, ...rest } = props;

        return (
            <Link href={href} className={cn(actionLinkClass, className)} {...rest}>
                {children}
            </Link>
        );
    }

    const { className, type = 'button', children, ...rest } = props;

    return (
        <button
            type={type}
            className={cn(actionLinkClass, className)}
            {...rest}
        >
            {children}
        </button>
    );
}

export interface ButtonProps
    extends ButtonHTMLAttributes<HTMLButtonElement>,
        VariantProps<typeof buttonVariants> {
    /** Keeps the button focusable with `aria-disabled="true"` so keyboard users can reach adjacent reasons. */
    locked?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
    (
        {
            className,
            variant,
            size,
            type = 'button',
            autoFocus,
            locked = false,
            onClick,
            'aria-disabled': ariaDisabledProp,
            ...props
        },
        ref,
    ) => {
        const isAriaDisabled =
            locked || ariaDisabledProp === true || ariaDisabledProp === 'true';

        return (
            <button
                ref={ref}
                type={type}
                autoFocus={autoFocus}
                data-autofocus={autoFocus ? '' : undefined}
                aria-disabled={isAriaDisabled ? 'true' : ariaDisabledProp}
                onClick={(event) => {
                    if (isAriaDisabled) {
                        event.preventDefault();

                        return;
                    }

                    onClick?.(event);
                }}
                className={cn(buttonVariants({ variant, size, className }))}
                {...props}
            />
        );
    },
);

Button.displayName = 'Button';
