import { useForm } from '@inertiajs/react';
import React from 'react';
import { Button, Modal } from '@/components/ui';
import { FleetInput } from '@/components/workspace/fleet/fleet-input';

export type FleetAssetRegisterScope = 'fleet' | 'equipment' | null;

export interface FleetAssetRegisterDialogProps {
    open: boolean;
    onClose: () => void;
    scope: FleetAssetRegisterScope;
}

interface KindOption {
    value: string;
    label: string;
}

const FLEET_KIND_OPTIONS: KindOption[] = [
    { value: 'truck', label: 'Truck' },
    { value: 'vehicle', label: 'Vehicle' },
];

const EQUIPMENT_KIND_OPTIONS: KindOption[] = [
    { value: 'crane', label: 'Crane' },
    { value: 'mobile_crane', label: 'Mobile crane' },
    { value: 'tower_crane', label: 'Tower crane' },
    { value: 'equipment', label: 'Equipment' },
];

/** Kinds a user may register, limited to the list the page is showing. */
function kindOptionsFor(scope: FleetAssetRegisterScope): KindOption[] {
    if (scope === 'fleet') {
        return FLEET_KIND_OPTIONS;
    }

    if (scope === 'equipment') {
        return EQUIPMENT_KIND_OPTIONS;
    }

    return [...FLEET_KIND_OPTIONS, ...EQUIPMENT_KIND_OPTIONS];
}

interface RegisterAssetFields {
    code: string;
    name: string;
    kind: string;
    subtype: string;
    registration_number: string;
    serial_number: string;
    manufacturer: string;
    model: string;
    rated_capacity: string;
    capacity_unit: string;
    purchase_date: string;
    location: string;
}

/** YYYY-MM-DD in the viewer's local calendar, the format a date input expects. */
function localIsoDate(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${date.getFullYear()}-${month}-${day}`;
}

function emptyFields(kind: string): RegisterAssetFields {
    return {
        code: '',
        name: '',
        kind,
        subtype: '',
        registration_number: '',
        serial_number: '',
        manufacturer: '',
        model: '',
        rated_capacity: '',
        capacity_unit: '',
        purchase_date: '',
        location: '',
    };
}

const SELECT_BASE_CLASS =
    'mt-1 h-11 w-full rounded-lg border bg-surface px-3 text-sm text-ink transition-colors focus-visible:outline-hidden';

/** Mirrors FleetInput's border states so the kind select reads as invalid too. */
function selectClassFor(hasError: boolean): string {
    return `${SELECT_BASE_CLASS} ${
        hasError
            ? 'border-danger focus-visible:border-danger focus-visible:ring-2 focus-visible:ring-danger'
            : 'border-line-strong focus-visible:border-brand-strong focus-visible:ring-2 focus-visible:ring-brand-strong'
    }`;
}

export function FleetAssetRegisterDialog({
    open,
    onClose,
    scope,
}: FleetAssetRegisterDialogProps) {
    const kindOptions = kindOptionsFor(scope);
    const form = useForm<RegisterAssetFields>(
        emptyFields(kindOptions[0].value),
    );

    const setField =
        (field: keyof RegisterAssetFields) =>
        (value: string): void => {
            form.setData(field, value);
        };

    /** Cancel, Escape and backdrop all close here, so stale state never survives a reopen. */
    const handleClose = (): void => {
        form.reset();
        form.clearErrors();
        onClose();
    };

    const submit = (event: React.FormEvent<HTMLFormElement>): void => {
        event.preventDefault();
        form.post('/operations/assets', {
            preserveScroll: true,
            onSuccess: handleClose,
        });
    };

    return (
        <Modal
            open={open}
            onClose={handleClose}
            title="Add asset"
            description="Register a unit the operations team manages. A passing workshop inspection is still needed before it can be dispatched."
            size="lg"
            footer={
                <div className="flex justify-end gap-2">
                    <Button variant="secondary" onClick={handleClose}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        form="register-asset-form"
                        variant="primary"
                        disabled={form.processing}
                    >
                        {form.processing ? 'Registering...' : 'Register asset'}
                    </Button>
                </div>
            }
        >
            <form
                id="register-asset-form"
                onSubmit={submit}
                className="grid gap-4 sm:grid-cols-2"
            >
                <FleetInput
                    label="Asset code"
                    value={form.data.code}
                    error={form.errors.code}
                    onChange={setField('code')}
                    required
                />
                <FleetInput
                    label="Name"
                    value={form.data.name}
                    error={form.errors.name}
                    onChange={setField('name')}
                    required
                />
                <label className="block text-sm font-medium text-ink">
                    Kind
                    <span className="ml-0.5 text-danger">*</span>
                    <select
                        value={form.data.kind}
                        onChange={(event) =>
                            form.setData('kind', event.target.value)
                        }
                        aria-invalid={form.errors.kind ? 'true' : undefined}
                        className={selectClassFor(Boolean(form.errors.kind))}
                    >
                        {kindOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                    {form.errors.kind && (
                        <span
                            role="alert"
                            className="mt-1 block text-xs text-danger"
                        >
                            {form.errors.kind}
                        </span>
                    )}
                </label>
                <FleetInput
                    label="Equipment type"
                    value={form.data.subtype}
                    error={form.errors.subtype}
                    onChange={setField('subtype')}
                    placeholder="For example: 25 t all-terrain"
                />
                <FleetInput
                    label="Plate / registration number"
                    value={form.data.registration_number}
                    error={form.errors.registration_number}
                    onChange={setField('registration_number')}
                />
                <FleetInput
                    label="Serial number"
                    value={form.data.serial_number}
                    error={form.errors.serial_number}
                    onChange={setField('serial_number')}
                />
                <FleetInput
                    label="Manufacturer"
                    value={form.data.manufacturer}
                    error={form.errors.manufacturer}
                    onChange={setField('manufacturer')}
                />
                <FleetInput
                    label="Model"
                    value={form.data.model}
                    error={form.errors.model}
                    onChange={setField('model')}
                />
                <FleetInput
                    label="Rated capacity"
                    type="number"
                    value={form.data.rated_capacity}
                    error={form.errors.rated_capacity}
                    onChange={setField('rated_capacity')}
                />
                <FleetInput
                    label="Capacity unit"
                    value={form.data.capacity_unit}
                    error={form.errors.capacity_unit}
                    onChange={setField('capacity_unit')}
                    placeholder="For example: t or m3"
                />
                <FleetInput
                    label="Purchase date"
                    type="date"
                    value={form.data.purchase_date}
                    error={form.errors.purchase_date}
                    onChange={setField('purchase_date')}
                    max={localIsoDate(new Date())}
                />
                <FleetInput
                    label="Location"
                    value={form.data.location}
                    error={form.errors.location}
                    onChange={setField('location')}
                />
            </form>
        </Modal>
    );
}
