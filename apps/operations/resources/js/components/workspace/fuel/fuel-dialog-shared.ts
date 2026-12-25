import type {
    FuelConfigViewModel,
    FuelNoReceiptReasonValue,
    FuelSourceValue,
    FuelStationPresetViewModel,
} from '@/types/workspace';

export const CUSTOM_STATION_VALUE = '__custom__';
const EXTERNAL_PO_REGEX = /^[A-Za-z0-9][A-Za-z0-9\-/_ .]{0,63}$/;

export const PO_VALIDITY_PRESETS: ReadonlyArray<{
    hours: number;
    label: string;
}> = [
    { hours: 12, label: '12h' },
    { hours: 24, label: '24h' },
    { hours: 48, label: '48h' },
    { hours: 72, label: '72h' },
    { hours: 168, label: '7d' },
];

export interface FuelApprovePayload {
    fuel_source: FuelSourceValue;
    authorized_station_code?: string | null;
    authorized_station_name?: string | null;
    external_po_number?: string | null;
    po_validity_hours?: number;
    reason?: string;
}

export interface FuelExtendPoPayload {
    po_validity_hours?: number;
    external_po_number: string | null;
    reason: string;
}

export interface FuelReissuePayload {
    fuel_source: FuelSourceValue;
    authorized_station_code?: string | null;
    authorized_station_name?: string | null;
    external_po_number?: string | null;
    po_validity_hours?: number;
    reason: string;
    decision_reason?: string;
}

export interface FuelProxyLogPayload {
    proxy_reason: string;
    quantity_litres: string;
    odometer_km?: string;
    hour_meter?: string;
    total_cost?: string;
    fuel_station?: string;
    dispensed_at?: string;
    receipt_number?: string;
    receipt?: File | null;
    no_receipt_reason?: FuelNoReceiptReasonValue | '';
    no_receipt_note?: string;
    remarks?: string;
}

export const NO_RECEIPT_REASON_OPTIONS: ReadonlyArray<{
    value: FuelNoReceiptReasonValue;
    label: string;
}> = [
    { value: 'on_site_bowser', label: 'On-site bowser / fuel truck' },
    { value: 'vendor_no_receipt', label: 'Vendor gave no receipt' },
    { value: 'receipt_lost', label: 'Receipt lost or damaged' },
    { value: 'other', label: 'Other' },
];

export function validateExternalPo(value: string): string | null {
    const trimmed = value.trim();

    if (trimmed === '') {
        return null;
    }

    if (trimmed.length > 64 || !EXTERNAL_PO_REGEX.test(trimmed)) {
        return 'Use letters, numbers, spaces, hyphens, slashes, underscores, or periods (max 64 characters).';
    }

    return null;
}

export function presetsForSource(
    fuelConfig: FuelConfigViewModel,
    source: FuelSourceValue,
): FuelStationPresetViewModel[] {
    if (source === 'petron_partner') {
        return fuelConfig.stations.petron_partner;
    }

    if (source === 'on_site_bowser') {
        return fuelConfig.stations.on_site_bowser;
    }

    return [];
}

export function resolveInitialStation(
    source: FuelSourceValue,
    presets: FuelStationPresetViewModel[],
    existingCode?: string | null,
    existingName?: string | null,
): { selectedCode: string; customName: string } {
    if (source === 'other_retail') {
        return {
            selectedCode: '',
            customName: existingName?.trim() ?? '',
        };
    }

    if (existingCode) {
        const match = presets.find(
            (preset) =>
                preset.code.toLowerCase() === existingCode.trim().toLowerCase(),
        );

        if (match) {
            return { selectedCode: match.code, customName: '' };
        }
    }

    if (existingName && existingName.trim() !== '') {
        return {
            selectedCode: CUSTOM_STATION_VALUE,
            customName: existingName.trim(),
        };
    }

    if (presets.length > 0) {
        return { selectedCode: presets[0].code, customName: '' };
    }

    return { selectedCode: CUSTOM_STATION_VALUE, customName: '' };
}

export function customStationRequiredMessage(source: FuelSourceValue): string {
    return source === 'petron_partner'
        ? 'Enter the authorized Petron branch name.'
        : 'Enter the bowser or yard fuel location.';
}

export function buildStationPayload(
    fuelSource: FuelSourceValue,
    stationCode: string,
    customStationName: string,
    presets: FuelStationPresetViewModel[],
): {
    authorized_station_code: string | null;
    authorized_station_name: string | null;
} {
    if (fuelSource === 'petron_partner' || fuelSource === 'on_site_bowser') {
        if (stationCode !== CUSTOM_STATION_VALUE) {
            const chosen = presets.find(
                (preset) => preset.code === stationCode,
            );

            return {
                authorized_station_code: chosen?.code ?? stationCode,
                authorized_station_name: chosen?.name ?? null,
            };
        }

        return {
            authorized_station_code: null,
            authorized_station_name: customStationName.trim(),
        };
    }

    return {
        authorized_station_code: null,
        authorized_station_name:
            customStationName.trim() !== '' ? customStationName.trim() : null,
    };
}
