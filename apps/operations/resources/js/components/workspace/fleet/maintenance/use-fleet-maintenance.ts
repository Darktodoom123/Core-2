import { useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { useEffect, useReducer, useState } from 'react';
import { isWorkOrderPostRepairVerified } from '@/components/workspace/fleet/detail-pane/fleet-detail-pane-helpers';
import { FLEET_SAVE_PROPS } from '@/components/workspace/fleet/fleet-helpers';
import { orderActionReducer } from './maintenance-order-action';
import type { FleetMaintenanceSectionProps } from './maintenance-order-action';
import { toReleasableOrder } from './post-repair-check';

export function useFleetMaintenance({
    asset,
    canMaintain,
    onStepSaved,
}: FleetMaintenanceSectionProps) {
    // Split out of FleetMaintenanceSection, which React Compiler cannot compile (logical/ternary test blocks), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const [showOpenForm, setShowOpenForm] = useState(false);
    const [activeOrderAction, dispatchOrderAction] = useReducer(
        orderActionReducer,
        null,
    );
    const completingOrderId =
        activeOrderAction?.mode === 'complete'
            ? activeOrderAction.orderId
            : null;
    const releasingOrderId =
        activeOrderAction?.mode === 'release'
            ? activeOrderAction.orderId
            : null;
    const [successMessage, setSuccessMessage] = useState<string | null>(null);

    const openForm = useForm({
        defect: '',
        dispatch_blocking: true,
        next_due_at: '',
        remarks: '',
    });

    const [nowMs] = useState(() => Date.now());
    const completeForm = useForm({
        work_performed: '',
        parts: '',
        remarks: '',
        completed_at: '',
        next_due_at: '',
    });

    const resetCompleteForm = () => {
        completeForm.reset();
        completeForm.clearErrors();
    };

    useEffect(() => {
        dispatchOrderAction({ type: 'CLOSE' });
        completeForm.reset();
        completeForm.clearErrors();
    }, [asset.id]); // eslint-disable-line react-hooks/exhaustive-deps

    const submitOpen = (e: FormEvent) => {
        e.preventDefault();
        openForm.transform((data) => ({
            ...data,
            next_due_at: data.next_due_at ? data.next_due_at : null,
        }));
        openForm.post(`/operations/assets/${asset.id}/maintenance`, {
            only: FLEET_SAVE_PROPS,
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                setShowOpenForm(false);
                openForm.reset();
                setSuccessMessage('Maintenance work order opened.');
            },
        });
    };

    const submitComplete = (e: FormEvent, orderId: number) => {
        e.preventDefault();
        completeForm.transform((data) => ({
            work_performed: data.work_performed
                .split('\n')
                .map((line) => line.trim())
                .filter((line) => line !== ''),
            parts: data.parts
                .split(',')
                .map((p) => p.trim())
                .filter((p) => p !== ''),
            remarks: data.remarks,
            completed_at: data.completed_at ? data.completed_at : null,
            next_due_at: data.next_due_at ? data.next_due_at : null,
        }));
        completeForm.post(`/operations/maintenance/${orderId}/complete`, {
            only: FLEET_SAVE_PROPS,
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                dispatchOrderAction({ type: 'CLOSE' });
                resetCompleteForm();
                setSuccessMessage('Repair completion recorded.');
                onStepSaved?.();
            },
        });
    };

    const sortedMaintenanceOrders = [...asset.maintenance_work_orders].sort(
        (a, b) => {
            const priority = (
                order: (typeof asset.maintenance_work_orders)[number],
            ) => (order.released_at ? 2 : order.dispatch_blocking ? 0 : 1);
            const priorityDifference = priority(a) - priority(b);

            if (priorityDifference !== 0) {
                return priorityDifference;
            }

            const aDate = new Date(
                a.created_at ?? a.completed_at ?? a.released_at ?? 0,
            ).getTime();
            const bDate = new Date(
                b.created_at ?? b.completed_at ?? b.released_at ?? 0,
            ).getTime();

            return bDate - aDate || b.id - a.id;
        },
    );

    const openCount = asset.maintenance_work_orders.filter(
        (order) => !order.released_at,
    ).length;
    const hasOverduePmBlocker = Boolean(
        asset.dispatchability?.blockers?.some(
            (blocker) => blocker.code === 'preventive_maintenance',
        ),
    );
    const blockingOpenCount = asset.maintenance_work_orders.filter(
        (order) => !order.released_at && order.dispatch_blocking,
    ).length;

    const completingOrder =
        completingOrderId !== null
            ? (asset.maintenance_work_orders.find(
                  (order) => order.id === completingOrderId,
              ) ?? null)
            : null;
    const orderToRelease = asset.maintenance_work_orders.find(
        (order) => order.id === releasingOrderId,
    );
    const releasingOrder = orderToRelease
        ? toReleasableOrder(orderToRelease, asset)
        : null;

    const isOrderPostRepairVerified = (
        order: (typeof asset.maintenance_work_orders)[number],
    ): boolean => isWorkOrderPostRepairVerified(order, asset);

    const releasingOrderVerified = releasingOrder
        ? isOrderPostRepairVerified(releasingOrder)
        : false;

    const openWorkOrderDialog = () => {
        setSuccessMessage(null);
        openForm.clearErrors();
        setShowOpenForm(true);
    };

    const closeWorkOrderDialog = () => {
        setShowOpenForm(false);
    };

    const closeCompleteDialog = () => {
        dispatchOrderAction({ type: 'CLOSE' });
        resetCompleteForm();
    };

    const closeReleaseDialog = () => {
        dispatchOrderAction({ type: 'CLOSE' });
    };

    return {
        asset,
        canMaintain,
        showOpenForm,
        setShowOpenForm,
        activeOrderAction,
        dispatchOrderAction,
        completingOrderId,
        releasingOrderId,
        successMessage,
        setSuccessMessage,
        openForm,
        nowMs,
        completeForm,
        resetCompleteForm,
        submitOpen,
        submitComplete,
        sortedMaintenanceOrders,
        openCount,
        hasOverduePmBlocker,
        blockingOpenCount,
        completingOrder,
        releasingOrder,
        isOrderPostRepairVerified,
        releasingOrderVerified,
        openWorkOrderDialog,
        closeWorkOrderDialog,
        closeCompleteDialog,
        closeReleaseDialog,
    };
}

export type FleetMaintenanceState = ReturnType<typeof useFleetMaintenance>;
