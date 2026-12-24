import { AlertTriangle, Check, Copy } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, RefObject } from 'react';
import { DestructiveDialog, StandardDialog } from '@/components/ui';
import { formatWhen, humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    FuelConfigViewModel,
    FuelNoReceiptReasonValue,
    FuelRequestViewModel,
    FuelSourceValue,
    FuelStationPresetViewModel,
} from '@/types/workspace';
import {
    assetTitle,
    DEFAULT_FUEL_CONFIG,
    formatLitres,
    smartDefaultFuelSource,
} from './fuel-helpers';

const CUSTOM_STATION_VALUE = '__custom__';
const EXTERNAL_PO_REGEX = /^[A-Za-z0-9][A-Za-z0-9\-/_ .]{0,63}$/;

const PO_VALIDITY_PRESETS: ReadonlyArray<{ hours: number; label: string }> = [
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

const NO_RECEIPT_REASON_OPTIONS: ReadonlyArray<{
    value: FuelNoReceiptReasonValue;
    label: string;
}> = [
    { value: 'on_site_bowser', label: 'On-site bowser / fuel truck' },
    { value: 'vendor_no_receipt', label: 'Vendor gave no receipt' },
    { value: 'receipt_lost', label: 'Receipt lost or damaged' },
    { value: 'other', label: 'Other' },
];

/** Page-wide last live-region text so repeated VoiceOver announcements append \u00A0. */
let lastCopyAnnouncement = '';

function nextCopyAnnouncement(base: string): string {
    const message = base === lastCopyAnnouncement ? `${base}\u00A0` : base;
    lastCopyAnnouncement = message;

    return message;
}

export interface FuelPoCopyButtonProps {
    value: string;
    label?: string;
    className?: string;
}

/**
 * Accessible copy button for PO numbers following Modern Web Guidance `copy-button`:
 * - `role="status"` live region sits outside the button (sibling inside a positioning span)
 * - button is never disabled while showing feedback
 * - announces both "Copied" and "Copy failed", toggling \u00A0 for repeated VoiceOver reads
 */
export function FuelPoCopyButton({
    value,
    label,
    className,
}: FuelPoCopyButtonProps) {
    const [feedbackState, setFeedbackState] = useState<
        'idle' | 'copied' | 'failed'
    >('idle');
    const [announcement, setAnnouncement] = useState('');
    const timerRef = useRef<number | undefined>(undefined);

    useEffect(() => () => window.clearTimeout(timerRef.current), []);

    const handleCopy = async () => {
        window.clearTimeout(timerRef.current);

        let ok = false;

        try {
            if (
                typeof navigator !== 'undefined' &&
                navigator.clipboard &&
                typeof navigator.clipboard.writeText === 'function'
            ) {
                await navigator.clipboard.writeText(value);
                ok = true;
            }
        } catch {
            ok = false;
        }

        const nextState = ok ? 'copied' : 'failed';
        const message = nextCopyAnnouncement(ok ? 'Copied' : 'Copy failed');
        setFeedbackState(nextState);
        setAnnouncement(message);

        timerRef.current = window.setTimeout(() => {
            setFeedbackState('idle');
            setAnnouncement('');
        }, 2000);
    };

    return (
        <span className={cn('relative inline-flex items-center', className)}>
            <button
                type="button"
                aria-label={label ?? `Copy PO number ${value}`}
                data-copied={feedbackState === 'copied' ? '' : undefined}
                data-failed={feedbackState === 'failed' ? '' : undefined}
                onClick={() => void handleCopy()}
                className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-md border border-transparent text-ink-soft transition-colors hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
                {feedbackState === 'copied' ? (
                    <Check
                        className="h-3.5 w-3.5 text-success-strong"
                        aria-hidden="true"
                    />
                ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
            </button>
            <span
                role="status"
                className={cn(
                    'pointer-events-none absolute -top-7 left-1/2 z-20 -translate-x-1/2 rounded px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-opacity duration-150',
                    feedbackState === 'failed'
                        ? 'bg-danger text-danger-contrast'
                        : 'bg-ink text-surface',
                    announcement ? 'opacity-100' : 'opacity-0',
                )}
            >
                {announcement}
            </span>
        </span>
    );
}

function validateExternalPo(value: string): string | null {
    const trimmed = value.trim();

    if (trimmed === '') {
        return null;
    }

    if (trimmed.length > 64 || !EXTERNAL_PO_REGEX.test(trimmed)) {
        return 'Use letters, numbers, spaces, hyphens, slashes, underscores, or periods (max 64 characters).';
    }

    return null;
}

function presetsForSource(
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

function resolveInitialStation(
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

function customStationRequiredMessage(source: FuelSourceValue): string {
    return source === 'petron_partner'
        ? 'Enter the authorized Petron branch name.'
        : 'Enter the bowser or yard fuel location.';
}

function FieldErrorAlert({ id, message }: { id: string; message: string }) {
    return (
        <p
            id={id}
            role="alert"
            className="flex items-center gap-1 text-xs font-medium text-danger"
        >
            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
            {message}
        </p>
    );
}

function useDialogServerErrors(serverErrors?: Record<string, string>) {
    const [dismissedState, setDismissedState] = useState<{
        source: Record<string, string> | undefined;
        keys: Record<string, boolean>;
    }>({ source: undefined, keys: {} });

    const dismissedKeys =
        dismissedState.source === serverErrors ? dismissedState.keys : {};

    const activeServerError = (key: string): string | null => {
        if (!serverErrors || dismissedKeys[key]) {
            return null;
        }

        const value = serverErrors[key];

        return typeof value === 'string' && value.trim() !== '' ? value : null;
    };

    const dismissServerError = (...keys: string[]) => {
        if (!serverErrors) {
            return;
        }

        setDismissedState((prev) => {
            const base = prev.source === serverErrors ? prev.keys : {};
            const next = { ...base };
            let changed = false;

            for (const key of keys) {
                if (serverErrors[key] && !next[key]) {
                    next[key] = true;
                    changed = true;
                }
            }

            return changed ? { source: serverErrors, keys: next } : prev;
        });
    };

    const unmappedServerErrors = (mappedKeys: readonly string[]): string[] => {
        if (!serverErrors) {
            return [];
        }

        const mapped = new Set(mappedKeys);

        return Object.entries(serverErrors)
            .filter(
                ([key, message]) =>
                    !mapped.has(key) &&
                    !dismissedKeys[key] &&
                    typeof message === 'string' &&
                    message.trim() !== '',
            )
            .map(([, message]) => message);
    };

    return {
        activeServerError,
        dismissServerError,
        unmappedServerErrors,
    };
}

function ServerErrorSummary({
    errors,
    summaryRef,
}: {
    errors: string[];
    summaryRef: RefObject<HTMLDivElement | null>;
}) {
    if (errors.length === 0) {
        return null;
    }

    return (
        <div
            ref={summaryRef}
            tabIndex={-1}
            role="alert"
            className="rounded-lg border border-danger/40 bg-danger-soft/30 px-3 py-2.5 text-xs text-danger-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
            <div className="flex items-start gap-2">
                <AlertTriangle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                />
                <ul className="space-y-0.5">
                    {errors.map((message, index) => (
                        <li key={`${index}:${message}`}>{message}</li>
                    ))}
                </ul>
            </div>
        </div>
    );
}

function FuelSourceRadioGroup({
    idPrefix,
    name,
    value,
    fuelConfig,
    onChange,
}: {
    idPrefix: string;
    name: string;
    value: FuelSourceValue;
    fuelConfig: FuelConfigViewModel;
    onChange: (next: FuelSourceValue) => void;
}) {
    const options =
        fuelConfig.fuel_sources.length > 0
            ? fuelConfig.fuel_sources
            : DEFAULT_FUEL_CONFIG.fuel_sources;

    return (
        <fieldset className="space-y-1.5">
            <legend className="text-xs font-semibold text-ink">
                Fuel source
            </legend>
            <div className="grid grid-cols-3 gap-1.5">
                {options.map((option) => {
                    const optionId = `${idPrefix}-source-${option.value}`;
                    const checked = value === option.value;

                    return (
                        <div key={option.value} className="relative">
                            <input
                                id={optionId}
                                type="radio"
                                name={name}
                                value={option.value}
                                checked={checked}
                                onChange={() => onChange(option.value)}
                                className="peer sr-only"
                            />
                            <label
                                htmlFor={optionId}
                                className={cn(
                                    'flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-2 py-2 text-center text-xs transition-colors select-none',
                                    'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus-ring',
                                    checked
                                        ? 'border-ink bg-surface-subtle font-semibold text-ink'
                                        : 'border-line bg-surface font-medium text-ink-soft hover:text-ink',
                                )}
                            >
                                {option.short_label}
                            </label>
                        </div>
                    );
                })}
            </div>
        </fieldset>
    );
}

function PoValidityChips({
    value,
    fuelConfig,
    allowKeepCurrent = false,
    error = null,
    errorId,
    firstChipRef,
    onChange,
}: {
    value: number | null;
    fuelConfig: FuelConfigViewModel;
    allowKeepCurrent?: boolean;
    error?: string | null;
    errorId?: string;
    firstChipRef?: RefObject<HTMLButtonElement | null>;
    onChange: (hours: number | null) => void;
}) {
    const {
        min_hours: min,
        max_hours: max,
        default_hours: def,
    } = fuelConfig.po_validity;
    const baseChoices = PO_VALIDITY_PRESETS.filter(
        (preset) => preset.hours >= min && preset.hours <= max,
    );
    const hasDefault = baseChoices.some((preset) => preset.hours === def);
    const choices =
        !hasDefault && def >= min && def <= max
            ? [...baseChoices, { hours: def, label: `${def}h` }].sort(
                  (a, b) => a.hours - b.hours,
              )
            : baseChoices;

    return (
        <fieldset
            className="space-y-1.5"
            aria-describedby={error && errorId ? errorId : undefined}
        >
            <legend className="text-xs font-medium text-ink">
                PO validity window
            </legend>
            <div className="flex flex-wrap gap-1.5">
                {allowKeepCurrent && (
                    <button
                        ref={firstChipRef}
                        type="button"
                        aria-pressed={value === null}
                        onClick={() => onChange(null)}
                        className={cn(
                            'inline-flex min-h-9 items-center justify-center rounded-md border px-2.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                            value === null
                                ? 'border-ink bg-surface-subtle font-semibold text-ink'
                                : 'border-line bg-surface font-medium text-ink-soft hover:text-ink',
                        )}
                    >
                        Keep current expiry
                    </button>
                )}
                {choices.map((preset, index) => {
                    const active = value === preset.hours;

                    return (
                        <button
                            key={preset.hours}
                            ref={
                                !allowKeepCurrent && index === 0
                                    ? firstChipRef
                                    : undefined
                            }
                            type="button"
                            aria-pressed={active}
                            onClick={() => onChange(preset.hours)}
                            className={cn(
                                'inline-flex min-h-9 min-w-11 items-center justify-center rounded-md border px-2.5 text-xs tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                active
                                    ? 'border-ink bg-surface-subtle font-semibold text-ink'
                                    : 'border-line bg-surface font-medium text-ink-soft hover:text-ink',
                            )}
                        >
                            {preset.label}
                        </button>
                    );
                })}
            </div>
            {error && errorId && (
                <FieldErrorAlert id={errorId} message={error} />
            )}
        </fieldset>
    );
}

function StationAuthorizationFields({
    idPrefix,
    fuelSource,
    presets,
    stationCode,
    customStationName,
    stationError,
    stationSelectLabel,
    customStationHints,
    customStationRef,
    onStationCodeChange,
    onCustomStationChange,
    onCustomStationBlur,
}: {
    idPrefix: string;
    fuelSource: FuelSourceValue;
    presets: FuelStationPresetViewModel[];
    stationCode: string;
    customStationName: string;
    stationError: string | null;
    stationSelectLabel: {
        petron_partner: string;
        on_site_bowser: string;
    };
    customStationHints: {
        petron_partner: string;
        on_site_bowser: string;
        other_retail: string;
    };
    customStationRef: RefObject<HTMLInputElement | null>;
    onStationCodeChange: (nextCode: string) => void;
    onCustomStationChange: (nextName: string) => void;
    onCustomStationBlur: () => void;
}) {
    const stationSelectId = `${idPrefix}-station-select`;
    const customStationId = `${idPrefix}-custom-station`;
    const customStationHintId = `${idPrefix}-custom-station-hint`;
    const customStationErrorId = `${idPrefix}-custom-station-error`;
    const showCustomInput =
        fuelSource === 'other_retail' || stationCode === CUSTOM_STATION_VALUE;

    return (
        <>
            {(fuelSource === 'petron_partner' ||
                fuelSource === 'on_site_bowser') && (
                <div className="space-y-1.5">
                    <label
                        htmlFor={stationSelectId}
                        className="block text-xs font-medium text-ink"
                    >
                        {fuelSource === 'petron_partner'
                            ? stationSelectLabel.petron_partner
                            : stationSelectLabel.on_site_bowser}
                    </label>
                    <select
                        id={stationSelectId}
                        name="authorized_station_code"
                        value={stationCode}
                        onChange={(event) =>
                            onStationCodeChange(event.target.value)
                        }
                        aria-invalid="false"
                        className="min-h-11 w-full rounded-md border border-border-control bg-surface px-3 py-2 text-sm text-ink focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:min-h-9"
                    >
                        {presets.map((preset) => (
                            <option key={preset.code} value={preset.code}>
                                {preset.name}
                            </option>
                        ))}
                        <option value={CUSTOM_STATION_VALUE}>
                            {fuelSource === 'petron_partner'
                                ? 'Other branch…'
                                : 'Other bowser…'}
                        </option>
                    </select>
                </div>
            )}

            {showCustomInput && (
                <div className="space-y-1.5">
                    <label
                        htmlFor={customStationId}
                        className="block text-xs font-medium text-ink"
                    >
                        {fuelSource === 'petron_partner'
                            ? 'Branch name'
                            : fuelSource === 'on_site_bowser'
                              ? 'Bowser or yard location'
                              : 'Station or area (optional)'}
                        {fuelSource !== 'other_retail' && (
                            <span
                                aria-hidden="true"
                                className="ml-0.5 text-danger"
                            >
                                *
                            </span>
                        )}
                    </label>
                    <p
                        id={customStationHintId}
                        className="text-xs text-ink-soft"
                    >
                        {customStationHints[fuelSource]}
                    </p>
                    <input
                        ref={customStationRef}
                        id={customStationId}
                        name="authorized_station_name"
                        type="text"
                        required={fuelSource !== 'other_retail'}
                        maxLength={255}
                        value={customStationName}
                        onChange={(event) =>
                            onCustomStationChange(event.target.value)
                        }
                        onBlur={onCustomStationBlur}
                        aria-invalid={stationError ? 'true' : 'false'}
                        aria-describedby={
                            stationError
                                ? `${customStationHintId} ${customStationErrorId}`
                                : customStationHintId
                        }
                        className={cn(
                            'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                            stationError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {stationError && (
                        <FieldErrorAlert
                            id={customStationErrorId}
                            message={stationError}
                        />
                    )}
                </div>
            )}
        </>
    );
}

function ExternalPoField({
    idPrefix,
    hint,
    value,
    error,
    inputRef,
    onChange,
    onBlur,
}: {
    idPrefix: string;
    hint: string;
    value: string;
    error: string | null;
    inputRef: RefObject<HTMLInputElement | null>;
    onChange: (next: string) => void;
    onBlur: () => void;
}) {
    const inputId = `${idPrefix}-external-po`;
    const hintId = `${idPrefix}-external-po-hint`;
    const errorId = `${idPrefix}-external-po-error`;

    return (
        <div className="space-y-1.5">
            <label
                htmlFor={inputId}
                className="block text-xs font-medium text-ink"
            >
                External / paper PO # (optional)
            </label>
            <p id={hintId} className="text-xs text-ink-soft">
                {hint}
            </p>
            <input
                ref={inputRef}
                id={inputId}
                name="external_po_number"
                type="text"
                maxLength={64}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                onBlur={onBlur}
                aria-invalid={error ? 'true' : 'false'}
                aria-describedby={error ? `${hintId} ${errorId}` : hintId}
                className={cn(
                    'min-h-11 w-full rounded-md border bg-surface px-3 py-2 font-mono text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                    error
                        ? 'border-danger focus-visible:ring-danger/30'
                        : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                )}
            />
            {error && <FieldErrorAlert id={errorId} message={error} />}
        </div>
    );
}

function DialogReasonField({
    idPrefix,
    name,
    label,
    hint,
    rows = 3,
    value,
    error,
    textareaRef,
    borderTone = 'control',
    onChange,
    onBlur,
}: {
    idPrefix: string;
    name: string;
    label: string;
    hint: string;
    rows?: number;
    value: string;
    error: string | null;
    textareaRef: RefObject<HTMLTextAreaElement | null>;
    borderTone?: 'control' | 'strong';
    onChange: (next: string) => void;
    onBlur: () => void;
}) {
    const textareaId = `${idPrefix}-${name}`;
    const hintId = `${idPrefix}-${name}-hint`;
    const errorId = `${idPrefix}-${name}-error`;

    return (
        <div className="space-y-1.5">
            <label
                htmlFor={textareaId}
                className="block text-xs font-medium text-ink"
            >
                {label}{' '}
                <span aria-hidden="true" className="text-danger">
                    *
                </span>
            </label>
            <p id={hintId} className="text-xs text-ink-soft">
                {hint}
            </p>
            <textarea
                ref={textareaRef}
                id={textareaId}
                name={name}
                required
                rows={rows}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                onBlur={onBlur}
                aria-invalid={error ? 'true' : 'false'}
                aria-describedby={error ? `${hintId} ${errorId}` : hintId}
                className={cn(
                    'w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden',
                    error
                        ? 'border-danger focus-visible:ring-danger/30'
                        : borderTone === 'strong'
                          ? 'border-line-strong focus-visible:border-focus-ring focus-visible:ring-focus-ring/20'
                          : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                )}
            />
            {error && <FieldErrorAlert id={errorId} message={error} />}
        </div>
    );
}

function buildStationPayload(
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

export interface ApproveReleaseFuelDialogProps {
    open: boolean;
    request: FuelRequestViewModel;
    fuelConfig?: FuelConfigViewModel;
    canVerify: boolean;
    busy: boolean;
    serverErrors?: Record<string, string>;
    onClose: () => void;
    onSubmit: (payload: FuelApprovePayload) => void;
}

export function ApproveReleaseFuelDialog(props: ApproveReleaseFuelDialogProps) {
    const resetKey = `${props.open ? 'open' : 'closed'}:${props.request.id}`;

    return <ApproveReleaseFuelDialogInner key={resetKey} {...props} />;
}

function ApproveReleaseFuelDialogInner({
    open,
    request,
    fuelConfig = DEFAULT_FUEL_CONFIG,
    canVerify,
    busy,
    serverErrors,
    onClose,
    onSubmit,
}: ApproveReleaseFuelDialogProps) {
    const initialSource = smartDefaultFuelSource(request);
    const initialPresets = presetsForSource(fuelConfig, initialSource);
    const initialStation = resolveInitialStation(initialSource, initialPresets);

    const [fuelSource, setFuelSource] =
        useState<FuelSourceValue>(initialSource);
    const [stationCode, setStationCode] = useState(initialStation.selectedCode);
    const [customStationName, setCustomStationName] = useState(
        initialStation.customName,
    );
    const [validityHours, setValidityHours] = useState(
        fuelConfig.po_validity.default_hours || 48,
    );
    const [externalPo, setExternalPo] = useState('');
    const [reason, setReason] = useState('');

    const [dirtyFields, setDirtyFields] = useState<Record<string, boolean>>({});
    const [submitted, setSubmitted] = useState(false);
    const [stationError, setStationError] = useState<string | null>(null);
    const [externalPoError, setExternalPoError] = useState<string | null>(null);
    const [reasonError, setReasonError] = useState<string | null>(null);

    const customStationRef = useRef<HTMLInputElement>(null);
    const validityFirstChipRef = useRef<HTMLButtonElement>(null);
    const externalPoRef = useRef<HTMLInputElement>(null);
    const reasonRef = useRef<HTMLTextAreaElement>(null);
    const serverSummaryRef = useRef<HTMLDivElement>(null);
    const baseId = useId();
    const formId = `${baseId}-approve-form`;
    const validityErrorId = `${baseId}-validity-error`;

    const { activeServerError, dismissServerError, unmappedServerErrors } =
        useDialogServerErrors(serverErrors);

    const showsCustomStation =
        fuelSource === 'other_retail' || stationCode === CUSTOM_STATION_VALUE;
    const mappedKeys = [
        ...(showsCustomStation ? ['authorized_station_name'] : []),
        ...(fuelSource === 'petron_partner'
            ? ['po_validity_hours', 'external_po_number']
            : []),
        ...(fuelSource === 'other_retail' ? ['reason'] : []),
    ];
    const unmappedErrors = unmappedServerErrors(mappedKeys);
    const effectiveStationError =
        stationError ?? activeServerError('authorized_station_name');
    const effectiveValidityError = activeServerError('po_validity_hours');
    const effectiveExternalPoError =
        externalPoError ?? activeServerError('external_po_number');
    const effectiveReasonError = reasonError ?? activeServerError('reason');

    useEffect(() => {
        if (!open || !serverErrors) {
            return;
        }

        const hasAny = Object.values(serverErrors).some((msg) => Boolean(msg));

        if (!hasAny) {
            return;
        }

        if (serverSummaryRef.current) {
            serverSummaryRef.current.focus();

            return;
        }

        if (serverErrors.authorized_station_name && customStationRef.current) {
            customStationRef.current.focus();
        } else if (
            serverErrors.po_validity_hours &&
            validityFirstChipRef.current
        ) {
            validityFirstChipRef.current.focus();
        } else if (serverErrors.external_po_number && externalPoRef.current) {
            externalPoRef.current.focus();
        } else if (serverErrors.reason && reasonRef.current) {
            reasonRef.current.focus();
        }
    }, [open, serverErrors]);

    const presets = presetsForSource(fuelConfig, fuelSource);

    const handleSourceChange = (nextSource: FuelSourceValue) => {
        setFuelSource(nextSource);
        const nextPresets = presetsForSource(fuelConfig, nextSource);
        const nextStation = resolveInitialStation(nextSource, nextPresets);
        setStationCode(nextStation.selectedCode);
        setCustomStationName(nextStation.customName);
        setStationError(null);
        setExternalPoError(null);
        setReasonError(null);
        dismissServerError(
            'fuel_source',
            'authorized_station_code',
            'authorized_station_name',
            'po_validity_hours',
            'external_po_number',
            'reason',
        );
    };

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSubmitted(true);

        let firstInvalid: HTMLElement | null = null;

        let nextStationError: string | null = null;

        if (
            (fuelSource === 'petron_partner' ||
                fuelSource === 'on_site_bowser') &&
            stationCode === CUSTOM_STATION_VALUE &&
            customStationName.trim() === ''
        ) {
            nextStationError = customStationRequiredMessage(fuelSource);
            firstInvalid ??= customStationRef.current;
        }

        setStationError(nextStationError);

        let nextExternalPoError: string | null = null;

        if (fuelSource === 'petron_partner') {
            nextExternalPoError = validateExternalPo(externalPo);

            if (nextExternalPoError) {
                firstInvalid ??= externalPoRef.current;
            }
        }

        setExternalPoError(nextExternalPoError);

        let nextReasonError: string | null = null;

        if (fuelSource === 'other_retail' && reason.trim() === '') {
            nextReasonError =
                'Explain why a non-Petron retail station is being used.';
            firstInvalid ??= reasonRef.current;
        }

        setReasonError(nextReasonError);

        if (nextStationError || nextExternalPoError || nextReasonError) {
            firstInvalid?.focus();

            return;
        }

        const payload: FuelApprovePayload = {
            fuel_source: fuelSource,
            ...buildStationPayload(
                fuelSource,
                stationCode,
                customStationName,
                presets,
            ),
        };

        if (fuelSource === 'petron_partner') {
            payload.po_validity_hours = validityHours;
            payload.external_po_number =
                externalPo.trim() !== '' ? externalPo.trim() : null;
        }

        if (reason.trim() !== '') {
            payload.reason = reason.trim();
        }

        onSubmit(payload);
    };

    const confirmLabel = !canVerify
        ? busy
            ? 'Approving…'
            : 'Approve request'
        : fuelSource === 'petron_partner'
          ? busy
              ? 'Issuing PO…'
              : 'Approve & issue PO'
          : busy
            ? 'Releasing…'
            : 'Approve & release';

    return (
        <StandardDialog
            open={open}
            onClose={onClose}
            size="sm"
            title={
                canVerify ? 'Approve & release fuel' : 'Approve fuel request'
            }
            confirmLabel={confirmLabel}
            cancelLabel="Cancel"
            formId={formId}
            busy={busy}
        >
            <form
                id={formId}
                onSubmit={handleSubmit}
                className="space-y-4"
                noValidate
            >
                <ServerErrorSummary
                    errors={unmappedErrors}
                    summaryRef={serverSummaryRef}
                />

                <div className="rounded-lg border border-line bg-surface-subtle/60 px-3 py-2.5 text-xs">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-ink">
                            {assetTitle(request)}
                        </span>
                        <span className="font-mono text-ink-soft">
                            {request.reference}
                        </span>
                    </div>
                    <p className="mt-1 text-ink tabular-nums">
                        {formatLitres(request.quantity_litres)}{' '}
                        {humanize(request.fuel_type || 'fuel').toLowerCase()} ·{' '}
                        {request.requester.name}
                    </p>
                    {request.purpose && (
                        <p className="mt-1 text-ink-soft">{request.purpose}</p>
                    )}
                </div>

                <FuelSourceRadioGroup
                    idPrefix={baseId}
                    name="fuel_source"
                    value={fuelSource}
                    fuelConfig={fuelConfig}
                    onChange={handleSourceChange}
                />

                <StationAuthorizationFields
                    idPrefix={baseId}
                    fuelSource={fuelSource}
                    presets={presets}
                    stationCode={stationCode}
                    customStationName={customStationName}
                    stationError={effectiveStationError}
                    stationSelectLabel={{
                        petron_partner: 'Authorized Petron branch',
                        on_site_bowser: 'Authorized bowser / yard',
                    }}
                    customStationHints={{
                        petron_partner:
                            'Enter the exact Petron branch printed on the charge slip.',
                        on_site_bowser:
                            'Identify which yard tank or project bowser will dispense.',
                        other_retail:
                            'Optional station name or highway area if known.',
                    }}
                    customStationRef={customStationRef}
                    onStationCodeChange={(nextCode) => {
                        setStationCode(nextCode);
                        dismissServerError(
                            'authorized_station_code',
                            'authorized_station_name',
                        );

                        if (nextCode !== CUSTOM_STATION_VALUE) {
                            setStationError(null);
                        }
                    }}
                    onCustomStationChange={(next) => {
                        setCustomStationName(next);
                        setDirtyFields((prev) => ({
                            ...prev,
                            customStation: true,
                        }));
                        dismissServerError('authorized_station_name');

                        if (next.trim() !== '') {
                            setStationError(null);
                        }
                    }}
                    onCustomStationBlur={() => {
                        if (
                            fuelSource !== 'other_retail' &&
                            (dirtyFields.customStation || submitted) &&
                            customStationName.trim() === ''
                        ) {
                            setStationError(
                                customStationRequiredMessage(fuelSource),
                            );
                        }
                    }}
                />

                {fuelSource === 'petron_partner' && (
                    <>
                        <p className="rounded-md border border-line bg-surface-subtle/40 px-3 py-2 text-xs text-ink-soft">
                            {canVerify
                                ? 'PO number (FPO-YYYY-NNNN) generated automatically on release.'
                                : 'PO number (FPO-YYYY-NNNN) will be generated when verified.'}
                        </p>

                        <PoValidityChips
                            value={validityHours}
                            fuelConfig={fuelConfig}
                            error={effectiveValidityError}
                            errorId={validityErrorId}
                            firstChipRef={validityFirstChipRef}
                            onChange={(hours) => {
                                if (hours !== null) {
                                    setValidityHours(hours);
                                }

                                dismissServerError('po_validity_hours');
                            }}
                        />

                        <ExternalPoField
                            idPrefix={baseId}
                            hint="Optional accounting or paper PO booklet number (e.g. PO-2026-0142)."
                            value={externalPo}
                            error={effectiveExternalPoError}
                            inputRef={externalPoRef}
                            onChange={(next) => {
                                setExternalPo(next);
                                setDirtyFields((prev) => ({
                                    ...prev,
                                    externalPo: true,
                                }));
                                dismissServerError('external_po_number');

                                if (validateExternalPo(next) === null) {
                                    setExternalPoError(null);
                                }
                            }}
                            onBlur={() => {
                                if (dirtyFields.externalPo || submitted) {
                                    setExternalPoError(
                                        validateExternalPo(externalPo),
                                    );
                                }
                            }}
                        />
                    </>
                )}

                {fuelSource === 'other_retail' && (
                    <DialogReasonField
                        idPrefix={baseId}
                        name="reason"
                        label="Justification"
                        hint="Explain why Petron PO or an on-site bowser cannot be used for this refuel."
                        value={reason}
                        error={effectiveReasonError}
                        textareaRef={reasonRef}
                        onChange={(next) => {
                            setReason(next);
                            setDirtyFields((prev) => ({
                                ...prev,
                                reason: true,
                            }));
                            dismissServerError('reason');

                            if (next.trim() !== '') {
                                setReasonError(null);
                            }
                        }}
                        onBlur={() => {
                            if (
                                (dirtyFields.reason || submitted) &&
                                reason.trim() === ''
                            ) {
                                setReasonError(
                                    'Explain why a non-Petron retail station is being used.',
                                );
                            }
                        }}
                    />
                )}
            </form>
        </StandardDialog>
    );
}

export interface ExtendFuelPoDialogProps {
    open: boolean;
    request: FuelRequestViewModel;
    fuelConfig?: FuelConfigViewModel;
    busy: boolean;
    serverErrors?: Record<string, string>;
    onClose: () => void;
    onSubmit: (payload: FuelExtendPoPayload) => void;
}

export function ExtendFuelPoDialog(props: ExtendFuelPoDialogProps) {
    const resetKey = `${props.open ? 'open' : 'closed'}:${props.request.id}:${props.request.po_expires_at ?? ''}`;

    return <ExtendFuelPoDialogInner key={resetKey} {...props} />;
}

function ExtendFuelPoDialogInner({
    open,
    request,
    fuelConfig = DEFAULT_FUEL_CONFIG,
    busy,
    serverErrors,
    onClose,
    onSubmit,
}: ExtendFuelPoDialogProps) {
    const initialExternalPo = (request.external_po_number ?? '').trim();
    const [validityHours, setValidityHours] = useState<number | null>(
        request.is_po_expired
            ? fuelConfig.po_validity.default_hours || 48
            : null,
    );
    const [externalPo, setExternalPo] = useState(
        request.external_po_number ?? '',
    );
    const [reason, setReason] = useState('');
    const [dirtyFields, setDirtyFields] = useState<Record<string, boolean>>({});
    const [submitted, setSubmitted] = useState(false);
    const [validityError, setValidityError] = useState<string | null>(null);
    const [externalPoError, setExternalPoError] = useState<string | null>(null);
    const [reasonError, setReasonError] = useState<string | null>(null);

    const validityFirstChipRef = useRef<HTMLButtonElement>(null);
    const externalPoRef = useRef<HTMLInputElement>(null);
    const reasonRef = useRef<HTMLTextAreaElement>(null);
    const serverSummaryRef = useRef<HTMLDivElement>(null);
    const baseId = useId();
    const formId = `${baseId}-extend-form`;
    const validityErrorId = `${baseId}-validity-error`;

    const { activeServerError, dismissServerError, unmappedServerErrors } =
        useDialogServerErrors(serverErrors);

    const mappedKeys = ['po_validity_hours', 'external_po_number', 'reason'];
    const unmappedErrors = unmappedServerErrors(mappedKeys);
    const effectiveValidityError =
        validityError ?? activeServerError('po_validity_hours');
    const effectiveExternalPoError =
        externalPoError ?? activeServerError('external_po_number');
    const effectiveReasonError = reasonError ?? activeServerError('reason');

    useEffect(() => {
        if (!open || !serverErrors) {
            return;
        }

        const hasAny = Object.values(serverErrors).some((msg) => Boolean(msg));

        if (!hasAny) {
            return;
        }

        if (serverSummaryRef.current) {
            serverSummaryRef.current.focus();

            return;
        }

        if (serverErrors.po_validity_hours && validityFirstChipRef.current) {
            validityFirstChipRef.current.focus();
        } else if (serverErrors.external_po_number && externalPoRef.current) {
            externalPoRef.current.focus();
        } else if (serverErrors.reason && reasonRef.current) {
            reasonRef.current.focus();
        }
    }, [open, serverErrors]);

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSubmitted(true);

        const externalPoChanged = externalPo.trim() !== initialExternalPo;
        const nextValidityError =
            validityHours === null && !externalPoChanged
                ? 'Choose a new validity window or update the external PO number.'
                : null;
        const nextExternalPoError = validateExternalPo(externalPo);
        const nextReasonError =
            reason.trim() === ''
                ? 'Add a reason for extending or updating this PO.'
                : null;

        setValidityError(nextValidityError);
        setExternalPoError(nextExternalPoError);
        setReasonError(nextReasonError);

        if (nextValidityError) {
            validityFirstChipRef.current?.focus();

            return;
        }

        if (nextExternalPoError) {
            externalPoRef.current?.focus();

            return;
        }

        if (nextReasonError) {
            reasonRef.current?.focus();

            return;
        }

        const payload: FuelExtendPoPayload = {
            external_po_number:
                externalPo.trim() !== '' ? externalPo.trim() : null,
            reason: reason.trim(),
        };

        if (validityHours !== null) {
            payload.po_validity_hours = validityHours;
        }

        onSubmit(payload);
    };

    return (
        <StandardDialog
            open={open}
            onClose={onClose}
            size="sm"
            title={`Extend PO ${request.po_number ?? request.reference}`}
            consequence={
                request.po_expires_at
                    ? `${request.is_po_expired ? 'Expired' : 'Currently valid until'} ${formatWhen(request.po_expires_at)} · keeps the same PO number.`
                    : 'Extends validity while keeping the same PO number.'
            }
            confirmLabel={busy ? 'Updating PO…' : 'Update PO'}
            cancelLabel="Cancel"
            formId={formId}
            busy={busy}
        >
            <form
                id={formId}
                onSubmit={handleSubmit}
                className="space-y-4"
                noValidate
            >
                <ServerErrorSummary
                    errors={unmappedErrors}
                    summaryRef={serverSummaryRef}
                />

                <PoValidityChips
                    value={validityHours}
                    fuelConfig={fuelConfig}
                    allowKeepCurrent
                    error={effectiveValidityError}
                    errorId={validityErrorId}
                    firstChipRef={validityFirstChipRef}
                    onChange={(nextHours) => {
                        setValidityHours(nextHours);
                        dismissServerError('po_validity_hours');

                        if (
                            nextHours !== null ||
                            externalPo.trim() !== initialExternalPo
                        ) {
                            setValidityError(null);
                        }
                    }}
                />

                <ExternalPoField
                    idPrefix={baseId}
                    hint="Update or add the accounting paper PO reference if issued."
                    value={externalPo}
                    error={effectiveExternalPoError}
                    inputRef={externalPoRef}
                    onChange={(next) => {
                        setExternalPo(next);
                        setDirtyFields((prev) => ({
                            ...prev,
                            externalPo: true,
                        }));
                        dismissServerError('external_po_number');

                        if (
                            validityHours !== null ||
                            next.trim() !== initialExternalPo
                        ) {
                            setValidityError(null);
                        }

                        if (validateExternalPo(next) === null) {
                            setExternalPoError(null);
                        }
                    }}
                    onBlur={() => {
                        if (dirtyFields.externalPo || submitted) {
                            setExternalPoError(validateExternalPo(externalPo));
                        }
                    }}
                />

                <DialogReasonField
                    idPrefix={baseId}
                    name="reason"
                    label="Reason"
                    hint="Recorded in the audit trail for this PO update."
                    value={reason}
                    error={effectiveReasonError}
                    textareaRef={reasonRef}
                    onChange={(next) => {
                        setReason(next);
                        setDirtyFields((prev) => ({ ...prev, reason: true }));
                        dismissServerError('reason');

                        if (next.trim() !== '') {
                            setReasonError(null);
                        }
                    }}
                    onBlur={() => {
                        if (
                            (dirtyFields.reason || submitted) &&
                            reason.trim() === ''
                        ) {
                            setReasonError(
                                'Add a reason for extending or updating this PO.',
                            );
                        }
                    }}
                />
            </form>
        </StandardDialog>
    );
}

export interface ReissueFuelPoDialogProps {
    open: boolean;
    request: FuelRequestViewModel;
    fuelConfig?: FuelConfigViewModel;
    busy: boolean;
    serverErrors?: Record<string, string>;
    onClose: () => void;
    onSubmit: (payload: FuelReissuePayload) => void;
}

export function ReissueFuelPoDialog(props: ReissueFuelPoDialogProps) {
    const resetKey = `${props.open ? 'open' : 'closed'}:${props.request.id}`;

    return <ReissueFuelPoDialogInner key={resetKey} {...props} />;
}

function ReissueFuelPoDialogInner({
    open,
    request,
    fuelConfig = DEFAULT_FUEL_CONFIG,
    busy,
    serverErrors,
    onClose,
    onSubmit,
}: ReissueFuelPoDialogProps) {
    const initialSource: FuelSourceValue =
        request.fuel_source?.value ?? smartDefaultFuelSource(request);
    const initialPresets = presetsForSource(fuelConfig, initialSource);
    const initialStation = resolveInitialStation(
        initialSource,
        initialPresets,
        request.authorized_station_code,
        request.authorized_station_name,
    );

    const [fuelSource, setFuelSource] =
        useState<FuelSourceValue>(initialSource);
    const [stationCode, setStationCode] = useState(initialStation.selectedCode);
    const [customStationName, setCustomStationName] = useState(
        initialStation.customName,
    );
    const [validityHours, setValidityHours] = useState(
        fuelConfig.po_validity.default_hours || 48,
    );
    const [externalPo, setExternalPo] = useState(
        request.external_po_number ?? '',
    );
    const [reason, setReason] = useState('');
    const [decisionReason, setDecisionReason] = useState('');

    const [dirtyFields, setDirtyFields] = useState<Record<string, boolean>>({});
    const [submitted, setSubmitted] = useState(false);
    const [stationError, setStationError] = useState<string | null>(null);
    const [externalPoError, setExternalPoError] = useState<string | null>(null);
    const [reasonError, setReasonError] = useState<string | null>(null);
    const [decisionReasonError, setDecisionReasonError] = useState<
        string | null
    >(null);

    const customStationRef = useRef<HTMLInputElement>(null);
    const validityFirstChipRef = useRef<HTMLButtonElement>(null);
    const externalPoRef = useRef<HTMLInputElement>(null);
    const reasonRef = useRef<HTMLTextAreaElement>(null);
    const decisionReasonRef = useRef<HTMLTextAreaElement>(null);
    const serverSummaryRef = useRef<HTMLDivElement>(null);
    const baseId = useId();
    const formId = `${baseId}-reissue-form`;
    const validityErrorId = `${baseId}-reissue-validity-error`;

    const { activeServerError, dismissServerError, unmappedServerErrors } =
        useDialogServerErrors(serverErrors);

    const showsCustomStation =
        fuelSource === 'other_retail' || stationCode === CUSTOM_STATION_VALUE;
    const mappedKeys = [
        ...(showsCustomStation ? ['authorized_station_name'] : []),
        ...(fuelSource === 'petron_partner'
            ? ['po_validity_hours', 'external_po_number']
            : []),
        'reason',
        ...(fuelSource === 'other_retail' ? ['decision_reason'] : []),
    ];
    const unmappedErrors = unmappedServerErrors(mappedKeys);
    const effectiveStationError =
        stationError ?? activeServerError('authorized_station_name');
    const effectiveValidityError = activeServerError('po_validity_hours');
    const effectiveExternalPoError =
        externalPoError ?? activeServerError('external_po_number');
    const effectiveReasonError = reasonError ?? activeServerError('reason');
    const effectiveDecisionReasonError =
        decisionReasonError ?? activeServerError('decision_reason');

    useEffect(() => {
        if (!open || !serverErrors) {
            return;
        }

        const hasAny = Object.values(serverErrors).some((msg) => Boolean(msg));

        if (!hasAny) {
            return;
        }

        if (serverSummaryRef.current) {
            serverSummaryRef.current.focus();

            return;
        }

        if (serverErrors.authorized_station_name && customStationRef.current) {
            customStationRef.current.focus();
        } else if (
            serverErrors.po_validity_hours &&
            validityFirstChipRef.current
        ) {
            validityFirstChipRef.current.focus();
        } else if (serverErrors.external_po_number && externalPoRef.current) {
            externalPoRef.current.focus();
        } else if (serverErrors.reason && reasonRef.current) {
            reasonRef.current.focus();
        } else if (serverErrors.decision_reason && decisionReasonRef.current) {
            decisionReasonRef.current.focus();
        }
    }, [open, serverErrors]);

    const presets = presetsForSource(fuelConfig, fuelSource);

    const handleSourceChange = (nextSource: FuelSourceValue) => {
        setFuelSource(nextSource);
        const nextPresets = presetsForSource(fuelConfig, nextSource);
        const keepExisting = nextSource === request.fuel_source?.value;
        const nextStation = resolveInitialStation(
            nextSource,
            nextPresets,
            keepExisting ? request.authorized_station_code : null,
            keepExisting ? request.authorized_station_name : null,
        );
        setStationCode(nextStation.selectedCode);
        setCustomStationName(nextStation.customName);
        setStationError(null);
        setExternalPoError(null);
        setDecisionReasonError(null);
        dismissServerError(
            'fuel_source',
            'authorized_station_code',
            'authorized_station_name',
            'po_validity_hours',
            'external_po_number',
            'decision_reason',
        );
    };

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSubmitted(true);

        let firstInvalid: HTMLElement | null = null;

        let nextStationError: string | null = null;

        if (
            (fuelSource === 'petron_partner' ||
                fuelSource === 'on_site_bowser') &&
            stationCode === CUSTOM_STATION_VALUE &&
            customStationName.trim() === ''
        ) {
            nextStationError = customStationRequiredMessage(fuelSource);
            firstInvalid ??= customStationRef.current;
        }

        setStationError(nextStationError);

        let nextExternalPoError: string | null = null;

        if (fuelSource === 'petron_partner') {
            nextExternalPoError = validateExternalPo(externalPo);

            if (nextExternalPoError) {
                firstInvalid ??= externalPoRef.current;
            }
        }

        setExternalPoError(nextExternalPoError);

        let nextReasonError: string | null = null;

        if (reason.trim() === '') {
            nextReasonError = 'Add a reason for voiding and reissuing.';
            firstInvalid ??= reasonRef.current;
        }

        setReasonError(nextReasonError);

        let nextDecisionReasonError: string | null = null;

        if (fuelSource === 'other_retail' && decisionReason.trim() === '') {
            nextDecisionReasonError =
                'Explain why a non-Petron retail station is required.';
            firstInvalid ??= decisionReasonRef.current;
        }

        setDecisionReasonError(nextDecisionReasonError);

        if (
            nextStationError ||
            nextExternalPoError ||
            nextReasonError ||
            nextDecisionReasonError
        ) {
            firstInvalid?.focus();

            return;
        }

        const payload: FuelReissuePayload = {
            fuel_source: fuelSource,
            reason: reason.trim(),
            ...buildStationPayload(
                fuelSource,
                stationCode,
                customStationName,
                presets,
            ),
        };

        if (fuelSource === 'other_retail') {
            payload.decision_reason = decisionReason.trim();
        }

        if (fuelSource === 'petron_partner') {
            payload.po_validity_hours = validityHours;
            payload.external_po_number =
                externalPo.trim() !== '' ? externalPo.trim() : null;
        }

        onSubmit(payload);
    };

    const currentIdentifier = request.po_number ?? request.reference;

    return (
        <StandardDialog
            open={open}
            onClose={onClose}
            size="sm"
            title="Reissue / change station"
            confirmLabel={
                busy
                    ? 'Reissuing…'
                    : fuelSource === 'petron_partner'
                      ? 'Void & issue new PO'
                      : 'Void & reissue'
            }
            cancelLabel="Cancel"
            formId={formId}
            busy={busy}
        >
            <form
                id={formId}
                onSubmit={handleSubmit}
                className="space-y-4"
                noValidate
            >
                <ServerErrorSummary
                    errors={unmappedErrors}
                    summaryRef={serverSummaryRef}
                />

                <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft/30 px-3 py-2.5 text-xs text-ink">
                    <AlertTriangle
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-strong"
                        aria-hidden="true"
                    />
                    <p>
                        <span className="font-mono font-semibold">
                            {currentIdentifier}
                        </span>{' '}
                        will be permanently voided (Cancelled) and replaced with
                        a new released authorization for{' '}
                        {request.requester.name}.
                    </p>
                </div>

                <FuelSourceRadioGroup
                    idPrefix={baseId}
                    name="reissue_fuel_source"
                    value={fuelSource}
                    fuelConfig={fuelConfig}
                    onChange={handleSourceChange}
                />

                <StationAuthorizationFields
                    idPrefix={baseId}
                    fuelSource={fuelSource}
                    presets={presets}
                    stationCode={stationCode}
                    customStationName={customStationName}
                    stationError={effectiveStationError}
                    stationSelectLabel={{
                        petron_partner: 'New Petron branch',
                        on_site_bowser: 'New bowser / yard',
                    }}
                    customStationHints={{
                        petron_partner:
                            'Enter the replacement Petron branch name.',
                        on_site_bowser: 'Specify the yard tank or site bowser.',
                        other_retail:
                            'Optional retail station or corridor hint.',
                    }}
                    customStationRef={customStationRef}
                    onStationCodeChange={(nextCode) => {
                        setStationCode(nextCode);
                        dismissServerError(
                            'authorized_station_code',
                            'authorized_station_name',
                        );

                        if (nextCode !== CUSTOM_STATION_VALUE) {
                            setStationError(null);
                        }
                    }}
                    onCustomStationChange={(next) => {
                        setCustomStationName(next);
                        setDirtyFields((prev) => ({
                            ...prev,
                            customStation: true,
                        }));
                        dismissServerError('authorized_station_name');

                        if (next.trim() !== '') {
                            setStationError(null);
                        }
                    }}
                    onCustomStationBlur={() => {
                        if (
                            fuelSource !== 'other_retail' &&
                            (dirtyFields.customStation || submitted) &&
                            customStationName.trim() === ''
                        ) {
                            setStationError(
                                customStationRequiredMessage(fuelSource),
                            );
                        }
                    }}
                />

                {fuelSource === 'petron_partner' && (
                    <>
                        <PoValidityChips
                            value={validityHours}
                            fuelConfig={fuelConfig}
                            error={effectiveValidityError}
                            errorId={validityErrorId}
                            firstChipRef={validityFirstChipRef}
                            onChange={(hours) => {
                                if (hours !== null) {
                                    setValidityHours(hours);
                                }

                                dismissServerError('po_validity_hours');
                            }}
                        />

                        <ExternalPoField
                            idPrefix={baseId}
                            hint="Optional accounting reference for the replacement PO."
                            value={externalPo}
                            error={effectiveExternalPoError}
                            inputRef={externalPoRef}
                            onChange={(next) => {
                                setExternalPo(next);
                                setDirtyFields((prev) => ({
                                    ...prev,
                                    externalPo: true,
                                }));
                                dismissServerError('external_po_number');

                                if (validateExternalPo(next) === null) {
                                    setExternalPoError(null);
                                }
                            }}
                            onBlur={() => {
                                if (dirtyFields.externalPo || submitted) {
                                    setExternalPoError(
                                        validateExternalPo(externalPo),
                                    );
                                }
                            }}
                        />
                    </>
                )}

                <DialogReasonField
                    idPrefix={baseId}
                    name="reason"
                    label="Reason for reissue"
                    hint={`Explain why ${currentIdentifier} is being voided and replaced.`}
                    rows={2}
                    value={reason}
                    error={effectiveReasonError}
                    textareaRef={reasonRef}
                    onChange={(next) => {
                        setReason(next);
                        setDirtyFields((prev) => ({ ...prev, reason: true }));
                        dismissServerError('reason');

                        if (next.trim() !== '') {
                            setReasonError(null);
                        }
                    }}
                    onBlur={() => {
                        if (
                            (dirtyFields.reason || submitted) &&
                            reason.trim() === ''
                        ) {
                            setReasonError(
                                'Add a reason for voiding and reissuing.',
                            );
                        }
                    }}
                />

                {fuelSource === 'other_retail' && (
                    <DialogReasonField
                        idPrefix={baseId}
                        name="decision_reason"
                        label="Non-Petron retail justification"
                        hint="Explain why a non-partner retail station is authorized on the replacement request."
                        rows={2}
                        value={decisionReason}
                        error={effectiveDecisionReasonError}
                        textareaRef={decisionReasonRef}
                        onChange={(next) => {
                            setDecisionReason(next);
                            setDirtyFields((prev) => ({
                                ...prev,
                                decisionReason: true,
                            }));
                            dismissServerError('decision_reason');

                            if (next.trim() !== '') {
                                setDecisionReasonError(null);
                            }
                        }}
                        onBlur={() => {
                            if (
                                (dirtyFields.decisionReason || submitted) &&
                                decisionReason.trim() === ''
                            ) {
                                setDecisionReasonError(
                                    'Explain why a non-Petron retail station is required.',
                                );
                            }
                        }}
                    />
                )}
            </form>
        </StandardDialog>
    );
}

export interface CancelFuelRequestDialogProps {
    open: boolean;
    request: FuelRequestViewModel;
    busy: boolean;
    serverErrors?: Record<string, string>;
    onClose: () => void;
    onSubmit: (reason: string) => void;
}

export function CancelFuelRequestDialog(props: CancelFuelRequestDialogProps) {
    const resetKey = `${props.open ? 'open' : 'closed'}:${props.request.id}`;

    return <CancelFuelRequestDialogInner key={resetKey} {...props} />;
}

function CancelFuelRequestDialogInner({
    open,
    request,
    busy,
    serverErrors,
    onClose,
    onSubmit,
}: CancelFuelRequestDialogProps) {
    const [reason, setReason] = useState('');
    const [dirty, setDirty] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const reasonRef = useRef<HTMLTextAreaElement>(null);
    const serverSummaryRef = useRef<HTMLDivElement>(null);
    const baseId = useId();
    const formId = `${baseId}-cancel-form`;
    const fuelTypeLabel = humanize(request.fuel_type || 'fuel').toLowerCase();

    const { activeServerError, dismissServerError, unmappedServerErrors } =
        useDialogServerErrors(serverErrors);
    const unmappedErrors = unmappedServerErrors(['reason']);
    const effectiveError = error ?? activeServerError('reason');

    useEffect(() => {
        if (!open || !serverErrors) {
            return;
        }

        const hasAny = Object.values(serverErrors).some((msg) => Boolean(msg));

        if (!hasAny) {
            return;
        }

        if (serverSummaryRef.current) {
            serverSummaryRef.current.focus();

            return;
        }

        if (serverErrors.reason && reasonRef.current) {
            reasonRef.current.focus();
        }
    }, [open, serverErrors]);

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSubmitted(true);
        const trimmed = reason.trim();

        if (trimmed === '') {
            setError('Add a reason for cancelling this fuel authorization.');
            reasonRef.current?.focus();

            return;
        }

        setError(null);
        onSubmit(trimmed);
    };

    return (
        <DestructiveDialog
            open={open}
            onClose={onClose}
            size="sm"
            title={
                request.po_number
                    ? `Cancel PO ${request.po_number}?`
                    : `Cancel ${request.reference}?`
            }
            consequence={`${request.asset?.code ?? 'General request'} · ${formatLitres(request.quantity_litres)} ${fuelTypeLabel} · ${request.requester.name}`}
            safeLabel="Keep active"
            confirmLabel={busy ? 'Cancelling…' : 'Cancel authorization'}
            formId={formId}
            busy={busy}
        >
            <form
                id={formId}
                onSubmit={handleSubmit}
                className="space-y-4"
                noValidate
            >
                <ServerErrorSummary
                    errors={unmappedErrors}
                    summaryRef={serverSummaryRef}
                />

                <div className="space-y-1 rounded-lg border border-danger/30 bg-danger-soft/20 px-3 py-2.5 text-xs text-ink">
                    <p className="font-semibold text-danger-strong">
                        This will
                    </p>
                    <ul className="list-disc space-y-0.5 pl-4 text-ink">
                        {request.po_number && (
                            <li>
                                Void PO{' '}
                                <span className="font-mono font-semibold">
                                    {request.po_number}
                                </span>{' '}
                                (retained for audit and reconciliation)
                            </li>
                        )}
                        <li>
                            Notify {request.requester.name} with this reason
                        </li>
                        <li>
                            Move {request.reference} to Cancelled so it cannot
                            be logged
                        </li>
                    </ul>
                </div>

                <DialogReasonField
                    idPrefix={baseId}
                    name="reason"
                    label="Reason"
                    hint="Explain why this fuel authorization is being cancelled."
                    value={reason}
                    error={effectiveError}
                    textareaRef={reasonRef}
                    borderTone="strong"
                    onChange={(next) => {
                        setReason(next);
                        setDirty(true);
                        dismissServerError('reason');

                        if (next.trim() !== '') {
                            setError(null);
                        }
                    }}
                    onBlur={() => {
                        if ((dirty || submitted) && reason.trim() === '') {
                            setError(
                                'Add a reason for cancelling this fuel authorization.',
                            );
                        }
                    }}
                />
            </form>
        </DestructiveDialog>
    );
}

function validatePositiveQuantity(value: string): string | null {
    const trimmed = value.trim();

    if (trimmed === '') {
        return 'Enter the actual fuel quantity dispensed in litres.';
    }

    const numeric = Number(trimmed);

    if (!Number.isFinite(numeric) || numeric <= 0) {
        return 'Fuel quantity must be greater than zero.';
    }

    if (numeric > 100000) {
        return 'Fuel quantity must not exceed 100,000 L.';
    }

    return null;
}

function validateOptionalMeter(
    value: string,
    isHourMeter: boolean,
): string | null {
    const trimmed = value.trim();

    if (trimmed === '') {
        return null;
    }

    const numeric = Number(trimmed);

    if (!Number.isFinite(numeric) || numeric < 0) {
        return isHourMeter
            ? 'Engine hours must be zero or higher.'
            : 'Odometer reading must be zero or higher.';
    }

    if (!isHourMeter && !Number.isInteger(numeric)) {
        return 'Enter whole kilometres for the odometer reading.';
    }

    return null;
}

function validateOptionalCost(value: string): string | null {
    const trimmed = value.trim();

    if (trimmed === '') {
        return null;
    }

    const numeric = Number(trimmed);

    if (!Number.isFinite(numeric) || numeric < 0) {
        return 'Total cost must be zero or higher.';
    }

    return null;
}

function validateOptionalDispensedAt(value: string): string | null {
    const trimmed = value.trim();

    if (trimmed === '') {
        return null;
    }

    const parsed = new Date(trimmed);

    if (Number.isNaN(parsed.getTime())) {
        return 'Enter a valid date and time.';
    }

    return null;
}

export interface RecordProxyFuelLogDialogProps {
    open: boolean;
    request: FuelRequestViewModel;
    busy: boolean;
    serverErrors?: Record<string, string>;
    onClose: () => void;
    onSubmit: (payload: FuelProxyLogPayload) => void;
}

export function RecordProxyFuelLogDialog(props: RecordProxyFuelLogDialogProps) {
    const resetKey = `${props.open ? 'open' : 'closed'}:${props.request.id}`;

    return <RecordProxyFuelLogDialogInner key={resetKey} {...props} />;
}

function RecordProxyFuelLogDialogInner({
    open,
    request,
    busy,
    serverErrors,
    onClose,
    onSubmit,
}: RecordProxyFuelLogDialogProps) {
    const isAuthorizedBowser = request.fuel_source?.value === 'on_site_bowser';
    const isPetronPartner = request.fuel_source?.value === 'petron_partner';
    const meterType = request.asset?.meter_type ?? null;
    const isHourMeter =
        meterType === 'hour_meter' || meterType === 'engine_hours';

    const [proxyReason, setProxyReason] = useState('');
    const [quantityLitres, setQuantityLitres] = useState('');
    const [meterValue, setMeterValue] = useState('');
    const [totalCost, setTotalCost] = useState('');
    const [fuelStation, setFuelStation] = useState(
        request.authorized_station_name ?? '',
    );
    const [dispensedAt, setDispensedAt] = useState('');
    const [receiptNumber, setReceiptNumber] = useState('');
    const [receiptFile, setReceiptFile] = useState<File | null>(null);
    const [noReceiptReason, setNoReceiptReason] = useState<
        FuelNoReceiptReasonValue | ''
    >(isAuthorizedBowser ? 'on_site_bowser' : '');
    const [noReceiptNote, setNoReceiptNote] = useState('');
    const [remarks, setRemarks] = useState('');

    const [dirtyFields, setDirtyFields] = useState<Record<string, boolean>>({});
    const [submitted, setSubmitted] = useState(false);

    const [proxyReasonError, setProxyReasonError] = useState<string | null>(
        null,
    );
    const [quantityError, setQuantityError] = useState<string | null>(null);
    const [meterError, setMeterError] = useState<string | null>(null);
    const [totalCostError, setTotalCostError] = useState<string | null>(null);
    const [dispensedAtError, setDispensedAtError] = useState<string | null>(
        null,
    );
    const [evidenceError, setEvidenceError] = useState<string | null>(null);
    const [noReceiptNoteError, setNoReceiptNoteError] = useState<string | null>(
        null,
    );

    const proxyReasonRef = useRef<HTMLTextAreaElement>(null);
    const quantityRef = useRef<HTMLInputElement>(null);
    const meterRef = useRef<HTMLInputElement>(null);
    const totalCostRef = useRef<HTMLInputElement>(null);
    const fuelStationRef = useRef<HTMLInputElement>(null);
    const dispensedAtRef = useRef<HTMLInputElement>(null);
    const receiptNumberRef = useRef<HTMLInputElement>(null);
    const receiptInputRef = useRef<HTMLInputElement>(null);
    const noReceiptReasonRef = useRef<HTMLSelectElement>(null);
    const noReceiptNoteRef = useRef<HTMLTextAreaElement>(null);
    const remarksRef = useRef<HTMLTextAreaElement>(null);
    const serverSummaryRef = useRef<HTMLDivElement>(null);

    const baseId = useId();
    const formId = `${baseId}-proxy-log-form`;
    const proxyReasonId = `${baseId}-proxy-reason`;
    const proxyReasonHintId = `${baseId}-proxy-reason-hint`;
    const proxyReasonErrorId = `${baseId}-proxy-reason-error`;
    const quantityId = `${baseId}-quantity`;
    const quantityHintId = `${baseId}-quantity-hint`;
    const quantityErrorId = `${baseId}-quantity-error`;
    const meterId = `${baseId}-meter`;
    const meterHintId = `${baseId}-meter-hint`;
    const meterErrorId = `${baseId}-meter-error`;
    const totalCostId = `${baseId}-total-cost`;
    const totalCostHintId = `${baseId}-total-cost-hint`;
    const totalCostErrorId = `${baseId}-total-cost-error`;
    const stationId = `${baseId}-fuel-station`;
    const stationHintId = `${baseId}-fuel-station-hint`;
    const stationErrorId = `${baseId}-fuel-station-error`;
    const dispensedAtId = `${baseId}-dispensed-at`;
    const dispensedAtHintId = `${baseId}-dispensed-at-hint`;
    const dispensedAtErrorId = `${baseId}-dispensed-at-error`;
    const receiptNumberId = `${baseId}-receipt-number`;
    const receiptNumberHintId = `${baseId}-receipt-number-hint`;
    const receiptNumberErrorId = `${baseId}-receipt-number-error`;
    const receiptFileId = `${baseId}-receipt-file`;
    const receiptFileHintId = `${baseId}-receipt-file-hint`;
    const receiptFileErrorId = `${baseId}-receipt-file-error`;
    const noReceiptReasonId = `${baseId}-no-receipt-reason`;
    const noReceiptReasonHintId = `${baseId}-no-receipt-reason-hint`;
    const noReceiptReasonErrorId = `${baseId}-no-receipt-reason-error`;
    const noReceiptNoteId = `${baseId}-no-receipt-note`;
    const noReceiptNoteHintId = `${baseId}-no-receipt-note-hint`;
    const noReceiptNoteErrorId = `${baseId}-no-receipt-note-error`;
    const remarksId = `${baseId}-remarks`;
    const remarksHintId = `${baseId}-remarks-hint`;
    const remarksErrorId = `${baseId}-remarks-error`;

    const { activeServerError, dismissServerError, unmappedServerErrors } =
        useDialogServerErrors(serverErrors);

    const meterKey = isHourMeter ? 'hour_meter' : 'odometer_km';
    const mappedKeys = [
        'proxy_reason',
        'quantity_litres',
        ...(meterType ? [meterKey] : []),
        'total_cost',
        'fuel_station',
        'dispensed_at',
        'receipt_number',
        'receipt',
        ...(!receiptFile ? ['no_receipt_reason'] : []),
        ...(!receiptFile && noReceiptReason === 'other'
            ? ['no_receipt_note']
            : []),
        'remarks',
    ];
    const unmappedErrors = unmappedServerErrors(mappedKeys);

    const effectiveProxyReasonError =
        proxyReasonError ?? activeServerError('proxy_reason');
    const effectiveQuantityError =
        quantityError ?? activeServerError('quantity_litres');
    const effectiveMeterError = meterError ?? activeServerError(meterKey);
    const effectiveTotalCostError =
        totalCostError ?? activeServerError('total_cost');
    const effectiveFuelStationError = activeServerError('fuel_station');
    const effectiveDispensedAtError =
        dispensedAtError ?? activeServerError('dispensed_at');
    const effectiveReceiptNumberError = activeServerError('receipt_number');
    const effectiveReceiptError = activeServerError('receipt');
    const effectiveEvidenceError =
        evidenceError ?? activeServerError('no_receipt_reason');
    const effectiveNoReceiptNoteError =
        noReceiptNoteError ?? activeServerError('no_receipt_note');
    const effectiveRemarksError = activeServerError('remarks');

    useEffect(() => {
        if (!open || !serverErrors) {
            return;
        }

        const hasAny = Object.values(serverErrors).some((msg) => Boolean(msg));

        if (!hasAny) {
            return;
        }

        if (serverSummaryRef.current) {
            serverSummaryRef.current.focus();

            return;
        }

        if (serverErrors.proxy_reason && proxyReasonRef.current) {
            proxyReasonRef.current.focus();
        } else if (serverErrors.quantity_litres && quantityRef.current) {
            quantityRef.current.focus();
        } else if (
            (serverErrors.hour_meter || serverErrors.odometer_km) &&
            meterRef.current
        ) {
            meterRef.current.focus();
        } else if (serverErrors.total_cost && totalCostRef.current) {
            totalCostRef.current.focus();
        } else if (serverErrors.fuel_station && fuelStationRef.current) {
            fuelStationRef.current.focus();
        } else if (serverErrors.dispensed_at && dispensedAtRef.current) {
            dispensedAtRef.current.focus();
        } else if (serverErrors.receipt_number && receiptNumberRef.current) {
            receiptNumberRef.current.focus();
        } else if (serverErrors.receipt && receiptInputRef.current) {
            receiptInputRef.current.focus();
        } else if (
            serverErrors.no_receipt_reason &&
            noReceiptReasonRef.current
        ) {
            noReceiptReasonRef.current.focus();
        } else if (serverErrors.no_receipt_note && noReceiptNoteRef.current) {
            noReceiptNoteRef.current.focus();
        } else if (serverErrors.remarks && remarksRef.current) {
            remarksRef.current.focus();
        }
    }, [open, serverErrors]);

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSubmitted(true);

        let firstInvalid: HTMLElement | null = null;

        const nextProxyReasonError =
            proxyReason.trim() === ''
                ? 'Add a reason for recording this refuel by office proxy.'
                : null;

        if (nextProxyReasonError) {
            firstInvalid ??= proxyReasonRef.current;
        }

        setProxyReasonError(nextProxyReasonError);

        const nextQuantityError = validatePositiveQuantity(quantityLitres);

        if (nextQuantityError) {
            firstInvalid ??= quantityRef.current;
        }

        setQuantityError(nextQuantityError);

        const nextMeterError = meterType
            ? validateOptionalMeter(meterValue, isHourMeter)
            : null;

        if (nextMeterError) {
            firstInvalid ??= meterRef.current;
        }

        setMeterError(nextMeterError);

        const nextTotalCostError = validateOptionalCost(totalCost);

        if (nextTotalCostError) {
            firstInvalid ??= totalCostRef.current;
        }

        setTotalCostError(nextTotalCostError);

        const nextDispensedAtError = validateOptionalDispensedAt(dispensedAt);

        if (nextDispensedAtError) {
            firstInvalid ??= dispensedAtRef.current;
        }

        setDispensedAtError(nextDispensedAtError);

        const nextEvidenceError =
            !receiptFile && noReceiptReason === ''
                ? 'Attach a receipt file, or choose why there is no receipt.'
                : null;

        if (nextEvidenceError) {
            firstInvalid ??= noReceiptReasonRef.current;
        }

        setEvidenceError(nextEvidenceError);

        const nextNoReceiptNoteError =
            !receiptFile &&
            noReceiptReason === 'other' &&
            noReceiptNote.trim() === ''
                ? 'Explain why there is no receipt.'
                : null;

        if (nextNoReceiptNoteError) {
            firstInvalid ??= noReceiptNoteRef.current;
        }

        setNoReceiptNoteError(nextNoReceiptNoteError);

        if (
            nextProxyReasonError ||
            nextQuantityError ||
            nextMeterError ||
            nextTotalCostError ||
            nextDispensedAtError ||
            nextEvidenceError ||
            nextNoReceiptNoteError
        ) {
            firstInvalid?.focus();

            return;
        }

        const payload: FuelProxyLogPayload = {
            proxy_reason: proxyReason.trim(),
            quantity_litres: quantityLitres.trim(),
        };

        if (meterType && meterValue.trim() !== '') {
            if (isHourMeter) {
                payload.hour_meter = meterValue.trim();
            } else {
                payload.odometer_km = meterValue.trim();
            }
        }

        if (totalCost.trim() !== '') {
            payload.total_cost = totalCost.trim();
        }

        if (fuelStation.trim() !== '') {
            payload.fuel_station = fuelStation.trim();
        }

        if (dispensedAt.trim() !== '') {
            const parsedDispensedAt = new Date(dispensedAt.trim());

            if (!Number.isNaN(parsedDispensedAt.getTime())) {
                payload.dispensed_at = parsedDispensedAt.toISOString();
            }
        }

        if (receiptNumber.trim() !== '') {
            payload.receipt_number = receiptNumber.trim();
        }

        if (receiptFile) {
            payload.receipt = receiptFile;
        } else if (noReceiptReason !== '') {
            payload.no_receipt_reason = noReceiptReason;

            if (noReceiptNote.trim() !== '') {
                payload.no_receipt_note = noReceiptNote.trim();
            }
        }

        if (remarks.trim() !== '') {
            payload.remarks = remarks.trim();
        }

        onSubmit(payload);
    };

    const fuelTypeLabel = humanize(request.fuel_type || 'fuel').toLowerCase();

    return (
        <StandardDialog
            open={open}
            onClose={onClose}
            size="sm"
            title="Record refuel (office proxy)"
            confirmLabel={busy ? 'Recording…' : 'Record fuel log'}
            cancelLabel="Cancel"
            formId={formId}
            busy={busy}
        >
            <form
                id={formId}
                onSubmit={handleSubmit}
                className="space-y-4"
                noValidate
            >
                <ServerErrorSummary
                    errors={unmappedErrors}
                    summaryRef={serverSummaryRef}
                />

                <div className="rounded-lg border border-line bg-surface-subtle/60 px-3 py-2.5 text-xs">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-ink">
                            {assetTitle(request)}
                        </span>
                        <span className="font-mono text-ink-soft">
                            {request.po_number
                                ? `${request.reference} · ${request.po_number}`
                                : request.reference}
                        </span>
                    </div>
                    <p className="mt-1 text-ink tabular-nums">
                        {formatLitres(request.quantity_litres)} {fuelTypeLabel}{' '}
                        requested · {request.requester.name}
                    </p>
                </div>

                <div className="space-y-1.5">
                    <label
                        htmlFor={proxyReasonId}
                        className="block text-xs font-medium text-ink"
                    >
                        Proxy reason{' '}
                        <span aria-hidden="true" className="text-danger">
                            *
                        </span>
                    </label>
                    <p id={proxyReasonHintId} className="text-xs text-ink-soft">
                        Explain why the office is recording this refuel on
                        behalf of {request.requester.name}. Recorded in the
                        audit trail.
                    </p>
                    <textarea
                        ref={proxyReasonRef}
                        id={proxyReasonId}
                        name="proxy_reason"
                        required
                        rows={2}
                        maxLength={2000}
                        placeholder="e.g. Operator phone battery died at Petron C-5; OR received via dispatch"
                        value={proxyReason}
                        onChange={(event) => {
                            const next = event.target.value;
                            setProxyReason(next);
                            setDirtyFields((prev) => ({
                                ...prev,
                                proxyReason: true,
                            }));
                            dismissServerError('proxy_reason');

                            if (next.trim() !== '') {
                                setProxyReasonError(null);
                            }
                        }}
                        onBlur={() => {
                            if (
                                (dirtyFields.proxyReason || submitted) &&
                                proxyReason.trim() === ''
                            ) {
                                setProxyReasonError(
                                    'Add a reason for recording this refuel by office proxy.',
                                );
                            }
                        }}
                        aria-invalid={
                            effectiveProxyReasonError ? 'true' : 'false'
                        }
                        aria-describedby={
                            effectiveProxyReasonError
                                ? `${proxyReasonHintId} ${proxyReasonErrorId}`
                                : proxyReasonHintId
                        }
                        className={cn(
                            'w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden',
                            effectiveProxyReasonError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveProxyReasonError && (
                        <FieldErrorAlert
                            id={proxyReasonErrorId}
                            message={effectiveProxyReasonError}
                        />
                    )}
                </div>

                <div className="space-y-1.5">
                    <label
                        htmlFor={quantityId}
                        className="block text-xs font-medium text-ink"
                    >
                        Actual quantity (L){' '}
                        <span aria-hidden="true" className="text-danger">
                            *
                        </span>
                    </label>
                    <p id={quantityHintId} className="text-xs text-ink-soft">
                        Requested: {formatLitres(request.quantity_litres)}.
                        Enter actual litres dispensed.
                    </p>
                    <input
                        ref={quantityRef}
                        id={quantityId}
                        name="quantity_litres"
                        type="text"
                        inputMode="decimal"
                        required
                        value={quantityLitres}
                        onChange={(event) => {
                            const next = event.target.value;
                            setQuantityLitres(next);
                            setDirtyFields((prev) => ({
                                ...prev,
                                quantity: true,
                            }));
                            dismissServerError('quantity_litres');

                            if (validatePositiveQuantity(next) === null) {
                                setQuantityError(null);
                            }
                        }}
                        onBlur={() => {
                            if (dirtyFields.quantity || submitted) {
                                setQuantityError(
                                    validatePositiveQuantity(quantityLitres),
                                );
                            }
                        }}
                        aria-invalid={effectiveQuantityError ? 'true' : 'false'}
                        aria-describedby={
                            effectiveQuantityError
                                ? `${quantityHintId} ${quantityErrorId}`
                                : quantityHintId
                        }
                        className={cn(
                            'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                            effectiveQuantityError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveQuantityError && (
                        <FieldErrorAlert
                            id={quantityErrorId}
                            message={effectiveQuantityError}
                        />
                    )}
                </div>

                {meterType && (
                    <div className="space-y-1.5">
                        <label
                            htmlFor={meterId}
                            className="block text-xs font-medium text-ink"
                        >
                            {isHourMeter ? 'Engine hours' : 'Odometer (km)'}
                        </label>
                        <p id={meterHintId} className="text-xs text-ink-soft">
                            {request.asset?.meter_value
                                ? `Last recorded: ${Number(request.asset.meter_value).toLocaleString()} ${isHourMeter ? 'hrs' : 'km'}.`
                                : isHourMeter
                                  ? 'Optional engine hour reading at refuel.'
                                  : 'Optional odometer reading at refuel.'}
                        </p>
                        <input
                            ref={meterRef}
                            id={meterId}
                            name={isHourMeter ? 'hour_meter' : 'odometer_km'}
                            type="text"
                            inputMode={isHourMeter ? 'decimal' : 'numeric'}
                            value={meterValue}
                            onChange={(event) => {
                                const next = event.target.value;
                                setMeterValue(next);
                                setDirtyFields((prev) => ({
                                    ...prev,
                                    meter: true,
                                }));
                                dismissServerError('hour_meter', 'odometer_km');

                                if (
                                    validateOptionalMeter(next, isHourMeter) ===
                                    null
                                ) {
                                    setMeterError(null);
                                }
                            }}
                            onBlur={() => {
                                if (dirtyFields.meter || submitted) {
                                    setMeterError(
                                        validateOptionalMeter(
                                            meterValue,
                                            isHourMeter,
                                        ),
                                    );
                                }
                            }}
                            aria-invalid={
                                effectiveMeterError ? 'true' : 'false'
                            }
                            aria-describedby={
                                effectiveMeterError
                                    ? `${meterHintId} ${meterErrorId}`
                                    : meterHintId
                            }
                            className={cn(
                                'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                                effectiveMeterError
                                    ? 'border-danger focus-visible:ring-danger/30'
                                    : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                            )}
                        />
                        {effectiveMeterError && (
                            <FieldErrorAlert
                                id={meterErrorId}
                                message={effectiveMeterError}
                            />
                        )}
                    </div>
                )}

                <div className="space-y-1.5">
                    <label
                        htmlFor={totalCostId}
                        className="block text-xs font-medium text-ink"
                    >
                        Total cost (PHP)
                    </label>
                    <p id={totalCostHintId} className="text-xs text-ink-soft">
                        {isPetronPartner
                            ? 'Optional — leave blank if the Petron charge slip shows litres only.'
                            : 'Optional total amount from the official receipt or invoice.'}
                    </p>
                    <input
                        ref={totalCostRef}
                        id={totalCostId}
                        name="total_cost"
                        type="text"
                        inputMode="decimal"
                        value={totalCost}
                        onChange={(event) => {
                            const next = event.target.value;
                            setTotalCost(next);
                            setDirtyFields((prev) => ({
                                ...prev,
                                totalCost: true,
                            }));
                            dismissServerError('total_cost');

                            if (validateOptionalCost(next) === null) {
                                setTotalCostError(null);
                            }
                        }}
                        onBlur={() => {
                            if (dirtyFields.totalCost || submitted) {
                                setTotalCostError(
                                    validateOptionalCost(totalCost),
                                );
                            }
                        }}
                        aria-invalid={
                            effectiveTotalCostError ? 'true' : 'false'
                        }
                        aria-describedby={
                            effectiveTotalCostError
                                ? `${totalCostHintId} ${totalCostErrorId}`
                                : totalCostHintId
                        }
                        className={cn(
                            'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                            effectiveTotalCostError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveTotalCostError && (
                        <FieldErrorAlert
                            id={totalCostErrorId}
                            message={effectiveTotalCostError}
                        />
                    )}
                </div>

                <div className="space-y-1.5">
                    <label
                        htmlFor={stationId}
                        className="block text-xs font-medium text-ink"
                    >
                        Fuel station
                    </label>
                    <p id={stationHintId} className="text-xs text-ink-soft">
                        Pre-filled from the authorized station; update if
                        dispensed elsewhere.
                    </p>
                    <input
                        ref={fuelStationRef}
                        id={stationId}
                        name="fuel_station"
                        type="text"
                        maxLength={255}
                        value={fuelStation}
                        onChange={(event) => {
                            setFuelStation(event.target.value);
                            dismissServerError('fuel_station');
                        }}
                        aria-invalid={
                            effectiveFuelStationError ? 'true' : 'false'
                        }
                        aria-describedby={
                            effectiveFuelStationError
                                ? `${stationHintId} ${stationErrorId}`
                                : stationHintId
                        }
                        className={cn(
                            'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                            effectiveFuelStationError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveFuelStationError && (
                        <FieldErrorAlert
                            id={stationErrorId}
                            message={effectiveFuelStationError}
                        />
                    )}
                </div>

                <div className="space-y-1.5">
                    <label
                        htmlFor={dispensedAtId}
                        className="block text-xs font-medium text-ink"
                    >
                        Dispensed at
                    </label>
                    <p id={dispensedAtHintId} className="text-xs text-ink-soft">
                        {isPetronPartner
                            ? 'Optional pump time if different from now — used to check Petron PO expiry.'
                            : 'Optional actual pump time if recording later.'}
                    </p>
                    <input
                        ref={dispensedAtRef}
                        id={dispensedAtId}
                        name="dispensed_at"
                        type="datetime-local"
                        value={dispensedAt}
                        onChange={(event) => {
                            const next = event.target.value;
                            setDispensedAt(next);
                            setDirtyFields((prev) => ({
                                ...prev,
                                dispensedAt: true,
                            }));
                            dismissServerError('dispensed_at');

                            if (validateOptionalDispensedAt(next) === null) {
                                setDispensedAtError(null);
                            }
                        }}
                        onBlur={() => {
                            if (dirtyFields.dispensedAt || submitted) {
                                setDispensedAtError(
                                    validateOptionalDispensedAt(dispensedAt),
                                );
                            }
                        }}
                        aria-invalid={
                            effectiveDispensedAtError ? 'true' : 'false'
                        }
                        aria-describedby={
                            effectiveDispensedAtError
                                ? `${dispensedAtHintId} ${dispensedAtErrorId}`
                                : dispensedAtHintId
                        }
                        className={cn(
                            'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                            effectiveDispensedAtError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveDispensedAtError && (
                        <FieldErrorAlert
                            id={dispensedAtErrorId}
                            message={effectiveDispensedAtError}
                        />
                    )}
                </div>

                <div className="space-y-1.5">
                    <label
                        htmlFor={receiptNumberId}
                        className="block text-xs font-medium text-ink"
                    >
                        Charge slip / Receipt #
                    </label>
                    <p
                        id={receiptNumberHintId}
                        className="text-xs text-ink-soft"
                    >
                        Optional charge slip, official receipt, or bowser log
                        reference.
                    </p>
                    <input
                        ref={receiptNumberRef}
                        id={receiptNumberId}
                        name="receipt_number"
                        type="text"
                        maxLength={64}
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        value={receiptNumber}
                        onChange={(event) => {
                            setReceiptNumber(event.target.value);
                            dismissServerError('receipt_number');
                        }}
                        aria-invalid={
                            effectiveReceiptNumberError ? 'true' : 'false'
                        }
                        aria-describedby={
                            effectiveReceiptNumberError
                                ? `${receiptNumberHintId} ${receiptNumberErrorId}`
                                : receiptNumberHintId
                        }
                        className={cn(
                            'min-h-11 w-full rounded-md border bg-surface px-3 py-2 font-mono text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                            effectiveReceiptNumberError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveReceiptNumberError && (
                        <FieldErrorAlert
                            id={receiptNumberErrorId}
                            message={effectiveReceiptNumberError}
                        />
                    )}
                </div>

                <fieldset className="space-y-3 rounded-lg border border-line bg-surface-subtle/30 p-3">
                    <legend className="px-1 text-xs font-semibold text-ink">
                        Receipt evidence
                    </legend>

                    {isAuthorizedBowser && !receiptFile && (
                        <p
                            data-testid="proxy-bowser-receipt-cue"
                            className="rounded-md border border-line bg-surface px-2.5 py-2 text-xs text-ink-soft"
                        >
                            Authorized on-site bowser — retail receipt not
                            required.
                        </p>
                    )}

                    <div className="space-y-1.5">
                        <label
                            htmlFor={receiptFileId}
                            className="block text-xs font-medium text-ink"
                        >
                            Receipt / charge slip file
                        </label>
                        <p
                            id={receiptFileHintId}
                            className="text-xs text-ink-soft"
                        >
                            Attach a photo or PDF (JPEG, PNG, WebP, PDF · max 15
                            MB), or choose a no-receipt reason below.
                        </p>
                        <input
                            ref={receiptInputRef}
                            id={receiptFileId}
                            name="receipt"
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            onChange={(event) => {
                                const file = event.target.files?.[0] ?? null;
                                setReceiptFile(file);
                                dismissServerError('receipt');

                                if (file) {
                                    setEvidenceError(null);
                                    setNoReceiptNoteError(null);
                                    dismissServerError(
                                        'no_receipt_reason',
                                        'no_receipt_note',
                                    );
                                } else if (
                                    isAuthorizedBowser &&
                                    noReceiptReason === ''
                                ) {
                                    setNoReceiptReason('on_site_bowser');
                                }
                            }}
                            aria-invalid={
                                effectiveReceiptError ? 'true' : 'false'
                            }
                            aria-describedby={
                                effectiveReceiptError
                                    ? `${receiptFileHintId} ${receiptFileErrorId}`
                                    : receiptFileHintId
                            }
                            className={cn(
                                'block min-h-11 w-full rounded-md border bg-surface px-2.5 py-2 text-xs text-ink file:mr-3 file:rounded file:border-0 file:bg-surface-subtle file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-ink focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                                effectiveReceiptError
                                    ? 'border-danger focus-visible:ring-danger/30'
                                    : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                            )}
                        />
                        {effectiveReceiptError && (
                            <FieldErrorAlert
                                id={receiptFileErrorId}
                                message={effectiveReceiptError}
                            />
                        )}
                        {receiptFile && (
                            <div className="flex items-center justify-between gap-2 text-xs text-ink-soft">
                                <span className="truncate font-medium text-ink">
                                    {receiptFile.name}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setReceiptFile(null);
                                        dismissServerError('receipt');

                                        if (receiptInputRef.current) {
                                            receiptInputRef.current.value = '';
                                        }

                                        if (
                                            isAuthorizedBowser &&
                                            noReceiptReason === ''
                                        ) {
                                            setNoReceiptReason(
                                                'on_site_bowser',
                                            );
                                        }
                                    }}
                                    className="inline-flex min-h-8 items-center rounded px-2 text-xs font-medium text-ink-soft hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                >
                                    Remove file
                                </button>
                            </div>
                        )}
                    </div>

                    {!receiptFile && (
                        <div className="space-y-1.5">
                            <label
                                htmlFor={noReceiptReasonId}
                                className="block text-xs font-medium text-ink"
                            >
                                No receipt reason
                            </label>
                            <p
                                id={noReceiptReasonHintId}
                                className="text-xs text-ink-soft"
                            >
                                {isAuthorizedBowser
                                    ? 'Pre-selected for on-site bowser; change if another reason applies.'
                                    : 'Required when logging without a receipt file.'}
                            </p>
                            <select
                                ref={noReceiptReasonRef}
                                id={noReceiptReasonId}
                                name="no_receipt_reason"
                                value={noReceiptReason}
                                onChange={(event) => {
                                    const next = event.target.value as
                                        FuelNoReceiptReasonValue | '';
                                    setNoReceiptReason(next);
                                    setDirtyFields((prev) => ({
                                        ...prev,
                                        noReceiptReason: true,
                                    }));
                                    dismissServerError('no_receipt_reason');

                                    if (next !== '') {
                                        setEvidenceError(null);
                                    }

                                    if (next !== 'other') {
                                        setNoReceiptNoteError(null);
                                        dismissServerError('no_receipt_note');
                                    }
                                }}
                                onBlur={() => {
                                    if (
                                        (dirtyFields.noReceiptReason ||
                                            submitted) &&
                                        noReceiptReason === ''
                                    ) {
                                        setEvidenceError(
                                            'Attach a receipt file, or choose why there is no receipt.',
                                        );
                                    }
                                }}
                                aria-invalid={
                                    effectiveEvidenceError ? 'true' : 'false'
                                }
                                aria-describedby={
                                    effectiveEvidenceError
                                        ? `${noReceiptReasonHintId} ${noReceiptReasonErrorId}`
                                        : noReceiptReasonHintId
                                }
                                className={cn(
                                    'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                                    effectiveEvidenceError
                                        ? 'border-danger focus-visible:ring-danger/30'
                                        : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                                )}
                            >
                                <option value="">Select a reason…</option>
                                {NO_RECEIPT_REASON_OPTIONS.map((option) => (
                                    <option
                                        key={option.value}
                                        value={option.value}
                                    >
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                            {effectiveEvidenceError && (
                                <FieldErrorAlert
                                    id={noReceiptReasonErrorId}
                                    message={effectiveEvidenceError}
                                />
                            )}
                        </div>
                    )}

                    {!receiptFile && noReceiptReason === 'other' && (
                        <div className="space-y-1.5">
                            <label
                                htmlFor={noReceiptNoteId}
                                className="block text-xs font-medium text-ink"
                            >
                                Explain why there is no receipt{' '}
                                <span
                                    aria-hidden="true"
                                    className="text-danger"
                                >
                                    *
                                </span>
                            </label>
                            <p
                                id={noReceiptNoteHintId}
                                className="text-xs text-ink-soft"
                            >
                                Required when selecting Other as the no-receipt
                                reason.
                            </p>
                            <textarea
                                ref={noReceiptNoteRef}
                                id={noReceiptNoteId}
                                name="no_receipt_note"
                                required
                                rows={2}
                                maxLength={2000}
                                value={noReceiptNote}
                                onChange={(event) => {
                                    const next = event.target.value;
                                    setNoReceiptNote(next);
                                    setDirtyFields((prev) => ({
                                        ...prev,
                                        noReceiptNote: true,
                                    }));
                                    dismissServerError('no_receipt_note');

                                    if (next.trim() !== '') {
                                        setNoReceiptNoteError(null);
                                    }
                                }}
                                onBlur={() => {
                                    if (
                                        (dirtyFields.noReceiptNote ||
                                            submitted) &&
                                        noReceiptNote.trim() === ''
                                    ) {
                                        setNoReceiptNoteError(
                                            'Explain why there is no receipt.',
                                        );
                                    }
                                }}
                                aria-invalid={
                                    effectiveNoReceiptNoteError
                                        ? 'true'
                                        : 'false'
                                }
                                aria-describedby={
                                    effectiveNoReceiptNoteError
                                        ? `${noReceiptNoteHintId} ${noReceiptNoteErrorId}`
                                        : noReceiptNoteHintId
                                }
                                className={cn(
                                    'w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden',
                                    effectiveNoReceiptNoteError
                                        ? 'border-danger focus-visible:ring-danger/30'
                                        : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                                )}
                            />
                            {effectiveNoReceiptNoteError && (
                                <FieldErrorAlert
                                    id={noReceiptNoteErrorId}
                                    message={effectiveNoReceiptNoteError}
                                />
                            )}
                        </div>
                    )}
                </fieldset>

                <div className="space-y-1.5">
                    <label
                        htmlFor={remarksId}
                        className="block text-xs font-medium text-ink"
                    >
                        Remarks
                    </label>
                    <p id={remarksHintId} className="text-xs text-ink-soft">
                        Optional operational notes for this refuel record.
                    </p>
                    <textarea
                        ref={remarksRef}
                        id={remarksId}
                        name="remarks"
                        rows={2}
                        maxLength={2000}
                        value={remarks}
                        onChange={(event) => {
                            setRemarks(event.target.value);
                            dismissServerError('remarks');
                        }}
                        aria-invalid={effectiveRemarksError ? 'true' : 'false'}
                        aria-describedby={
                            effectiveRemarksError
                                ? `${remarksHintId} ${remarksErrorId}`
                                : remarksHintId
                        }
                        className={cn(
                            'w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden',
                            effectiveRemarksError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveRemarksError && (
                        <FieldErrorAlert
                            id={remarksErrorId}
                            message={effectiveRemarksError}
                        />
                    )}
                </div>
            </form>
        </StandardDialog>
    );
}
