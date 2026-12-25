import { AlertTriangle, Check, Info, X } from 'lucide-react';
import type { ReactNode } from 'react';
import {
    SuccessToast,
    successToastKey,
} from '@/components/workspace/success-toast';
import { cn } from '@/lib/utils';
import type { WorkspaceFlash, WorkspaceSection } from '@/types/workspace';

export function WorkspaceSectionLoading({
    section,
}: {
    section: WorkspaceSection;
}) {
    return (
        <section
            className="space-y-4 p-4 md:p-6"
            aria-busy="true"
            aria-live="polite"
            aria-label={`${section} section loading`}
        >
            <div className="h-8 w-56 animate-pulse rounded-lg bg-surface-subtle" />
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {[1, 2, 3].map((item) => (
                    <div
                        key={item}
                        className="h-32 animate-pulse rounded-xl border border-line bg-surface"
                    />
                ))}
            </div>
            <p className="sr-only">Loading {section} data.</p>
        </section>
    );
}

export function FlashNotice({ flash }: { flash: WorkspaceFlash }) {
    if (flash.tone === 'success') {
        return <SuccessToast key={successToastKey(flash)} flash={flash} />;
    }

    return <StateNotice tone={flash.tone} message={flash.message} />;
}

export function StateNotice({
    tone,
    message,
    onDismiss,
    action,
}: {
    tone: WorkspaceFlash['tone'];
    message: string;
    onDismiss?: () => void;
    action?: ReactNode;
}) {
    const Icon =
        tone === 'success'
            ? Check
            : tone === 'warning'
              ? AlertTriangle
              : tone === 'error'
                ? X
                : Info;

    return (
        <div
            className={cn(
                'flex items-start gap-3 rounded-lg px-3 py-2.5 text-sm',
                tone === 'success' && 'bg-success-soft text-success-strong',
                tone === 'warning' && 'bg-warning-soft text-warning-strong',
                tone === 'error' && 'bg-danger-soft text-danger',
                tone === 'info' && 'bg-info-soft text-info-strong',
            )}
            role={tone === 'error' ? 'alert' : 'status'}
        >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="min-w-0 flex-1 leading-5">{message}</p>
            {action}
            {onDismiss && (
                <button
                    type="button"
                    onClick={onDismiss}
                    className="-m-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
                    aria-label="Dismiss message"
                >
                    <X className="h-4 w-4" aria-hidden="true" />
                </button>
            )}
        </div>
    );
}
