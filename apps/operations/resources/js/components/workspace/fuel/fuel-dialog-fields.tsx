import { AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import type { RefObject } from 'react';
import { cn } from '@/lib/utils';
import type {
    FuelConfigViewModel,
    FuelSourceValue,
    FuelStationPresetViewModel,
} from '@/types/workspace';
import {
    CUSTOM_STATION_VALUE,
    PO_VALIDITY_PRESETS,
} from './fuel-dialog-shared';
import { DEFAULT_FUEL_CONFIG } from './fuel-helpers';

export function FieldErrorAlert({
    id,
    message,
}: {
    id: string;
    message: string;
}) {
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

export function useDialogServerErrors(serverErrors?: Record<string, string>) {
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

export function ServerErrorSummary({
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

export function FuelSourceRadioGroup({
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

export function PoValidityChips({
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

export function StationAuthorizationFields({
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

export function ExternalPoField({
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

export function DialogReasonField({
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
