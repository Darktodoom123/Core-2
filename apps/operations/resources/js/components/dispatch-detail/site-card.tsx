import { MapPin } from 'lucide-react';
import { Button } from '@/components/ui';
import { WeatherSafetyTelemetry } from '@/components/weather/weather-safety-telemetry';

function isPinned(
    latitude: number | null | undefined,
    longitude: number | null | undefined,
): latitude is number {
    return latitude != null && longitude != null;
}

/** The one line shown instead of a map and weather while the site has no pin. */
export function SitePinMissing({ onSetPin }: { onSetPin?: () => void }) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2.5">
            <p className="flex min-w-0 items-center gap-2 text-sm text-ink-soft">
                <MapPin className="size-4 shrink-0" aria-hidden="true" />
                Site pin not set
            </p>
            {onSetPin && (
                <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={onSetPin}
                >
                    Set site pin
                </Button>
            )}
        </div>
    );
}

/** Site notes and, only for pinned coordinates, the weather there (FR-DSP-052). */
export function SiteCard({
    latitude,
    longitude,
    notes,
    onSetPin,
}: {
    latitude: number | null | undefined;
    longitude: number | null | undefined;
    notes?: string | null;
    onSetPin?: () => void;
}) {
    const trimmedNotes = notes?.trim();

    return (
        <section aria-label="Site" className="space-y-3">
            {trimmedNotes && (
                <div className="rounded-xl border border-line bg-surface px-4 py-3">
                    <h2 className="text-[15px] leading-[19px] font-bold text-ink">
                        Site instructions
                    </h2>
                    <p className="mt-1.5 text-sm leading-6 break-words whitespace-pre-line text-ink-soft">
                        {trimmedNotes}
                    </p>
                </div>
            )}
            {isPinned(latitude, longitude) ? (
                <WeatherSafetyTelemetry
                    variant="site"
                    latitude={latitude}
                    longitude={longitude}
                />
            ) : (
                <SitePinMissing onSetPin={onSetPin} />
            )}
        </section>
    );
}
