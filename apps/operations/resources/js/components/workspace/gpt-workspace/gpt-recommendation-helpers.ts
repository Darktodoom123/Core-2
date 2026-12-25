import { humanize } from '@/lib/formatters';
import type { GptRecommendationViewModel } from '@/types/workspace';

export function sentenceCase(value: string): string {
    const text = humanize(value);

    return text.length > 0 ? text[0].toUpperCase() + text.slice(1) : text;
}

export function isRecommendationExpired(
    rec: GptRecommendationViewModel,
    now: number,
): boolean {
    if (rec.status === 'expired') {
        return true;
    }

    if (rec.status !== 'pending_review') {
        return false;
    }

    if (rec.is_expired) {
        return true;
    }

    if (!rec.expires_at) {
        return false;
    }

    const expiresAt = Date.parse(rec.expires_at);

    return Number.isFinite(expiresAt) && expiresAt <= now;
}

export function recommendationStatusLabel(
    rec: GptRecommendationViewModel,
    now: number,
): string {
    if (isRecommendationExpired(rec, now)) {
        return 'Expired';
    }

    const label = humanize(rec.status);

    return label.length > 0 ? label[0].toUpperCase() + label.slice(1) : label;
}

export function isProposalContentHidden(
    rec: GptRecommendationViewModel,
    now: number,
): boolean {
    return (
        rec.status === 'expired' ||
        rec.status === 'stale' ||
        rec.status === 'rejected' ||
        Boolean(rec.is_stale) ||
        isRecommendationExpired(rec, now)
    );
}

export interface GptGovernanceTelemetry {
    monthly_spend_usd: number;
    monthly_budget_ceiling_usd: number;
    total_tokens: number;
    avg_latency_ms: number;
    acceptance_rate: number | null;
    accepted_count: number;
    rejected_count: number;
    circuit_breaker_active: boolean;
    blocker_advice?: {
        generated: number;
        no_eligible_option: number;
        failed: number;
        stale: number;
        opened: number;
        adopted: number;
        edited: number;
        resolved: number;
        ready_after_save: number;
        average_seconds_to_resolution: number | null;
    };
}

export const GOVERNANCE_STATUS_ERROR =
    'Governance status could not be loaded. Retry before changing the AI circuit breaker.';

export async function readGptGovernanceTelemetry(): Promise<GptGovernanceTelemetry> {
    const response = await fetch('/operations/gpt-governance/telemetry');

    if (!response.ok) {
        throw new Error('Governance status request failed.');
    }

    return response.json();
}
