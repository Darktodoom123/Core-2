import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApproveReleaseFuelDialog } from '@/components/workspace/fuel/approve-release-fuel-dialog';
import { FuelApproveDraftNote } from '@/components/workspace/fuel/use-fuel-approve-draft';
import type { FuelRequestViewModel } from '@/types/workspace';

let nextId = 900;

function truckRequest(id = nextId++): FuelRequestViewModel {
    return {
        id,
        reference: `FUEL-${id}`,
        requester: { id: 20, name: 'Driver Charlie' },
        job: null,
        asset: {
            id: 2,
            code: 'TRK-202',
            name: 'Isuzu 10-Wheeler',
            kind: 'truck',
            meter_type: 'odometer',
        },
        quantity_litres: '220',
        fuel_type: 'diesel',
        purpose: 'NLEX quarry haul',
        status: { value: 'submitted', label: 'Submitted' },
        logs: [],
    } as unknown as FuelRequestViewModel;
}

function screenOf(
    request: FuelRequestViewModel,
    open: boolean,
    onSubmit = vi.fn(),
) {
    return (
        <>
            <FuelApproveDraftNote requestId={request.id} dialogOpen={open} />
            <ApproveReleaseFuelDialog
                open={open}
                request={request}
                canVerify
                busy={false}
                onClose={vi.fn()}
                onSubmit={onSubmit}
            />
        </>
    );
}

const paperPo = () => screen.getByRole('textbox', { name: /PO/ });
const RESTORED = /What you entered before is filled in again/;
const KEPT = /Your unfinished approval is kept/;

function typeAndLeave(request: FuelRequestViewModel) {
    const view = render(screenOf(request, true));
    expect(screen.queryByText(RESTORED)).not.toBeInTheDocument();
    fireEvent.change(paperPo(), { target: { value: 'PO-2026-0142' } });
    fireEvent.click(screen.getByRole('button', { name: /24h/ }));
    // Opening an SOS replaces the page without closing the dialog.
    view.unmount();
}

describe('approving fuel, interrupted by an SOS', () => {
    it('is filled in again on return, says so, and submits what was typed', () => {
        const request = truckRequest();
        const onSubmit = vi.fn();
        typeAndLeave(request);

        const { rerender } = render(screenOf(request, false, onSubmit));
        expect(screen.getByText(KEPT)).toBeInTheDocument();

        rerender(screenOf(request, true, onSubmit));
        expect(screen.getByText(RESTORED)).toBeInTheDocument();
        expect(paperPo()).toHaveValue('PO-2026-0142');

        fireEvent.click(
            screen.getByRole('button', { name: 'Approve & release' }),
        );
        expect(onSubmit).toHaveBeenCalledWith(
            expect.objectContaining({
                po_validity_hours: 24,
                external_po_number: 'PO-2026-0142',
            }),
        );
    });

    it('mentions the kept approval only once the dialog is closed', () => {
        const request = truckRequest();
        render(screenOf(request, true));
        fireEvent.change(paperPo(), { target: { value: 'PO-1' } });

        expect(screen.queryByText(KEPT)).not.toBeInTheDocument();
    });

    it('belongs to one request', () => {
        typeAndLeave(truckRequest(91));
        render(screenOf(truckRequest(9), true));

        expect(paperPo()).toHaveValue('');
        expect(screen.queryByText(KEPT)).not.toBeInTheDocument();
    });

    it('is forgotten once the dialog closes: saved or cancelled', () => {
        const request = truckRequest();
        typeAndLeave(request);

        const { rerender } = render(screenOf(request, true));
        rerender(screenOf(request, false));
        expect(screen.queryByText(KEPT)).not.toBeInTheDocument();

        rerender(screenOf(request, true));
        expect(paperPo()).toHaveValue('');
        expect(screen.queryByText(RESTORED)).not.toBeInTheDocument();
    });

    it('gives way when somebody else has decided the request', () => {
        const request = truckRequest();
        typeAndLeave(request);

        const decided = {
            ...request,
            status: { value: 'approved', label: 'Approved' },
        } as FuelRequestViewModel;
        const { rerender } = render(screenOf(decided, false));
        expect(screen.queryByText(KEPT)).not.toBeInTheDocument();

        rerender(screenOf(request, true));
        expect(paperPo()).toHaveValue('');
    });

    it('keeps nothing when nothing was changed', () => {
        const request = truckRequest();
        render(screenOf(request, true)).unmount();
        render(screenOf(request, false));

        expect(screen.queryByText(KEPT)).not.toBeInTheDocument();
    });
});
