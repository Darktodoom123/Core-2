import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';
import { fuelSourceShortLabels } from '../../../types/fuel';
import type { MobileFuelRequest } from '../../../types/fuel';
import type { PhotoAttachment } from '../../attachments/PhotoAttachmentPicker';

export type LogFieldErrors = Partial<
    Record<'receipt' | 'quantity' | 'meter' | 'cost' | 'note', string>
>;

export const MAX_RECEIPT_BYTES = 15 * 1024 * 1024;

export async function pickReceipt(
    source: 'camera' | 'gallery',
): Promise<PhotoAttachment | null> {
    const permission =
        source === 'camera'
            ? await ImagePicker.requestCameraPermissionsAsync()
            : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (permission.status !== 'granted') {
        Alert.alert(
            source === 'camera'
                ? 'Camera permission required'
                : 'Photo permission required',
            'Allow access in device settings to attach the fuel receipt.',
        );

        return null;
    }

    const launch =
        source === 'camera'
            ? ImagePicker.launchCameraAsync
            : ImagePicker.launchImageLibraryAsync;
    const result = await launch({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.7,
    });
    const asset = result.canceled ? undefined : result.assets?.[0];

    if (!asset) {
        return null;
    }

    return {
        uri: asset.uri,
        fileName: asset.fileName || `fuel-receipt-${Date.now()}.jpg`,
        fileSize: asset.fileSize,
    };
}

export function mimeFor(name: string): string {
    const extension = name.split('.').pop()?.toLowerCase();

    return extension === 'png'
        ? 'image/png'
        : extension === 'webp'
          ? 'image/webp'
          : 'image/jpeg';
}

export function buildContextHeader(request: MobileFuelRequest): string {
    const sourceShort =
        request.fuel_source_short_label ??
        (request.fuel_source
            ? fuelSourceShortLabels[request.fuel_source]
            : null);

    if (request.po_number && request.authorized_station_name) {
        return `${request.po_number} · ${request.authorized_station_name}`;
    }

    if (request.po_number) {
        return request.po_number;
    }

    if (sourceShort && request.authorized_station_name) {
        return `${sourceShort} · ${request.authorized_station_name}`;
    }

    if (request.authorized_station_name) {
        return request.authorized_station_name;
    }

    if (sourceShort) {
        return sourceShort;
    }

    return 'Approved request';
}
