import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    ApproveReleaseFuelDialog,
    CancelFuelRequestDialog,
    ExtendFuelPoDialog,
    FuelPoCopyButton,
    RecordProxyFuelLogDialog,
    ReissueFuelPoDialog,
} from '@/components/workspace/fuel/fuel-authorization-dialogs';
import { discardDrafts } from '@/hooks/use-kept-draft';
import type { FuelRequestViewModel } from '@/types/workspace';

// An approval left open outlives its screen; each test starts without one.
beforeEach(() => {
    discardDrafts('fuel-approve:');
});

function createCraneRequest(
    overrides: Partial<FuelRequestViewModel> = {},
): FuelRequestViewModel {
    return {
        id: 201,
        reference: 'FUEL-REQ-201',
        requester: { id: 10, name: 'Operator Bob' },
        job: null,
        asset: {
            id: 1,
            code: 'CRN-501',
            name: 'Tadano 50T Crane',
            kind: 'crane',
            subtype: 'rough_terrain',
            meter_type: 'hour_meter',
            meter_value: '3500.0',
            baseline_burn_rate: '12.5',
            burn_rate_unit: 'L/hr',
        },
        quantity_litres: '180',
        fuel_type: 'diesel',
        purpose: 'Site lift shift refueling',
        status: { value: 'submitted', label: 'Submitted' },
        logs: [],
        ...overrides,
    };
}

function createTruckRequest(
    overrides: Partial<FuelRequestViewModel> = {},
): FuelRequestViewModel {
    return {
        id: 202,
        reference: 'FUEL-REQ-202',
        requester: { id: 20, name: 'Driver Charlie' },
        job: null,
        asset: {
            id: 2,
            code: 'TRK-202',
            name: 'Isuzu 10-Wheeler',
            kind: 'truck',
            meter_type: 'odometer',
            meter_value: '45000',
            baseline_burn_rate: '3.5',
            burn_rate_unit: 'km/L',
        },
        quantity_litres: '220',
        fuel_type: 'diesel',
        purpose: 'NLEX quarry haul',
        status: { value: 'forwarded', label: 'Forwarded' },
        logs: [],
        ...overrides,
    };
}

describe('FuelPoCopyButton (Modern Web Guidance copy-button)', () => {
    const originalClipboard = navigator.clipboard;

    afterEach(() => {
        vi.useRealTimers();
        Object.defineProperty(navigator, 'clipboard', {
            value: originalClipboard,
            configurable: true,
        });
    });

    it('copies via clipboard, stays enabled during feedback, announces Copied in sibling role="status" outside the button, and cleans up', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(navigator, 'clipboard', {
            value: { writeText },
            configurable: true,
        });

        render(<FuelPoCopyButton value="FPO-2026-0042" />);

        const button = screen.getByRole('button', {
            name: 'Copy PO number FPO-2026-0042',
        });
        expect(button).toHaveAttribute('type', 'button');

        const liveRegion = screen.getByRole('status');
        expect(button.contains(liveRegion)).toBe(false);
        expect(liveRegion.parentElement).toBe(button.parentElement);
        expect(liveRegion.textContent).toBe('');

        const icon = button.querySelector('svg');
        expect(icon).toHaveAttribute('aria-hidden', 'true');

        await act(async () => {
            fireEvent.click(button);
        });

        expect(writeText).toHaveBeenCalledWith('FPO-2026-0042');
        expect(button).not.toBeDisabled();
        expect(button).toHaveAttribute('data-copied', '');
        expect(liveRegion.textContent?.trim()).toBe('Copied');

        const firstAnnouncement = liveRegion.textContent;

        // Repeated click keeps button enabled and appends \u00A0 so VoiceOver re-announces.
        await act(async () => {
            fireEvent.click(button);
        });

        expect(button).not.toBeDisabled();
        expect(liveRegion.textContent?.trim()).toBe('Copied');
        expect(liveRegion.textContent).not.toBe(firstAnnouncement);
    });

    it('announces Copy failed in sibling role="status" when clipboard write rejects and clears after timeout', async () => {
        vi.useFakeTimers();

        const writeText = vi.fn().mockRejectedValue(new Error('Denied'));
        Object.defineProperty(navigator, 'clipboard', {
            value: { writeText },
            configurable: true,
        });

        render(<FuelPoCopyButton value="FPO-2026-0099" />);

        const button = screen.getByRole('button', {
            name: 'Copy PO number FPO-2026-0099',
        });
        const liveRegion = screen.getByRole('status');

        await act(async () => {
            fireEvent.click(button);
            await Promise.resolve();
        });

        expect(button).not.toBeDisabled();
        expect(button).toHaveAttribute('data-failed', '');
        expect(liveRegion.textContent?.trim()).toBe('Copy failed');

        act(() => {
            vi.advanceTimersByTime(2100);
        });

        expect(liveRegion.textContent).toBe('');
        expect(button).not.toHaveAttribute('data-failed');
    });
});

describe('ApproveReleaseFuelDialog', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('smart-defaults to on_site_bowser for cranes and petron_partner for road trucks inside native radio fieldset', () => {
        const { rerender } = render(
            <ApproveReleaseFuelDialog
                open
                request={createCraneRequest()}
                canVerify
                busy={false}
                onClose={vi.fn()}
                onSubmit={vi.fn()}
            />,
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Approve & release fuel',
        });
        const fieldset = within(dialog).getByRole('group', {
            name: 'Fuel source',
        });
        expect(fieldset.tagName).toBe('FIELDSET');

        const bowserRadio = within(fieldset).getByRole('radio', {
            name: 'On-site bowser',
        });
        const petronRadio = within(fieldset).getByRole('radio', {
            name: 'Petron PO',
        });
        expect(bowserRadio).toBeChecked();
        expect(petronRadio).not.toBeChecked();
        expect(
            within(dialog).getByRole('button', { name: 'Approve & release' }),
        ).toBeInTheDocument();

        rerender(
            <ApproveReleaseFuelDialog
                open
                request={createTruckRequest()}
                canVerify
                busy={false}
                onClose={vi.fn()}
                onSubmit={vi.fn()}
            />,
        );

        const updatedDialog = screen.getByRole('dialog', {
            name: 'Approve & release fuel',
        });
        expect(
            within(updatedDialog).getByRole('radio', { name: 'Petron PO' }),
        ).toBeChecked();
        expect(
            within(updatedDialog).getByRole('button', {
                name: 'Approve & release',
            }),
        ).toBeInTheDocument();
    });

    it('submits complete Petron PO payload with selected station, validity chip, and optional external PO', () => {
        const onSubmit = vi.fn();

        render(
            <ApproveReleaseFuelDialog
                open
                request={createTruckRequest()}
                canVerify
                busy={false}
                onClose={vi.fn()}
                onSubmit={onSubmit}
            />,
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Approve & release fuel',
        });

        fireEvent.change(
            within(dialog).getByLabelText('Authorized Petron branch'),
            { target: { value: 'PET-CLARK' } },
        );
        fireEvent.click(within(dialog).getByRole('button', { name: '72h' }));

        const externalPoInput =
            within(dialog).getByLabelText(/External \/ paper PO/i);
        expect(externalPoInput).toHaveAttribute('aria-invalid', 'false');
        fireEvent.change(externalPoInput, {
            target: { value: 'PO-2026-0142' },
        });

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Approve & release' }),
        );

        expect(onSubmit).toHaveBeenCalledWith({
            fuel_source: 'petron_partner',
            authorized_station_code: 'PET-CLARK',
            authorized_station_name: 'Petron Clark / Mabalacat',
            po_validity_hours: 72,
            external_po_number: 'PO-2026-0142',
        });
    });

    it('enforces required justification on Other retail with post-interaction aria-invalid and focus routing', async () => {
        const onSubmit = vi.fn();

        render(
            <ApproveReleaseFuelDialog
                open
                request={createTruckRequest()}
                canVerify
                busy={false}
                onClose={vi.fn()}
                onSubmit={onSubmit}
            />,
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Approve & release fuel',
        });

        fireEvent.click(
            within(dialog).getByRole('radio', { name: 'Other retail' }),
        );

        const justification = within(dialog).getByLabelText(/Justification/i);
        expect(justification).toHaveAttribute('aria-invalid', 'false');
        expect(within(dialog).queryByRole('alert')).toBeNull();
        const initialDescribedBy =
            justification.getAttribute('aria-describedby') ?? '';
        expect(initialDescribedBy).not.toContain('error');

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Approve & release' }),
        );

        expect(onSubmit).not.toHaveBeenCalled();
        expect(justification).toHaveAttribute('aria-invalid', 'true');
        expect(justification).toHaveFocus();
        const alert = within(dialog).getByRole('alert');
        expect(alert).toHaveTextContent(/non-Petron retail station/i);
        expect(justification.getAttribute('aria-describedby')).toContain(
            alert.id,
        );

        fireEvent.change(justification, {
            target: { value: 'Nearest Petron closed for pump maintenance' },
        });
        expect(justification).toHaveAttribute('aria-invalid', 'false');

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Approve & release' }),
        );

        await waitFor(() => {
            expect(onSubmit).toHaveBeenCalledWith({
                fuel_source: 'other_retail',
                authorized_station_code: null,
                authorized_station_name: null,
                reason: 'Nearest Petron closed for pump maintenance',
            });
        });
    });

    it('renders split-role copy when reviewer has approve_fuel without verify_fuel', () => {
        render(
            <ApproveReleaseFuelDialog
                open
                request={createTruckRequest()}
                canVerify={false}
                busy={false}
                onClose={vi.fn()}
                onSubmit={vi.fn()}
            />,
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Approve fuel request',
        });
        expect(dialog).toHaveTextContent(
            /PO number \(FPO-YYYY-NNNN\) will be generated when released/i,
        );
        expect(
            within(dialog).getByRole('button', { name: 'Approve request' }),
        ).toBeInTheDocument();
    });
});

describe('ExtendFuelPoDialog, ReissueFuelPoDialog, and CancelFuelRequestDialog', () => {
    const verifiedPetronRequest = createTruckRequest({
        status: { value: 'verified', label: 'Verified' },
        fuel_source: {
            value: 'petron_partner',
            label: 'Petron partner (PO)',
            short_label: 'Petron PO',
        },
        authorized_station_code: 'PET-BLG',
        authorized_station_name: 'Petron Balagtas - MacArthur Hwy',
        po_number: 'FPO-2026-0042',
        external_po_number: 'EXT-99',
        po_expires_at: '2026-12-03T12:00:00Z',
        is_po_expired: true,
    });

    it('ExtendFuelPoDialog defaults to 48h when expired, validates required reason, and submits validity hours + external PO', () => {
        const onSubmit = vi.fn();

        render(
            <ExtendFuelPoDialog
                open
                request={verifiedPetronRequest}
                busy={false}
                onClose={vi.fn()}
                onSubmit={onSubmit}
            />,
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Extend PO FPO-2026-0042',
        });
        expect(
            within(dialog).getByRole('button', { name: '48h' }),
        ).toHaveAttribute('aria-pressed', 'true');
        const reasonInput = within(dialog).getByLabelText(/^Reason/i);
        expect(reasonInput).toHaveAttribute('aria-invalid', 'false');

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Update PO' }),
        );
        expect(onSubmit).not.toHaveBeenCalled();
        expect(reasonInput).toHaveAttribute('aria-invalid', 'true');
        expect(reasonInput).toHaveFocus();

        fireEvent.click(within(dialog).getByRole('button', { name: '24h' }));
        fireEvent.change(reasonInput, {
            target: { value: 'Truck delayed in Balagtas yard' },
        });
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Update PO' }),
        );

        expect(onSubmit).toHaveBeenCalledWith({
            po_validity_hours: 24,
            external_po_number: 'EXT-99',
            reason: 'Truck delayed in Balagtas yard',
        });
    });

    it('ExtendFuelPoDialog defaults to Keep current expiry on an active PO, rejects empty updates, and omits po_validity_hours when only updating external PO', () => {
        const onSubmit = vi.fn();
        const activePetronRequest = createTruckRequest({
            ...verifiedPetronRequest,
            is_po_expired: false,
            po_expires_at: '2099-12-03T12:00:00Z',
        });

        render(
            <ExtendFuelPoDialog
                open
                request={activePetronRequest}
                busy={false}
                onClose={vi.fn()}
                onSubmit={onSubmit}
            />,
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Extend PO FPO-2026-0042',
        });
        const keepCurrentButton = within(dialog).getByRole('button', {
            name: 'Keep current expiry',
        });
        expect(keepCurrentButton).toHaveAttribute('aria-pressed', 'true');

        // Reason provided without changing validity or external PO -> inline validity error
        const reasonInput = within(dialog).getByLabelText(/^Reason/i);
        fireEvent.change(reasonInput, {
            target: { value: 'Updating paper PO reference' },
        });
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Update PO' }),
        );

        expect(onSubmit).not.toHaveBeenCalled();
        expect(keepCurrentButton).toHaveFocus();
        expect(within(dialog).getByRole('alert')).toHaveTextContent(
            'Choose a new validity window or update the external PO number.',
        );

        // Update external PO while keeping current expiry -> omits po_validity_hours
        const externalPoInput =
            within(dialog).getByLabelText(/External \/ paper PO/i);
        fireEvent.change(externalPoInput, { target: { value: 'EXT-105' } });
        expect(within(dialog).queryByRole('alert')).toBeNull();

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Update PO' }),
        );

        expect(onSubmit).toHaveBeenCalledWith({
            external_po_number: 'EXT-105',
            reason: 'Updating paper PO reference',
        });
    });

    it('displays inline po_validity_hours and unmapped server 422 errors inside dialogs with focus', () => {
        const activePetronRequest = createTruckRequest({
            ...verifiedPetronRequest,
            is_po_expired: false,
        });

        const { rerender } = render(
            <ExtendFuelPoDialog
                open
                request={activePetronRequest}
                busy={false}
                serverErrors={{
                    po_validity_hours:
                        'The new validity window must extend past the current PO expiry.',
                }}
                onClose={vi.fn()}
                onSubmit={vi.fn()}
            />,
        );

        const extendDialog = screen.getByRole('dialog', {
            name: 'Extend PO FPO-2026-0042',
        });
        expect(within(extendDialog).getByRole('alert')).toHaveTextContent(
            'The new validity window must extend past the current PO expiry.',
        );
        expect(
            within(extendDialog).getByRole('button', {
                name: 'Keep current expiry',
            }),
        ).toHaveFocus();

        // Clicking a new validity chip dismisses the server error for po_validity_hours
        fireEvent.click(
            within(extendDialog).getByRole('button', { name: '72h' }),
        );
        expect(within(extendDialog).queryByRole('alert')).toBeNull();

        // Unmapped server error (status) renders top-of-form alert and focuses it
        rerender(
            <ExtendFuelPoDialog
                open
                request={activePetronRequest}
                busy={false}
                serverErrors={{
                    status: 'This fuel request has already been logged.',
                }}
                onClose={vi.fn()}
                onSubmit={vi.fn()}
            />,
        );

        const summaryAlert = within(extendDialog).getByRole('alert');
        expect(summaryAlert).toHaveAttribute('tabindex', '-1');
        expect(summaryAlert).toHaveTextContent(
            'This fuel request has already been logged.',
        );
        expect(summaryAlert).toHaveFocus();
    });

    it('ReissueFuelPoDialog requires reissue reason and non-Petron justification when switching to Other retail', () => {
        const onSubmit = vi.fn();

        render(
            <ReissueFuelPoDialog
                open
                request={verifiedPetronRequest}
                busy={false}
                onClose={vi.fn()}
                onSubmit={onSubmit}
            />,
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Reissue / change station',
        });
        expect(dialog).toHaveTextContent(/FPO-2026-0042.*permanently voided/i);

        fireEvent.click(
            within(dialog).getByRole('radio', { name: 'Other retail' }),
        );
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Void & reissue' }),
        );

        expect(onSubmit).not.toHaveBeenCalled();
        const reasonInput =
            within(dialog).getByLabelText(/Reason for reissue/i);
        expect(reasonInput).toHaveAttribute('aria-invalid', 'true');
        expect(reasonInput).toHaveFocus();

        fireEvent.change(reasonInput, {
            target: { value: 'Route diverted off NLEX' },
        });
        fireEvent.change(
            within(dialog).getByLabelText(/Non-Petron retail justification/i),
            { target: { value: 'No Petron branch within 20km of site' } },
        );
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Void & reissue' }),
        );

        expect(onSubmit).toHaveBeenCalledWith({
            fuel_source: 'other_retail',
            authorized_station_code: null,
            authorized_station_name: null,
            reason: 'Route diverted off NLEX',
            decision_reason: 'No Petron branch within 20km of site',
        });
    });

    it('CancelFuelRequestDialog focuses safe Keep active button, requires a reason, and submits', () => {
        const onSubmit = vi.fn();

        render(
            <CancelFuelRequestDialog
                open
                request={verifiedPetronRequest}
                busy={false}
                onClose={vi.fn()}
                onSubmit={onSubmit}
            />,
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Cancel PO FPO-2026-0042?',
        });
        expect(
            within(dialog).getByRole('button', { name: 'Keep active' }),
        ).toHaveFocus();
        expect(dialog).toHaveTextContent(/Void PO FPO-2026-0042/i);

        const reasonInput = within(dialog).getByLabelText(/^Reason/i);
        expect(reasonInput).toHaveAttribute('aria-invalid', 'false');

        fireEvent.click(
            within(dialog).getByRole('button', {
                name: 'Cancel authorization',
            }),
        );
        expect(onSubmit).not.toHaveBeenCalled();
        expect(reasonInput).toHaveAttribute('aria-invalid', 'true');
        expect(reasonInput).toHaveFocus();

        fireEvent.change(reasonInput, {
            target: { value: 'Dispatch job postponed to next week' },
        });
        fireEvent.click(
            within(dialog).getByRole('button', {
                name: 'Cancel authorization',
            }),
        );

        expect(onSubmit).toHaveBeenCalledWith(
            'Dispatch job postponed to next week',
        );
    });
});

describe('RecordProxyFuelLogDialog', () => {
    const verifiedPetronRequest = createTruckRequest({
        status: { value: 'verified', label: 'Verified' },
        fuel_source: {
            value: 'petron_partner',
            label: 'Petron partner (PO)',
            short_label: 'Petron PO',
        },
        authorized_station_code: 'PET-C5-BGC',
        authorized_station_name: 'Petron C-5 Diego Silang / Taguig',
        po_number: 'FPO-2026-0042',
    });

    const verifiedBowserRequest = createCraneRequest({
        status: { value: 'verified', label: 'Verified' },
        fuel_source: {
            value: 'on_site_bowser',
            label: 'On-site bowser / yard',
            short_label: 'On-site bowser',
        },
        authorized_station_code: 'BWS-YARD',
        authorized_station_name: 'Alibaton Balagtas Yard Tank',
        po_number: null,
    });

    it('validates required proxy_reason, quantity_litres, and receipt evidence with post-interaction aria-invalid and focus routing', () => {
        const onSubmit = vi.fn();

        render(
            <RecordProxyFuelLogDialog
                open
                request={verifiedPetronRequest}
                busy={false}
                onClose={vi.fn()}
                onSubmit={onSubmit}
            />,
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Record refuel (office proxy)',
        });

        const proxyReasonInput = within(dialog).getByLabelText(/Proxy reason/i);
        const quantityInput = within(dialog).getByLabelText(
            /Actual quantity \(L\)/i,
        );
        const odometerInput = within(dialog).getByLabelText(/Odometer \(km\)/i);
        const stationInput = within(dialog).getByLabelText(/Fuel station/i);
        const receiptNumberInput = within(dialog).getByLabelText(
            /Charge slip \/ Receipt #/i,
        );
        const noReceiptSelect =
            within(dialog).getByLabelText(/No receipt reason/i);

        // Initial state follows Modern Web Guidance: aria-invalid="false", no premature alerts or error IDs in aria-describedby.
        expect(proxyReasonInput).toHaveAttribute('aria-invalid', 'false');
        expect(quantityInput).toHaveAttribute('aria-invalid', 'false');
        expect(noReceiptSelect).toHaveAttribute('aria-invalid', 'false');
        expect(within(dialog).queryByRole('alert')).toBeNull();
        expect(proxyReasonInput.getAttribute('aria-describedby')).not.toContain(
            'error',
        );
        expect(quantityInput).toHaveAttribute('inputmode', 'decimal');
        expect(odometerInput).toHaveAttribute('inputmode', 'numeric');
        expect(stationInput).toHaveValue('Petron C-5 Diego Silang / Taguig');
        expect(receiptNumberInput).toHaveAttribute('autocorrect', 'off');
        expect(receiptNumberInput).toHaveAttribute('spellcheck', 'false');
        expect(dialog).toHaveTextContent(
            /leave blank if the Petron charge slip shows litres only/i,
        );
        expect(dialog).toHaveTextContent(/Last recorded: 45,000 km/i);

        // Submit empty -> focuses proxy_reason first and announces inline errors
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Record fuel log' }),
        );
        expect(onSubmit).not.toHaveBeenCalled();
        expect(proxyReasonInput).toHaveAttribute('aria-invalid', 'true');
        expect(quantityInput).toHaveAttribute('aria-invalid', 'true');
        expect(noReceiptSelect).toHaveAttribute('aria-invalid', 'true');
        expect(proxyReasonInput).toHaveFocus();
        expect(proxyReasonInput.getAttribute('aria-describedby')).toContain(
            'error',
        );

        // Fill proxy reason, submit with blank quantity -> focuses quantity
        fireEvent.change(proxyReasonInput, {
            target: {
                value: 'Operator phone battery died at Petron C-5; OR received via dispatch',
            },
        });
        expect(proxyReasonInput).toHaveAttribute('aria-invalid', 'false');

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Record fuel log' }),
        );
        expect(onSubmit).not.toHaveBeenCalled();
        expect(quantityInput).toHaveFocus();

        // Fill valid quantity + attach receipt file -> clears evidence error and submits multipart payload
        fireEvent.change(quantityInput, { target: { value: '215.5' } });
        fireEvent.change(odometerInput, { target: { value: '45400' } });
        fireEvent.change(receiptNumberInput, { target: { value: 'CS-1092' } });

        const file = new File(['dummy-image'], 'petron-slip.jpg', {
            type: 'image/jpeg',
        });
        const fileInput = within(dialog).getByLabelText(
            /Receipt \/ charge slip file/i,
        );
        fireEvent.change(fileInput, { target: { files: [file] } });

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Record fuel log' }),
        );

        expect(onSubmit).toHaveBeenCalledWith({
            proxy_reason:
                'Operator phone battery died at Petron C-5; OR received via dispatch',
            quantity_litres: '215.5',
            odometer_km: '45400',
            fuel_station: 'Petron C-5 Diego Silang / Taguig',
            receipt_number: 'CS-1092',
            receipt: file,
        });
    });

    it('pre-selects on_site_bowser with calm cue and Engine hours meter for bowser crane requests, and requires note when Other is selected', () => {
        const onSubmit = vi.fn();

        render(
            <RecordProxyFuelLogDialog
                open
                request={verifiedBowserRequest}
                busy={false}
                onClose={vi.fn()}
                onSubmit={onSubmit}
            />,
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Record refuel (office proxy)',
        });

        expect(
            within(dialog).getByTestId('proxy-bowser-receipt-cue'),
        ).toHaveTextContent(
            /Authorized on-site bowser — retail receipt not required/i,
        );
        const noReceiptSelect =
            within(dialog).getByLabelText(/No receipt reason/i);
        expect(noReceiptSelect).toHaveValue('on_site_bowser');

        const engineHoursInput = within(dialog).getByLabelText(/Engine hours/i);
        expect(dialog).toHaveTextContent(/Last recorded: 3,500 hrs/i);

        // Switching to "other" requires an explanation note
        fireEvent.change(noReceiptSelect, { target: { value: 'other' } });
        fireEvent.change(within(dialog).getByLabelText(/Proxy reason/i), {
            target: { value: 'Yard supervisor reported bowser reading' },
        });
        fireEvent.change(
            within(dialog).getByLabelText(/Actual quantity \(L\)/i),
            { target: { value: '175' } },
        );
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Record fuel log' }),
        );

        expect(onSubmit).not.toHaveBeenCalled();
        const noteInput = within(dialog).getByLabelText(
            /Explain why there is no receipt/i,
        );
        expect(noteInput).toHaveAttribute('aria-invalid', 'true');
        expect(noteInput).toHaveFocus();

        // Switch back to on_site_bowser and submit cleanly without a receipt file
        fireEvent.change(noReceiptSelect, {
            target: { value: 'on_site_bowser' },
        });
        fireEvent.change(engineHoursInput, { target: { value: '3512.5' } });
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Record fuel log' }),
        );

        expect(onSubmit).toHaveBeenCalledWith({
            proxy_reason: 'Yard supervisor reported bowser reading',
            quantity_litres: '175',
            hour_meter: '3512.5',
            fuel_station: 'Alibaton Balagtas Yard Tank',
            no_receipt_reason: 'on_site_bowser',
        });
    });

    it('surfaces mapped and unmapped server 422 errors inside Approve, Reissue, Cancel, and Proxy Log dialogs and clears mapped field errors on edit', () => {
        const truckRequest = createTruckRequest();
        const { rerender } = render(
            <ApproveReleaseFuelDialog
                open
                request={truckRequest}
                canVerify
                busy={false}
                serverErrors={{
                    external_po_number:
                        'This external PO number is already used.',
                }}
                onClose={vi.fn()}
                onSubmit={vi.fn()}
            />,
        );

        const approveDialog = screen.getByRole('dialog', {
            name: 'Approve & release fuel',
        });
        const extInput =
            within(approveDialog).getByLabelText(/External \/ paper PO/i);
        expect(extInput).toHaveAttribute('aria-invalid', 'true');
        expect(extInput).toHaveFocus();
        expect(within(approveDialog).getByRole('alert')).toHaveTextContent(
            'This external PO number is already used.',
        );

        fireEvent.change(extInput, { target: { value: 'PO-NEW-1' } });
        expect(extInput).toHaveAttribute('aria-invalid', 'false');
        expect(within(approveDialog).queryByRole('alert')).toBeNull();

        rerender(
            <ReissueFuelPoDialog
                open
                request={truckRequest}
                busy={false}
                serverErrors={{
                    status: 'Only verified requests can be reissued.',
                    reason: 'Give a reason for voiding.',
                }}
                onClose={vi.fn()}
                onSubmit={vi.fn()}
            />,
        );

        const reissueDialog = screen.getByRole('dialog', {
            name: 'Reissue / change station',
        });
        const reissueAlerts = within(reissueDialog).getAllByRole('alert');
        expect(reissueAlerts[0]).toHaveTextContent(
            'Only verified requests can be reissued.',
        );
        expect(reissueAlerts[0]).toHaveFocus();
        const reissueReason =
            within(reissueDialog).getByLabelText(/Reason for reissue/i);
        expect(reissueReason).toHaveAttribute('aria-invalid', 'true');

        fireEvent.change(reissueReason, {
            target: { value: 'Branch closed' },
        });
        expect(reissueReason).toHaveAttribute('aria-invalid', 'false');

        rerender(
            <CancelFuelRequestDialog
                open
                request={truckRequest}
                busy={false}
                serverErrors={{
                    status: 'Already logged.',
                }}
                onClose={vi.fn()}
                onSubmit={vi.fn()}
            />,
        );
        const cancelDialog = screen.getByRole('dialog', {
            name: 'Cancel FUEL-REQ-202?',
        });
        const cancelAlert = within(cancelDialog).getByRole('alert');
        expect(cancelAlert).toHaveTextContent('Already logged.');
        expect(cancelAlert).toHaveFocus();

        rerender(
            <RecordProxyFuelLogDialog
                open
                request={createCraneRequest({
                    status: { value: 'verified', label: 'Verified' },
                })}
                busy={false}
                serverErrors={{
                    quantity_litres: 'Fuel quantity must be greater than zero.',
                }}
                onClose={vi.fn()}
                onSubmit={vi.fn()}
            />,
        );
        const proxyDialog = screen.getByRole('dialog', {
            name: 'Record refuel (office proxy)',
        });
        const qtyInput = within(proxyDialog).getByLabelText(
            /Actual quantity \(L\)/i,
        );
        expect(qtyInput).toHaveAttribute('aria-invalid', 'true');
        expect(qtyInput).toHaveFocus();
        fireEvent.change(qtyInput, { target: { value: '120' } });
        expect(qtyInput).toHaveAttribute('aria-invalid', 'false');
    });

    it('submits optional dispensed_at as ISO-8601 when filled, omits it when blank, and focuses inline server dispensed_at errors', () => {
        const onSubmit = vi.fn();
        const { rerender } = render(
            <RecordProxyFuelLogDialog
                open
                request={verifiedPetronRequest}
                busy={false}
                onClose={vi.fn()}
                onSubmit={onSubmit}
            />,
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Record refuel (office proxy)',
        });
        const dispensedAtInput = within(dialog).getByLabelText(/Dispensed at/i);
        expect(dispensedAtInput).toHaveAttribute('type', 'datetime-local');
        expect(dispensedAtInput).toHaveAttribute('name', 'dispensed_at');
        expect(dispensedAtInput).toHaveAttribute('aria-invalid', 'false');

        // Persistent hint sits above the input so native pickers do not cover it.
        const hintId = dispensedAtInput.getAttribute('aria-describedby');
        expect(hintId).toBeTruthy();
        const hintEl = document.getElementById(hintId!);
        expect(hintEl).not.toBeNull();
        expect(hintEl).toHaveTextContent(/Petron PO expiry/i);
        expect(
            Boolean(
                hintEl!.compareDocumentPosition(dispensedAtInput) &
                Node.DOCUMENT_POSITION_FOLLOWING,
            ),
        ).toBe(true);

        const localPumpTime = '2026-12-02T10:30';
        const expectedIso = new Date(localPumpTime).toISOString();

        fireEvent.change(within(dialog).getByLabelText(/Proxy reason/i), {
            target: { value: 'Logged after shift from charge slip' },
        });
        fireEvent.change(
            within(dialog).getByLabelText(/Actual quantity \(L\)/i),
            { target: { value: '200' } },
        );
        fireEvent.change(dispensedAtInput, {
            target: { value: localPumpTime },
        });
        fireEvent.change(within(dialog).getByLabelText(/No receipt reason/i), {
            target: { value: 'receipt_lost' },
        });
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Record fuel log' }),
        );

        expect(onSubmit).toHaveBeenCalledWith({
            proxy_reason: 'Logged after shift from charge slip',
            quantity_litres: '200',
            fuel_station: 'Petron C-5 Diego Silang / Taguig',
            dispensed_at: expectedIso,
            no_receipt_reason: 'receipt_lost',
        });

        // Clearing dispensed_at omits the field from payload
        onSubmit.mockClear();
        fireEvent.change(dispensedAtInput, { target: { value: '' } });
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Record fuel log' }),
        );

        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('dispensed_at');

        // Server 422 dispensed_at error renders inline, links via aria-describedby, receives focus, and clears on edit
        rerender(
            <RecordProxyFuelLogDialog
                open
                request={verifiedPetronRequest}
                busy={false}
                serverErrors={{
                    dispensed_at:
                        'Dispensed time is after the Petron PO expiry window.',
                }}
                onClose={vi.fn()}
                onSubmit={onSubmit}
            />,
        );

        const updatedDialog = screen.getByRole('dialog', {
            name: 'Record refuel (office proxy)',
        });
        const updatedInput =
            within(updatedDialog).getByLabelText(/Dispensed at/i);
        expect(updatedInput).toHaveAttribute('aria-invalid', 'true');
        expect(updatedInput).toHaveFocus();
        const alert = within(updatedDialog).getByRole('alert');
        expect(alert).toHaveTextContent(
            'Dispensed time is after the Petron PO expiry window.',
        );
        expect(updatedInput.getAttribute('aria-describedby')).toContain(
            alert.id,
        );

        fireEvent.change(updatedInput, {
            target: { value: '2026-12-01T09:15' },
        });
        expect(updatedInput).toHaveAttribute('aria-invalid', 'false');
        expect(within(updatedDialog).queryByRole('alert')).toBeNull();
    });
});
