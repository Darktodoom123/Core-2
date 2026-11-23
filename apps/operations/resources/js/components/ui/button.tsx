import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef } from 'react';
import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg font-medium transition-[color,background-color,border-color,box-shadow,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:active:scale-100 select-none',
    {
        variants: {
            variant: {
                primary:
                    'border border-brand-edge bg-brand text-brand-contrast font-semibold hover:bg-brand-hover active:bg-brand-active shadow-xs',
                secondary:
                    'border border-line-strong bg-surface text-ink hover:bg-surface-subtle active:bg-surface-subtle shadow-2xs',
                quiet: 'text-ink-soft hover:bg-surface-subtle hover:text-ink active:bg-surface-subtle',
                danger: 'bg-danger text-danger-contrast hover:bg-danger-strong active:bg-danger-strong shadow-xs',
                accent: 'bg-accent text-white hover:bg-accent-strong active:bg-accent-strong shadow-xs',
                outline:
                    'border border-line bg-transparent text-ink hover:bg-surface-subtle active:bg-surface-subtle',
            },
            size: {
                sm: 'min-h-11 px-3 text-xs rounded-md lg:min-h-9',
                md: 'min-h-11 px-4 text-sm',
                lg: 'min-h-12 px-6 text-base rounded-xl',
                icon: 'h-11 w-11 min-h-11 min-w-11 p-0',
                iconSm: 'h-11 w-11 min-h-11 min-w-11 p-0 rounded-md lg:h-9 lg:w-9 lg:min-h-9 lg:min-w-9',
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
