import type { Page } from '@inertiajs/core';
import { router } from '@inertiajs/react';
import { CalendarDays, ChevronDown, ChevronUp, MapPin } from 'lucide-react';
import React, { useState } from 'react';
import { LocationLabel } from '@/components/location/location-label';
import { SiteLocationPicker } from '@/components/maplibre/site-location-picker';
import { Button, DataPair, Modal, Panel } from '@/components/ui';
import { WeatherSafetyTelemetry } from '@/components/weather/weather-safety-telemetry';
import { formatDateTime, humanize } from '@/lib/formatters';
import type { DispatchDetailPageProps } from '@/types/workspace';

export function DispatchContext({
    job,
    pinOpen,
    onPinOpenChange,
    modalOnly = false,
}: {
    job: DispatchDetailPageProps['job'];
    /** Controls the F19 site-pin modal from outside (v3 M14 action bar). */
    pinOpen?: boolean;
    onPinOpenChange?: (open: boolean) => void;
    /** Render only the site-pin modal; the page shows the facts itself. */
    modalOnly?: boolean;
}) {
    const [localPickerOpen, setLocalPickerOpen] = useState<boolean>(false);
    const isPickerOpen = pinOpen ?? localPickerOpen;
    const setIsPickerOpen = (value: boolean | ((open: boolean) => boolean)) => {
        const next = typeof value === 'function' ? value(isPickerOpen) : value;
        (onPinOpenChange ?? setLocalPickerOpen)(next);
    };
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [currentLat, setCurrentLat] = useState<number | null | undefined>(
        job.site_latitude,
    );
    const [currentLon, setCurrentLon] = useState<number | null | undefined>(
        job.site_longitude,
    );

    // The version these pins were loaded from: a newer one arriving while the
    // picker is open must not let this save overwrite somebody else's pins.
    const [pinVersion, setPinVersion] = useState(job.version);
    const [pinsAreStale, setPinsAreStale] = useState(false);
    const [pinLoad, setPinLoad] = useState(0);

    if (!isPickerOpen && !pinsAreStale && pinVersion !== job.version) {
        setPinVersion(job.version);
    }

    const pinSaved = (page: Page) => {
        setPinVersion(
            (page.props as Partial<DispatchDetailPageProps>).job?.version ??
                pinVersion,
        );
    };
    const pinRefused = (response: { status: number }) => {
        if (response.status !== 409) {
            return;
        }

        setPinsAreStale(true);

        return false;
    };
    const loadLatestPins = () =>
        router.reload({
            only: ['job', 'activation', 'capabilities'],
            onSuccess: (page) => {
                const latest = (page.props as Partial<DispatchDetailPageProps>)
                    .job;

                if (!latest) {
                    return;
                }

                setPinVersion(latest.version);
                setCurrentLat(latest.site_latitude);
                setCurrentLon(latest.site_longitude);
                setPinsAreStale(false);
                setPinLoad((load) => load + 1);
            },
        });

    const isPinned =
        currentLat !== null &&
        currentLat !== undefined &&
        currentLon !== null &&
        currentLon !== undefined;

    const handleSaveCoordinates = (coords: {
        latitude: number;
        longitude: number;
    }) => {
        setIsSaving(true);
        router.patch(
            `/operations/dispatch-jobs/${job.id}/site-coordinates`,
            {
                site_latitude: coords.latitude,
                site_longitude: coords.longitude,
                version: pinVersion,
            },
            {
                preserveScroll: true,
                onSuccess: (page) => {
                    pinSaved(page);
                    setCurrentLat(coords.latitude);
                    setCurrentLon(coords.longitude);
                },
                onHttpException: pinRefused,
                onFinish: () => setIsSaving(false),
            },
        );
    };

    const handleSaveCraneCoordinates = (
        assignmentId: number,
        coords: {
            latitude: number;
            longitude: number;
            jibRadiusMeters?: number;
        },
    ) => {
        setIsSaving(true);
        router.patch(
            `/operations/dispatch-jobs/${job.id}/assets/${assignmentId}/site-coordinates`,
            {
                site_latitude: coords.latitude,
                site_longitude: coords.longitude,
                version: pinVersion,
            },
            {
                preserveScroll: true,
                onSuccess: (page) => {
                    pinSaved(page);
                },
                onHttpException: pinRefused,
                onFinish: () => setIsSaving(false),
            },
        );
    };

    const handleSavePlannedSlots = (
        slots: Array<{
            slot_key: string;
            name: string;
            required_type?: string | null;
            jib_radius_meters: number;
            site_latitude?: number | null;
            site_longitude?: number | null;
        }>,
    ) => {
        setIsSaving(true);
        router.patch(
            `/operations/dispatch-jobs/${job.id}/crane-slots`,
            {
                planned_crane_slots: slots,
                version: pinVersion,
            },
            {
                preserveScroll: true,
                onSuccess: (page) => {
                    pinSaved(page);
                    const firstWithCoords = slots.find(
                        (s) => s.site_latitude && s.site_longitude,
                    );

                    if (firstWithCoords) {
                        setCurrentLat(firstWithCoords.site_latitude);
                        setCurrentLon(firstWithCoords.site_longitude);
                    }
                },
                onHttpException: pinRefused,
                onFinish: () => setIsSaving(false),
            },
        );
    };

    const pinModal = (
        <>
            {/* F19 · Set site pin modal */}
            <Modal
                open={isPickerOpen}
                onClose={() => setIsPickerOpen(false)}
                title="Set site pin"
                description={`${job.reference} · Enables scheduled-window weather and site map preview.`}
                icon={<MapPin className="h-4 w-4" aria-hidden="true" />}
                iconTone="info"
                size="lg"
                contentClassName="p-4 sm:p-5"
                footer={
                    <div className="flex w-full flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-xs leading-5 text-ink-soft">
                            Operators use it for the Directions button. Core 2
                            does not plan routes.
                        </p>
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setIsPickerOpen(false)}
                        >
                            Close
                        </Button>
                    </div>
                }
            >
                {pinsAreStale && (
                    <div
                        role="alert"
                        className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border border-danger/40 bg-danger-soft px-3 py-2 text-sm text-danger-strong"
                    >
                        <p className="min-w-0 flex-1 basis-48 font-medium">
                            Not saved: someone else changed this dispatch. Load
                            the latest pins, then place yours again.
                        </p>
                        <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="min-h-11"
                            onClick={loadLatestPins}
                        >
                            Load the latest pins
                        </Button>
                    </div>
                )}
                <SiteLocationPicker
                    key={pinLoad}
                    latitude={currentLat}
                    longitude={currentLon}
                    siteName={job.site}
                    assignedCranes={job.asset_assignments}
                    plannedSlots={job.planned_crane_slots}
                    onChange={(coords) => {
                        setCurrentLat(coords.latitude);
                        setCurrentLon(coords.longitude);
                    }}
                    onSave={handleSaveCoordinates}
                    onSaveSlots={handleSavePlannedSlots}
                    onSaveCrane={handleSaveCraneCoordinates}
                    isSaving={isSaving}
                />
            </Modal>
        </>
    );

    if (modalOnly) {
        return pinModal;
    }

    return (
        <Panel id="dispatch-context" className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                <h2 className="font-semibold text-ink">Dispatch context</h2>
                <span className="text-xs text-ink-soft">
                    Last updated: {formatDateTime(job.updated_at)}
                </span>
            </div>
            <dl className="mt-3 divide-y divide-line">
                <DataPair
                    label="Source"
                    value={
                        job.source
                            ? `${job.source.label}${job.source.reference ? ` · ${job.source.reference}` : ''}`
                            : 'Direct dispatch'
                    }
                />
                {job.source?.fulfillment_mode && (
                    <DataPair
                        label="Fulfillment"
                        value={humanize(job.source.fulfillment_mode)}
                    />
                )}
                <DataPair
                    label="Schedule"
                    value={
                        <span className="inline-flex items-start gap-2">
                            <CalendarDays
                                className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft"
                                aria-hidden="true"
                            />
                            <span className="font-medium text-ink">
                                {formatDateTime(job.scheduled_start)} –{' '}
                                {formatDateTime(job.scheduled_end)}
                            </span>
                        </span>
                    }
                />
                <DataPair
                    label="Site"
                    value={
                        <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="inline-flex min-w-0 items-start gap-2">
                                    <MapPin
                                        className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft"
                                        aria-hidden="true"
                                    />
                                    <span className="min-w-0 font-medium break-words text-ink">
                                        {job.site}
                                    </span>
                                </span>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    aria-expanded={isPickerOpen}
                                    onClick={() =>
                                        setIsPickerOpen((open) => !open)
                                    }
                                    className="max-w-full"
                                >
                                    {isPinned ? (
                                        <>
                                            <span
                                                className="mr-1 inline-block h-2 w-2 shrink-0 rounded-full bg-success"
                                                aria-hidden="true"
                                            />
                                            {isPickerOpen
                                                ? 'Hide map'
                                                : 'Anchor coordinates'}
                                        </>
                                    ) : (
                                        <>
                                            {isPickerOpen
                                                ? 'Hide map'
                                                : 'Pin coordinates'}
                                        </>
                                    )}
                                    {isPickerOpen ? (
                                        <ChevronUp
                                            className="ml-1 h-3 w-3 shrink-0"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <ChevronDown
                                            className="ml-1 h-3 w-3 shrink-0"
                                            aria-hidden="true"
                                        />
                                    )}
                                </Button>
                            </div>
                            {isPinned && !isPickerOpen && (
                                <LocationLabel
                                    latitude={currentLat}
                                    longitude={currentLon}
                                    variant="inline"
                                    className="text-xs"
                                />
                            )}
                        </div>
                    }
                />
            </dl>

            {pinModal}

            {/* Hyper-local Site Environmental & Wind Safety Telemetry */}
            <WeatherSafetyTelemetry
                variant="site"
                latitude={currentLat}
                longitude={currentLon}
                locationLabel={job.site}
                className="mt-4"
            />

            <div className="mt-4 rounded-lg border border-line bg-surface-subtle/80 p-3">
                <p className="text-xs font-semibold text-ink">Site note</p>
                <p className="mt-1 text-sm leading-6 text-ink-soft">
                    {job.site_notes?.trim() ||
                        'No additional site instructions were recorded.'}
                </p>
            </div>
        </Panel>
    );
}
