import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef } from 'react';
import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-[9px] font-semibold transition-[color,background-color,border-color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 select-none',
    {
        variants: {
            variant: {
                primary:
                    'ui-btn-primary border border-transparent bg-brand text-brand-contrast hover:bg-brand-hover active:bg-brand-active',
                secondary:
                    'ui-btn-secondary border border-border-control bg-surface text-ink hover:bg-canvas active:bg-surface-inset',
                quiet: 'font-medium text-ink-soft hover:bg-surface-inset/70 hover:text-ink active:bg-surface-inset',
                danger: 'border border-transparent bg-danger-solid text-danger-contrast shadow-(--shadow-control) hover:bg-sos-final active:bg-sos-final',
                dangerOutline:
                    'border border-danger bg-surface text-danger hover:bg-danger-soft/60 active:bg-danger-soft',
                accent: 'border border-transparent bg-accent text-white shadow-(--shadow-control) hover:bg-accent-strong active:bg-accent-strong',
                outline:
                    'border border-border-control bg-transparent text-ink hover:bg-canvas active:bg-surface-inset',
            },
            size: {
                sm: 'min-h-11 px-3 text-xs rounded-lg lg:min-h-8 [@media(pointer:coarse)]:min-h-11',
                md: 'min-h-11 px-3.5 text-[13px] lg:min-h-9 [@media(pointer:coarse)]:min-h-11',
                lg: 'min-h-12 px-5 text-sm rounded-[10px]',
                icon: 'h-11 w-11 min-h-11 min-w-11 p-0 lg:h-9 lg:w-9 lg:min-h-9 lg:min-w-9 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11',
                iconSm: 'h-11 w-11 min-h-11 min-w-11 p-0 rounded-lg lg:h-8 lg:w-8 lg:min-h-8 lg:min-w-8 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11',
            },
        },
        defaultVariants: {
            variant: 'secondary',
            size: 'md',
        },
    },
);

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
