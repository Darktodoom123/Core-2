import {
    AlertTriangle,
    Camera,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    ExternalLink,
    ShieldAlert,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Modal } from '@/components/ui';
import { humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { AssetViewModel } from '@/types/workspace';

interface DvirWalkaroundModalProps {
    isOpen: boolean;
    onClose: () => void;
    dvir: NonNullable<AssetViewModel['latest_dvir']>;
    assetCode: string;
    assetName: string;
    isLockedOut?: boolean;
    lockoutReason?: string | null;
    onResolveLockout?: () => void;
    canOverrideLockout?: boolean;
}

const ANGLE_LABELS: Record<string, string> = {
    front: 'Front angle',
    passenger_side: 'Passenger side',
    rear: 'Rear angle',
    back: 'Rear angle',
    driver_side: 'Driver side',
    cab: 'Cab / Dashboard',
    defect: 'Defect Close-up',
};

const SERVER_DVIR_PHOTO_PATH =
    /^\/(?:operations\/dvir-photos|api\/v1\/dvir\/photos)\/\d+(?:\?[^#]*)?$/;

export function resolveSafeServerPhotoUrl(
    rawUrl: string | null | undefined,
): string | null {
    if (typeof rawUrl !== 'string') {
        return null;
    }

    const trimmed = rawUrl.trim();

    if (!trimmed || trimmed.startsWith('//') || trimmed.includes('\\')) {
        return null;
    }

    if (SERVER_DVIR_PHOTO_PATH.test(trimmed)) {
        return trimmed;
    }

    if (typeof window !== 'undefined') {
        try {
            const parsed = new URL(trimmed);

            if (
                parsed.origin === window.location.origin &&
                SERVER_DVIR_PHOTO_PATH.test(
                    `${parsed.pathname}${parsed.search}`,
                )
            ) {
                return `${parsed.pathname}${parsed.search}`;
            }
        } catch {
            return null;
        }
    }

    return null;
}

export function DvirWalkaroundModal({
    isOpen,
    onClose,
    dvir,
    assetCode,
    assetName,
    isLockedOut = false,
    lockoutReason = null,
    onResolveLockout,
    canOverrideLockout = false,
}: DvirWalkaroundModalProps) {
    const photos = dvir.photos ?? [];
    const [selectedPhotoIndex, setSelectedPhotoIndex] = useState(0);

    useEffect(() => {
        if (!isOpen) {
            return;
        }

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'ArrowRight') {
                setSelectedPhotoIndex((prev) =>
                    photos.length > 0 ? (prev + 1) % photos.length : 0,
                );
            } else if (e.key === 'ArrowLeft') {
                setSelectedPhotoIndex((prev) =>
                    photos.length > 0
                        ? (prev - 1 + photos.length) % photos.length
                        : 0,
                );
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, photos.length]);

    const currentPhoto = photos[selectedPhotoIndex] ?? null;
    const safeCurrentPhotoUrl = currentPhoto
        ? resolveSafeServerPhotoUrl(currentPhoto.url)
        : null;
    const isCritical =
        dvir.status === 'critical_defect' || dvir.critical_defects_count > 0;
    const isDefect = dvir.status === 'defect_flagged' || dvir.has_defects;

    return (
        <Modal
            open={isOpen}
            onClose={onClose}
            size="xl"
            closeOnEscape
            closeOnBackdrop
            showCloseButton
            closeButtonLabel="Close dialog"
            contentClassName="p-0 flex flex-col"
            title={
                <span className="flex flex-wrap items-center gap-2.5">
                    <span
                        className={cn(
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                            isCritical
                                ? 'bg-danger-soft text-danger-strong'
                                : isDefect
                                  ? 'bg-warning-soft text-warning-strong'
                                  : 'border border-line bg-surface-subtle text-success-strong',
                        )}
                    >
                        {isCritical ? (
                            <ShieldAlert className="h-5 w-5" />
                        ) : isDefect ? (
                            <AlertTriangle className="h-5 w-5" />
                        ) : (
                            <CheckCircle2 className="h-5 w-5" />
                        )}
                    </span>
                    <span>DVIR Walkaround Inspection</span>
                    <span className="rounded bg-surface-subtle px-2 py-0.5 font-mono text-xs font-semibold text-ink-soft">
                        {dvir.type === 'post_trip' ? 'Post-Trip' : 'Pre-Trip'}
                    </span>
                </span>
            }
            description={
                <>
                    Asset: <strong className="text-ink">{assetCode}</strong> (
                    {assetName})
                    {dvir.completed_at && (
                        <span className="tabular-nums">
                            {' '}
                            · Completed{' '}
                            {new Date(dvir.completed_at).toLocaleString([], {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                            })}
                        </span>
                    )}
                </>
            }
            footer={
                <Button variant="secondary" onClick={onClose}>
                    Close
                </Button>
            }
        >
            {/* Lockout Alert Banner */}
            {isLockedOut && (
                <div className="border-b border-danger/20 bg-danger-soft/70 px-6 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                            <ShieldAlert className="h-5 w-5 shrink-0 text-danger-strong" />
                            <div>
                                <h3 className="text-xs font-semibold text-danger-strong">
                                    Safety lockout enforced
                                </h3>
                                <p className="text-xs text-danger-strong/90">
                                    {lockoutReason ||
                                        'Critical safety defect reported during walkaround inspection.'}
                                </p>
                            </div>
                        </div>

                        {canOverrideLockout && onResolveLockout && (
                            <Button
                                size="sm"
                                variant="danger"
                                onClick={onResolveLockout}
                            >
                                Clear Safety Lockout
                            </Button>
                        )}
                    </div>
                </div>
            )}

            {/* Modal Body */}
            <div className="flex flex-1 flex-col p-6 lg:flex-row lg:gap-6">
                {/* Left: Photo Viewer */}
                <div className="flex flex-1 flex-col space-y-3">
                    <div className="relative flex aspect-4/3 w-full items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-subtle">
                        {currentPhoto ? (
                            <>
                                {safeCurrentPhotoUrl ? (
                                    <>
                                        <img
                                            src={safeCurrentPhotoUrl}
                                            alt={`${(currentPhoto.angle && ANGLE_LABELS[currentPhoto.angle]) ?? currentPhoto.angle ?? 'Photo'} for asset ${assetCode}`}
                                            className="h-full w-full object-contain"
                                        />
                                        <a
                                            href={safeCurrentPhotoUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="absolute top-3 right-3 rounded-lg bg-black/70 p-1.5 text-white/80 backdrop-blur-xs hover:text-white focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                            title="Open full resolution in new tab"
                                        >
                                            <ExternalLink className="h-4 w-4" />
                                        </a>
                                    </>
                                ) : (
                                    <div className="flex flex-col items-center justify-center p-8 text-center text-ink-soft">
                                        <Camera className="mb-2 h-10 w-10 stroke-1 opacity-50" />
                                        <p className="text-xs">
                                            Photo unavailable — unverified
                                            source blocked
                                        </p>
                                    </div>
                                )}
                                <div className="absolute top-3 left-3 rounded-lg bg-black/70 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-xs">
                                    {ANGLE_LABELS[currentPhoto.angle] ??
                                        (currentPhoto.angle
                                            ? humanize(currentPhoto.angle)
                                            : 'Photo')}
                                </div>

                                {/* Carousel navigation controls */}
                                {photos.length > 1 && (
                                    <>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setSelectedPhotoIndex(
                                                    (prev) =>
                                                        (prev -
                                                            1 +
                                                            photos.length) %
                                                        photos.length,
                                                )
                                            }
                                            className="absolute top-1/2 left-2 -translate-y-1/2 rounded-full bg-black/60 p-2 text-white/80 transition-colors hover:bg-black/80 hover:text-white focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                            aria-label="Previous photo"
                                        >
                                            <ChevronLeft className="h-5 w-5" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setSelectedPhotoIndex(
                                                    (prev) =>
                                                        (prev + 1) %
                                                        photos.length,
                                                )
                                            }
                                            className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full bg-black/60 p-2 text-white/80 transition-colors hover:bg-black/80 hover:text-white focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                            aria-label="Next photo"
                                        >
                                            <ChevronRight className="h-5 w-5" />
                                        </button>
                                    </>
                                )}
                            </>
                        ) : (
                            <div className="flex flex-col items-center justify-center p-8 text-center text-ink-soft">
                                <Camera className="mb-2 h-10 w-10 stroke-1 opacity-50" />
                                <p className="text-xs">
                                    No walkaround photos attached to this
                                    inspection
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Thumbnail Strip */}
                    {photos.length > 0 && (
                        <div className="grid grid-cols-4 gap-2">
                            {photos.map((photo, index) => {
                                const isSelected = index === selectedPhotoIndex;
                                const angleLabel =
                                    ANGLE_LABELS[photo.angle] ?? photo.angle;

                                return (
                                    <button
                                        key={photo.id || index}
                                        type="button"
                                        onClick={() =>
                                            setSelectedPhotoIndex(index)
                                        }
                                        className={cn(
                                            'group relative aspect-4/3 overflow-hidden rounded-lg border text-left transition-all focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden',
                                            isSelected
                                                ? 'border-ink ring-2 ring-ink/30'
                                                : 'border-line opacity-75 hover:opacity-100',
                                        )}
                                    >
                                        {resolveSafeServerPhotoUrl(
                                            photo.url,
                                        ) ? (
                                            <img
                                                src={
                                                    resolveSafeServerPhotoUrl(
                                                        photo.url,
                                                    ) ?? undefined
                                                }
                                                alt={angleLabel}
                                                className="h-full w-full object-cover"
                                            />
                                        ) : (
                                            <div className="flex h-full w-full items-center justify-center bg-surface-subtle text-ink-soft">
                                                <Camera className="h-4 w-4" />
                                            </div>
                                        )}
                                        <span className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-1 py-0.5 text-[9px] font-semibold text-white">
                                            {angleLabel}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Right: Inspection Details & Defects Summary */}
                <div className="mt-4 flex w-full flex-col space-y-4 lg:mt-0 lg:w-80">
                    <div className="rounded-xl border border-line bg-surface-subtle p-4">
                        <h3 className="text-xs font-semibold text-ink">
                            Inspection summary
                        </h3>
                        <dl className="mt-3 space-y-2 text-xs">
                            <div className="flex justify-between">
                                <dt className="text-ink-soft">Inspection ID</dt>
                                <dd className="font-mono font-semibold text-ink tabular-nums">
                                    DVIR-{String(dvir.id).padStart(6, '0')}
                                </dd>
                            </div>
                            <div className="flex justify-between">
                                <dt className="text-ink-soft">Result</dt>
                                <dd>
                                    <span
                                        className={cn(
                                            'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                            isCritical
                                                ? 'border border-danger/20 bg-danger-soft text-danger-strong'
                                                : isDefect
                                                  ? 'border border-warning/20 bg-warning-soft text-warning-strong'
                                                  : 'border border-line bg-surface-subtle text-success-strong',
                                        )}
                                    >
                                        {isCritical
                                            ? 'Critical defect'
                                            : isDefect
                                              ? 'Defects flagged'
                                              : 'Passed'}
                                    </span>
                                </dd>
                            </div>
                            <div className="flex justify-between">
                                <dt className="text-ink-soft">Defects count</dt>
                                <dd className="font-semibold text-ink">
                                    {dvir.critical_defects_count > 0 ? (
                                        <>
                                            <span className="tabular-nums">
                                                {dvir.critical_defects_count}
                                            </span>{' '}
                                            critical defect(s)
                                        </>
                                    ) : dvir.has_defects ? (
                                        'Minor defects noted'
                                    ) : (
                                        'None (Clean)'
                                    )}
                                </dd>
                            </div>
                            <div className="flex justify-between">
                                <dt className="text-ink-soft">
                                    Photos Verified
                                </dt>
                                <dd className="font-semibold text-ink">
                                    <span className="tabular-nums">
                                        {photos.length}
                                    </span>{' '}
                                    angle(s) captured
                                </dd>
                            </div>
                        </dl>
                    </div>

                    {/* Safety & Compliance Card */}
                    <div className="rounded-xl border border-line bg-surface p-4 text-xs">
                        <h3 className="flex items-center gap-1.5 font-semibold text-ink">
                            <ShieldAlert className="h-4 w-4 text-ink-soft" />
                            Walkaround Verification
                        </h3>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-ink-soft">
                            Field mobile operator walkarounds support optional
                            4-angle exterior photo verification and checklist
                            item grading before heavy machinery operation.
                        </p>
                    </div>
                </div>
            </div>
        </Modal>
    );
}
