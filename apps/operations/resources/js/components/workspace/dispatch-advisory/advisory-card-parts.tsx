import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

export function ExpiryCountdown({ expiresAtMs }: { expiresAtMs: number }) {
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        if (expiresAtMs <= Date.now()) {
            return;
        }

        const timer = window.setInterval(() => {
            const current = Date.now();
            setNow(current);

            if (current >= expiresAtMs) {
                window.clearInterval(timer);
            }
        }, 1000);

        return () => window.clearInterval(timer);
    }, [expiresAtMs]);

    const secondsLeft = Math.max(0, Math.ceil((expiresAtMs - now) / 1000));

    return (
        <>{` (${Math.floor(secondsLeft / 60)}m ${secondsLeft % 60}s left)`}</>
    );
}

export function ResourceGroup({
    label,
    icon,
    empty,
    children,
}: {
    label: string;
    icon: ReactNode;
    empty: string;
    children: ReactNode[];
}) {
    return (
        <div className="py-2 first:pt-0 last:pb-0">
            <div className="mb-2 flex items-center justify-between gap-2">
                <h5 className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
                    <span className="text-ink-soft">{icon}</span>
                    <span>{label}</span>
                </h5>
                <span className="inline-flex items-center rounded-full border border-line bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-ink-soft tabular-nums">
                    {children.length}
                </span>
            </div>
            {children.length ? (
                <ul className="space-y-2">{children}</ul>
            ) : (
                <p className="rounded-lg border border-line bg-surface-subtle/40 px-3 py-2 text-xs text-ink-soft">
                    {empty}
                </p>
            )}
        </div>
    );
}

export function Placeholder({
    label,
    icon,
    subtitle,
}: {
    label: string;
    icon: ReactNode;
    subtitle: string;
}) {
    return (
        <div className="flex items-center gap-3 py-3 text-ink-soft">
            {icon}
            <div className="min-w-0">
                <p className="text-xs font-medium text-ink">{label}</p>
                <p className="mt-0.5 text-[11px] text-ink-soft">{subtitle}</p>
            </div>
        </div>
    );
}
