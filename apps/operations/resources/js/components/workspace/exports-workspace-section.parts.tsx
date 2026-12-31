import { Clock } from 'lucide-react';
import { useEffect, useState } from 'react';

export function ExpiryCountdown({
    expiresAt,
    isExpired,
}: {
    expiresAt: string | null;
    isExpired: boolean;
}) {
    const [remainingSec, setRemainingSec] = useState<number | null>(() => {
        if (!expiresAt) {
            return null;
        }

        const diff = Math.floor(
            (new Date(expiresAt).getTime() - Date.now()) / 1000,
        );

        return Math.max(0, diff);
    });

    useEffect(() => {
        if (remainingSec === null || remainingSec <= 0) {
            return;
        }

        const interval = window.setInterval(() => {
            setRemainingSec((prev) =>
                prev !== null ? Math.max(0, prev - 1) : null,
            );
        }, 1000);

        return () => window.clearInterval(interval);
    }, [remainingSec]);

    if (!expiresAt) {
        return <span className="text-ink-soft">24h upon completion</span>;
    }

    if (isExpired || (remainingSec !== null && remainingSec <= 0)) {
        return (
            <span className="inline-flex items-center gap-1 font-medium text-danger">
                <Clock className="h-3 w-3" />
                Expired
            </span>
        );
    }

    const remainingHours = Math.floor((remainingSec ?? 0) / 3600);
    const remainingMins = Math.floor(((remainingSec ?? 0) % 3600) / 60);

    return (
        <span
            className="inline-flex items-center gap-1 font-medium text-ink-soft"
            title={`Exact Expiry: ${new Date(expiresAt).toLocaleString()}`}
        >
            <Clock className="h-3 w-3 text-warning-strong" />
            {remainingHours > 0
                ? `${remainingHours}h ${remainingMins}m left`
                : `${remainingMins}m left`}
        </span>
    );
}
