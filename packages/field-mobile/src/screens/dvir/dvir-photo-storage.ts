import { durableAttachmentStorage } from '../../services/durableAttachmentStorage';
import type { buildWalkaroundPhotosPayload } from './dvir-record-builder';

type DvirPhotosPayload = ReturnType<typeof buildWalkaroundPhotosPayload>;

/** A photo that exists nowhere but a temporary file, and could not be copied. */
export class DvirPhotoStorageError extends Error {
    public constructor() {
        super(
            'A photo could not be saved on this phone, so the inspection was not saved or sent. Retake or remove the photo, then submit again.',
        );
        this.name = 'DvirPhotoStorageError';
    }
}

/**
 * Copies inspection photos somewhere the phone won't clear before they are
 * queued. A photo that can't be copied still goes if its data is in memory.
 */
export async function storeDvirPhotos(
    photos: DvirPhotosPayload,
    actorId: number | string,
): Promise<DvirPhotosPayload> {
    const stored: DvirPhotosPayload = [];

    for (const photo of photos) {
        try {
            const file = await durableAttachmentStorage.saveAttachmentDurably(
                {
                    uri: photo.uri,
                    base64: photo.base64,
                    fileName: photo.file_name,
                },
                actorId,
            );
            stored.push({
                ...photo,
                uri: file.uri,
                file_name: file.fileName,
                file_size: file.fileSize ?? photo.file_size,
            });
        } catch {
            if (!photo.base64) {
                throw new DvirPhotoStorageError();
            }

            stored.push(photo);
        }
    }

    return stored;
}
