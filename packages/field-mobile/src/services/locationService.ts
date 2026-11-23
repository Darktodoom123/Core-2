import type { DispatchJob, LocationSharePayload, User } from '../types/index';
import type { CommandOutboxManager } from './commandOutbox';

export interface LocationCoordinates {
    latitude: number;
    longitude: number;
    accuracyMetres?: number | null;
    observedAt?: string | null;
    source?: 'gps' | 'last_known' | 'browser_gps' | string | null;
}

export interface DutyLocationSnapshot {
    latitude: number | null;
    longitude: number | null;
    accuracyMetres: number | null;
    observedAt: string | null;
    source:
        | 'gps'
        | 'last_known'
        | 'browser_gps'
        | 'permission_denied'
        | 'unavailable';
}

/**
 * When the position was measured, not when it was queued, so the map ages a
 * cached fix correctly. A missing or future time falls back to now.
 */
export function fixTime(observedAt?: string | null, now = Date.now()): string {
    const measured = observedAt ? Date.parse(observedAt) : Number.NaN;

    return new Date(
        Number.isFinite(measured) && measured <= now ? measured : now,
    ).toISOString();
}

export class LocationSharingService {
    private trackingTimer: ReturnType<typeof setInterval> | null = null;
    private isAutoTracking = false;

    constructor(private outbox: CommandOutboxManager) {}

    public canShareLocation(
        user?: User | null,
        job?: DispatchJob | null,
    ): boolean {
        if (!user || !user.is_active) {
            return false;
        }

        if (job) {
            return Boolean(job.capabilities?.can_share_location);
        }

        return true;
    }

    public async shareLocation(
        user: User,
        job: DispatchJob | null,
        assetId: number | null,
        coords: LocationCoordinates,
        remarks?: string,
    ): Promise<{ success: boolean; commandId?: string; reason?: string }> {
        if (!this.canShareLocation(user, job)) {
            return {
                success: false,
                reason: 'Location sharing is not authorized for this user or job contract.',
            };
        }

        const payload: LocationSharePayload = {
            dispatch_job_id: job?.id ?? null,
            operational_asset_id: assetId ?? null,
            latitude: coords.latitude,
            longitude: coords.longitude,
            accuracy_metres: coords.accuracyMetres ?? null,
            sharing_enabled: true,
            captured_at: fixTime(coords.observedAt),
            remarks: remarks ?? null,
        };

        const command = await this.outbox.enqueueShareLocation(payload);

        return {
            success: true,
            commandId: command.id,
        };
    }

    public async pauseSharing(
        user: User,
        job?: DispatchJob | null,
    ): Promise<{ success: boolean; commandId?: string; reason?: string }> {
        this.stopAutoTracking();

        if (!user || !user.is_active) {
            return {
                success: false,
                reason: 'Location sharing pause is not permitted for inactive user.',
            };
        }

        const payload: LocationSharePayload = {
            dispatch_job_id: job?.id ?? null,
            latitude: 0,
            longitude: 0,
            sharing_enabled: false,
            captured_at: new Date().toISOString(),
            remarks: 'Sharing paused by user',
        };

        const command = await this.outbox.enqueueShareLocation(payload);

        return {
            success: true,
            commandId: command.id,
        };
    }

    public startAutoTracking(
        user: User,
        job: DispatchJob | null,
        getLocationCoords: () => Promise<LocationCoordinates>,
        assetId: number | null = null,
        intervalMs: number = 15_000, // Target 15s cadence for active work
        onCaptureIssue?: (error: unknown | null) => void,
    ): void {
        this.stopAutoTracking();

        if (!this.canShareLocation(user, job)) {
            return;
        }

        this.isAutoTracking = true;
        let lastSentFix: string | null = null;
        let inFlight = false;

        const captureAndQueue = async () => {
            if (inFlight) {
                return;
            }

            if (!this.isAutoTracking || !this.canShareLocation(user, job)) {
                this.stopAutoTracking();

                return;
            }

            inFlight = true;

            try {
                const coords = await getLocationCoords();

                // The same fix again (no newer one yet) adds nothing.
                if (coords.observedAt && coords.observedAt === lastSentFix) {
                    onCaptureIssue?.(null);

                    return;
                }

                lastSentFix = coords.observedAt ?? null;
                await this.shareLocation(
                    user,
                    job,
                    assetId,
                    coords,
                    'Periodic field telemetry',
                );
                onCaptureIssue?.(null);
            } catch (error: unknown) {
                // If location permissions were revoked mid-shift, halt auto-tracking immediately
                if (
                    error instanceof Error &&
                    error.message.includes('revoked')
                ) {
                    this.stopAutoTracking();
                }

                onCaptureIssue?.(error);
            } finally {
                inFlight = false;
            }
        };

        void captureAndQueue();
        this.trackingTimer = setInterval(() => {
            void captureAndQueue();
        }, intervalMs);
    }

    public stopAutoTracking(): void {
        this.isAutoTracking = false;

        if (this.trackingTimer) {
            clearInterval(this.trackingTimer);
            this.trackingTimer = null;
        }
    }

    public isTracking(): boolean {
        return this.isAutoTracking;
    }
}
