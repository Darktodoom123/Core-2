import { cn } from '@/lib/utils';
import { statusFor } from './account-helpers';
import type { AccountUser } from './account-types';

export function AccountStatus({ account }: { account: AccountUser }) {
    const status = statusFor(account);

    return (
        <span
            className={cn(
                'inline-flex min-h-7 items-center gap-1.5 rounded-full border border-line bg-surface-subtle px-2.5 text-xs font-semibold',
                status === 'Active' ? 'text-success-strong' : 'text-ink-soft',
            )}
        >
            <span
                className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    status === 'Active' ? 'bg-success' : 'bg-muted',
                )}
                aria-hidden="true"
            />
            {status}
        </span>
    );
}
