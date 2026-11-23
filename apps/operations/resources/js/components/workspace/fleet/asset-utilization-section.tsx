import React, { useEffect, useState } from 'react';
import { Button, InlineNotice } from '@/components/ui';
import { UtilizationMeter } from '@/components/ui/utilization-meter';
import {
    assetUtilizationUrl,
    isAssetUtilization,
} from '@/components/workspace/fleet/asset-utilization';
import type { AssetUtilization } from '@/components/workspace/fleet/asset-utilization';
import { FleetSectionHeader } from '@/components/workspace/fleet/fleet-detail-primitives';
import type { AssetViewModel } from '@/types/workspace';

export interface AssetUtilizationSectionProps {
    asset: AssetViewModel;
}

/** null while the request is in flight. */
type UtilizationResult =
    { kind: 'ready'; utilization: AssetUtilization } | { kind: 'error' } | null;

/** Pure request: no state is touched here, so the caller decides what to show. */
async function fetchUtilization(
    assetId: number,
    signal: AbortSignal,
): Promise<UtilizationResult> {
    try {
        const response = await fetch(assetUtilizationUrl(assetId), {
            headers: { Accept: 'application/json' },
            credentials: 'same-origin',
            signal,
        });
        const body: unknown = await response.json().catch(() => null);

        if (!response.ok || !isAssetUtilization(body)) {
            return { kind: 'error' };
        }

        return { kind: 'ready', utilization: body.data };
    } catch {
        return { kind: 'error' };
    }
}

export function AssetUtilizationSection({
    asset,
}: AssetUtilizationSectionProps) {
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState<UtilizationResult>(null);
    const headingId = `asset-utilization-${asset.id}`;

    useEffect(() => {
        const controller = new AbortController();

        void fetchUtilization(asset.id, controller.signal).then((next) => {
            if (!controller.signal.aborted) {
                setResult(next);
            }
        });

        return () => controller.abort();
    }, [asset.id, attempt]);

    return (
        <section
            aria-labelledby={headingId}
            className="space-y-3 border-t border-line pt-6"
        >
            <FleetSectionHeader
                id={headingId}
                title="Utilization this week"
                description="Operating and driving time as a share of assigned time so far this week (Asia/Manila)."
            />
            <UtilizationBody
                result={result}
                onRetry={() => {
                    setResult(null);
                    setAttempt((count) => count + 1);
                }}
            />
        </section>
    );
}

function UtilizationBody({
    result,
    onRetry,
}: {
    result: UtilizationResult;
    onRetry: () => void;
}) {
    if (result === null) {
        return (
            <p
                role="status"
                aria-live="polite"
                className="text-sm text-ink-soft"
            >
                Loading utilization…
            </p>
        );
    }

    if (result.kind === 'error') {
        return (
            <InlineNotice
                tone="warning"
                title="Utilization could not be loaded."
                action={
                    <Button variant="secondary" size="sm" onClick={onRetry}>
                        Try again
                    </Button>
                }
            />
        );
    }

    return <UtilizationReady utilization={result.utilization} />;
}

function UtilizationReady({ utilization }: { utilization: AssetUtilization }) {
    return (
        <UtilizationMeter
            percent={utilization.utilization_percent}
            utilizedMinutes={utilization.utilized_minutes}
            scheduledMinutes={utilization.scheduled_minutes}
            capped={utilization.utilization_capped}
            periodLabel={`${utilization.week_start} to ${utilization.week_end}`}
            caption=""
            cappedExplanation="Recorded use is longer than assigned time, so it is shown as 100%."
            emptyExplanation="This asset has no assigned time in the week so far."
        />
    );
}
