import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { primePlace } from '@/services/reverse-geocoder';
import type { PlaceViewModel } from '@/types/workspace';
import type { LngLat } from '../geojson';
import { FOCHUN_WAREHOUSE } from '../warehouse-location';
import { calculateDistanceMeters } from './site-location-geometry';
import type {
    PinnedSlotData,
    SiteLocationPickerProps,
} from './site-location-types';

export function useSiteLocationPicker({
    latitude,
    longitude,
    siteName,
    assignedCranes = [],
    plannedSlots = [],
    onChange,
    onSave,
    onSaveSlots,
    onSaveCrane,
    isSaving = false,
    className,
}: SiteLocationPickerProps) {
    // React Compiler cannot compile the try/finally below, so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    // 1. Build initial unified slot list from planned_crane_slots or assignedCranes or default Slot 1
    const initialSlots: PinnedSlotData[] = useMemo(() => {
        if (plannedSlots && plannedSlots.length > 0) {
            return plannedSlots.map((s, idx) => ({
                id: s.slot_key || `slot-${idx + 1}`,
                slotKey: s.slot_key || `TC-${idx + 1}`,
                name: s.name || `Tower Crane Position ${idx + 1}`,
                latitude: s.site_latitude ?? latitude ?? null,
                longitude: s.site_longitude ?? longitude ?? null,
                jibRadiusMeters: s.jib_radius_meters || 60,
            }));
        }

        if (assignedCranes && assignedCranes.length > 0) {
            const filteredCranes = assignedCranes.filter((a) => {
                return (
                    a.kind?.toLowerCase().includes('crane') ||
                    a.subtype?.toLowerCase().includes('tower') ||
                    a.type?.toLowerCase().includes('crane')
                );
            });

            if (filteredCranes.length > 0) {
                return filteredCranes.map((a, idx) => ({
                    id: `assigned-${a.id}`,
                    slotKey: a.code || `TC-${idx + 1}`,
                    name: a.name || `Tower Crane ${idx + 1}`,
                    assignmentId: a.id,
                    assetCode: a.code,
                    latitude: a.site_latitude ?? latitude ?? null,
                    longitude: a.site_longitude ?? longitude ?? null,
                    jibRadiusMeters: a.jib_length_meters || 60,
                }));
            }
        }

        // Default single crane position
        return [
            {
                id: 'TC-1',
                slotKey: 'TC-1',
                name: 'Main Tower Crane Anchor',
                latitude: latitude ?? null,
                longitude: longitude ?? null,
                jibRadiusMeters: 60,
            },
        ];
    }, [assignedCranes, latitude, longitude, plannedSlots]);

    const [slotsState, setSlotsState] =
        useState<PinnedSlotData[]>(initialSlots);
    const [selectedSlotIdState, setSelectedSlotId] = useState<string | null>(
        null,
    );

    const selectedSlotId = selectedSlotIdState || slotsState[0]?.id || 'TC-1';

    const activeSlot = useMemo(() => {
        return (
            slotsState.find(
                (s) => s.id === selectedSlotId || s.slotKey === selectedSlotId,
            ) ||
            slotsState[0] ||
            null
        );
    }, [selectedSlotId, slotsState]);

    const customLat =
        activeSlot?.latitude !== null && activeSlot?.latitude !== undefined
            ? String(activeSlot.latitude)
            : '';
    const customLon =
        activeSlot?.longitude !== null && activeSlot?.longitude !== undefined
            ? String(activeSlot.longitude)
            : '';
    const jibRadiusInput = activeSlot?.jibRadiusMeters || 60;
    const slotNameInput = activeSlot?.name || 'Main Tower Crane Anchor';

    const [showJibRadius, setShowJibRadius] = useState<boolean>(true);
    const [searchInput, setSearchInput] = useState<string>(siteName || '');
    const [isSearching, setIsSearching] = useState<boolean>(false);
    const [targetFlyTo, setTargetFlyTo] = useState<{
        center: LngLat;
        zoom: number;
    } | null>(null);
    const [error, setError] = useState<string | null>(null);

    const updateSlotField = (
        field: 'name' | 'lat' | 'lon' | 'radius',
        value: string | number,
    ) => {
        const targetId = selectedSlotId || activeSlot?.id || slotsState[0]?.id;

        setSlotsState((prev) => {
            if (prev.length === 0) {
                return [
                    {
                        id: 'TC-1',
                        slotKey: 'TC-1',
                        name:
                            field === 'name'
                                ? String(value)
                                : 'Main Tower Crane Anchor',
                        latitude:
                            field === 'lat'
                                ? parseFloat(String(value)) || null
                                : null,
                        longitude:
                            field === 'lon'
                                ? parseFloat(String(value)) || null
                                : null,
                        jibRadiusMeters:
                            field === 'radius' ? Number(value) || 60 : 60,
                    },
                ];
            }

            return prev.map((s, idx) => {
                const matches =
                    s.id === targetId ||
                    s.slotKey === targetId ||
                    (prev.length === 1 && idx === 0);

                if (!matches) {
                    return s;
                }

                let nextLat = s.latitude;
                let nextLon = s.longitude;

                if (field === 'lat') {
                    const parsed = parseFloat(String(value));

                    nextLat =
                        !isNaN(parsed) && parsed >= -90 && parsed <= 90
                            ? parsed
                            : String(value).trim() === ''
                              ? null
                              : s.latitude;
                }

                if (field === 'lon') {
                    const parsed = parseFloat(String(value));

                    nextLon =
                        !isNaN(parsed) && parsed >= -180 && parsed <= 180
                            ? parsed
                            : String(value).trim() === ''
                              ? null
                              : s.longitude;
                }

                const nextRadius =
                    field === 'radius'
                        ? Number(value) || 60
                        : s.jibRadiusMeters;
                const nextName = field === 'name' ? String(value) : s.name;

                return {
                    ...s,
                    latitude: nextLat,
                    longitude: nextLon,
                    jibRadiusMeters: nextRadius,
                    name: nextName,
                };
            });
        });
    };

    // Check anti-collision slewing overlap between any 2 pinned slots
    const collisionOverlap = useMemo(() => {
        if (slotsState.length < 2) {
            return null;
        }

        for (let i = 0; i < slotsState.length; i++) {
            for (let j = i + 1; j < slotsState.length; j++) {
                const s1 = slotsState[i];
                const s2 = slotsState[j];

                if (
                    typeof s1?.latitude === 'number' &&
                    typeof s1?.longitude === 'number' &&
                    typeof s2?.latitude === 'number' &&
                    typeof s2?.longitude === 'number' &&
                    !isNaN(s1.latitude) &&
                    !isNaN(s1.longitude) &&
                    !isNaN(s2.latitude) &&
                    !isNaN(s2.longitude)
                ) {
                    const dist = calculateDistanceMeters(
                        s1.latitude,
                        s1.longitude,
                        s2.latitude,
                        s2.longitude,
                    );
                    const combinedRadius =
                        s1.jibRadiusMeters + s2.jibRadiusMeters;

                    if (dist < combinedRadius) {
                        return {
                            slot1: s1.slotKey,
                            slot2: s2.slotKey,
                            distanceMeters: Math.round(dist),
                            overlapMeters: Math.round(combinedRadius - dist),
                        };
                    }
                }
            }
        }

        return null;
    }, [slotsState]);

    const isAllPinned = useMemo(() => {
        return (
            slotsState.length > 0 &&
            slotsState.every(
                (s) =>
                    typeof s.latitude === 'number' &&
                    typeof s.longitude === 'number' &&
                    !isNaN(s.latitude) &&
                    !isNaN(s.longitude),
            )
        );
    }, [slotsState]);

    // Start on a pinned slot when there is one; otherwise on the company yard
    // (a real, fixed facility). No site position is ever guessed from its name.
    const hasPinnedSlot =
        typeof activeSlot?.latitude === 'number' &&
        typeof activeSlot?.longitude === 'number';
    const defaultCenter: [number, number] = useMemo(() => {
        if (
            typeof activeSlot?.longitude === 'number' &&
            typeof activeSlot?.latitude === 'number'
        ) {
            return [activeSlot.longitude, activeSlot.latitude];
        }

        return FOCHUN_WAREHOUSE.position;
    }, [activeSlot]);

    const handlePinDrop = (lat: number, lon: number) => {
        setError(null);

        const targetId = selectedSlotId || activeSlot?.id || slotsState[0]?.id;

        setSlotsState((prev) => {
            if (prev.length === 0) {
                return [
                    {
                        id: 'TC-1',
                        slotKey: 'TC-1',
                        name: 'Main Tower Crane Anchor',
                        latitude: lat,
                        longitude: lon,
                        jibRadiusMeters: 60,
                    },
                ];
            }

            return prev.map((s, idx) => {
                const matches =
                    s.id === targetId ||
                    s.slotKey === targetId ||
                    (prev.length === 1 && idx === 0);

                return matches
                    ? {
                          ...s,
                          latitude: lat,
                          longitude: lon,
                      }
                    : s;
            });
        });

        onChange({ latitude: lat, longitude: lon });
    };

    const handleAddSlot = () => {
        setSlotsState((prev) => {
            // Removing a position leaves gaps, so the count alone can repeat
            // a key that is still in use.
            const usedKeys = new Set(prev.flatMap((s) => [s.id, s.slotKey]));
            let nextNum = prev.length + 1;

            while (usedKeys.has(`TC-${nextNum}`)) {
                nextNum += 1;
            }

            const newKey = `TC-${nextNum}`;
            const newSlot: PinnedSlotData = {
                id: newKey,
                slotKey: newKey,
                name: `Tower Crane Position ${nextNum}`,
                // Unplaced until the user searches or clicks the map.
                latitude: null,
                longitude: null,
                jibRadiusMeters: 60,
            };

            setSelectedSlotId(newKey);

            return [...prev, newSlot];
        });
    };

    const handleRemoveSlot = (slotId: string, ev: React.MouseEvent) => {
        ev.stopPropagation();

        if (slotsState.length <= 1) {
            setError('At least one crane slot is required for site layout.');

            return;
        }

        const filtered = slotsState.filter((s) => s.id !== slotId);

        setSlotsState(filtered);

        if (selectedSlotId === slotId) {
            setSelectedSlotId(filtered[0]?.id || 'TC-1');
        }
    };

    // Only the latest search may move the pin, and none may after the picker closes.
    const searchRef = useRef<AbortController | null>(null);
    useEffect(() => () => searchRef.current?.abort(), []);

    const handleCenterOnSite = async (queryText?: string) => {
        const domInput =
            typeof document !== 'undefined'
                ? (
                      document.querySelector(
                          '[data-testid="site-address-input"]',
                      ) as HTMLInputElement | null
                  )?.value
                : undefined;
        const query = (
            queryText ||
            domInput ||
            searchInput ||
            siteName ||
            ''
        ).trim();

        if (!query) {
            setError('Please enter a site name or address to locate.');

            return;
        }

        searchRef.current?.abort();
        const controller = new AbortController();
        searchRef.current = controller;
        setError(null);
        setIsSearching(true);

        try {
            const response = await fetch(
                `/operations/places/search?${new URLSearchParams({ q: query })}`,
                {
                    credentials: 'same-origin',
                    signal: controller.signal,
                    headers: {
                        Accept: 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                },
            );

            if (response.ok) {
                const json = (await response.json()) as {
                    data?: {
                        latitude: number;
                        longitude: number;
                        place?: PlaceViewModel;
                    };
                };

                if (controller.signal.aborted) {
                    return;
                }

                if (json.data) {
                    const lat = Number(json.data.latitude.toFixed(7));
                    const lon = Number(json.data.longitude.toFixed(7));

                    primePlace(lat, lon, json.data.place);
                    setTargetFlyTo({
                        center: [lon, lat],
                        zoom: 16,
                    });
                    handlePinDrop(lat, lon);
                    setIsSearching(false);

                    return;
                }
            }

            setError(
                `Could not find coordinates for "${query}". You can click directly on the map or enter coordinates manually.`,
            );
        } catch {
            if (controller.signal.aborted) {
                return;
            }

            setError(
                'Geocoding request could not be completed. You can click directly on the map.',
            );
        } finally {
            if (!controller.signal.aborted) {
                setIsSearching(false);
            }
        }
    };

    const handleApplyCustom = (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        const combined = `${customLat} ${customLon}`.trim();
        const commaMatch = combined.match(/^(-?\d+\.?\d*)[,\s]+(-?\d+\.?\d*)$/);

        let latNum = parseFloat(customLat);
        let lonNum = parseFloat(customLon);

        if (commaMatch && commaMatch[1] && commaMatch[2]) {
            latNum = parseFloat(commaMatch[1]);
            lonNum = parseFloat(commaMatch[2]);
        }

        if (isNaN(latNum) || latNum < -90 || latNum > 90) {
            setError('Latitude must be a valid number between -90 and 90');

            return;
        }

        if (isNaN(lonNum) || lonNum < -180 || lonNum > 180) {
            setError('Longitude must be a valid number between -180 and 180');

            return;
        }

        const lat = Number(latNum.toFixed(7));
        const lon = Number(lonNum.toFixed(7));

        setTargetFlyTo({
            center: [lon, lat],
            zoom: 16,
        });

        const targetId = selectedSlotId || activeSlot?.id || slotsState[0]?.id;

        const updatedSlots = slotsState.map((s, idx) => {
            const matches =
                s.id === targetId ||
                s.slotKey === targetId ||
                (slotsState.length === 1 && idx === 0);

            return matches
                ? {
                      ...s,
                      latitude: lat,
                      longitude: lon,
                      jibRadiusMeters: jibRadiusInput,
                      name: slotNameInput,
                  }
                : s;
        });

        setSlotsState(updatedSlots);
        onChange({ latitude: lat, longitude: lon });

        // Save planned slots to backend if handler provided
        if (onSaveSlots) {
            onSaveSlots(
                updatedSlots.map((s) => ({
                    slot_key: s.slotKey,
                    name: s.name,
                    required_type: 'tower_crane',
                    jib_radius_meters: s.jibRadiusMeters,
                    site_latitude: s.latitude,
                    site_longitude: s.longitude,
                })),
            );
        } else if (activeSlot?.assignmentId && onSaveCrane) {
            onSaveCrane(activeSlot.assignmentId, {
                latitude: lat,
                longitude: lon,
                jibRadiusMeters: jibRadiusInput,
            });
        } else if (onSave) {
            onSave({ latitude: lat, longitude: lon });
        }
    };

    return {
        latitude,
        longitude,
        siteName,
        assignedCranes,
        plannedSlots,
        onChange,
        onSave,
        onSaveSlots,
        onSaveCrane,
        isSaving,
        className,
        initialSlots,
        slotsState,
        setSlotsState,
        selectedSlotIdState,
        setSelectedSlotId,
        selectedSlotId,
        activeSlot,
        customLat,
        customLon,
        jibRadiusInput,
        slotNameInput,
        showJibRadius,
        setShowJibRadius,
        searchInput,
        setSearchInput,
        isSearching,
        setIsSearching,
        targetFlyTo,
        setTargetFlyTo,
        error,
        setError,
        updateSlotField,
        collisionOverlap,
        isAllPinned,
        hasPinnedSlot,
        defaultCenter,
        handlePinDrop,
        handleAddSlot,
        handleRemoveSlot,
        handleCenterOnSite,
        handleApplyCustom,
    };
}

export type SiteLocationPickerState = ReturnType<typeof useSiteLocationPicker>;
