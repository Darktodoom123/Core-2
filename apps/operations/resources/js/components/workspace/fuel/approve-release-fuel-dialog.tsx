import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { StandardDialog } from '@/components/ui';
import { humanize } from '@/lib/formatters';
import type {
    FuelConfigViewModel,
    FuelRequestViewModel,
    FuelSourceValue,
} from '@/types/workspace';
import {
    DialogReasonField,
    ExternalPoField,
    FuelSourceRadioGroup,
    PoValidityChips,
    ServerErrorSummary,
    StationAuthorizationFields,
    useDialogServerErrors,
} from './fuel-dialog-fields';
import {
    CUSTOM_STATION_VALUE,
    buildStationPayload,
    customStationRequiredMessage,
    presetsForSource,
    resolveInitialStation,
    validateExternalPo,
} from './fuel-dialog-shared';
import type { FuelApprovePayload } from './fuel-dialog-shared';
import {
    assetTitle,
    DEFAULT_FUEL_CONFIG,
    formatLitres,
    smartDefaultFuelSource,
} from './fuel-helpers';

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
