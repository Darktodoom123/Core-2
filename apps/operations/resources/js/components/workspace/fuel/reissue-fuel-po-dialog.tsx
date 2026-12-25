import { AlertTriangle } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { StandardDialog } from '@/components/ui';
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
import type { FuelReissuePayload } from './fuel-dialog-shared';
import { DEFAULT_FUEL_CONFIG, smartDefaultFuelSource } from './fuel-helpers';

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
