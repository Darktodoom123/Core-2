import { useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { useEffect, useReducer, useState } from 'react';
import { orderActionReducer } from './maintenance-order-action';
import type { FleetMaintenanceSectionProps } from './maintenance-order-action';

export function useFleetMaintenance({
    asset,
    canMaintain,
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

    const releaseForm = useForm({
        work_performed: '',
        parts: '',
        remarks: '',
        next_due_at: '',
    });

    const resetCompleteForm = () => {
        completeForm.reset();
        completeForm.clearErrors();
    };

    const resetReleaseForm = () => {
        releaseForm.reset();
        releaseForm.clearErrors();
    };

    useEffect(() => {
        dispatchOrderAction({ type: 'CLOSE' });
        completeForm.reset();
        completeForm.clearErrors();
        releaseForm.reset();
        releaseForm.clearErrors();
    }, [asset.id]); // eslint-disable-line react-hooks/exhaustive-deps

    const submitOpen = (e: FormEvent) => {
        e.preventDefault();
        openForm.transform((data) => ({
            ...data,
            next_due_at: data.next_due_at ? data.next_due_at : null,
        }));
        openForm.post(`/operations/assets/${asset.id}/maintenance`, {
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
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                dispatchOrderAction({ type: 'CLOSE' });
                resetCompleteForm();
                setSuccessMessage('Repair completion recorded.');
            },
        });
    };

    const submitRelease = (e: FormEvent, orderId: number) => {
        e.preventDefault();
        releaseForm.transform((data) => ({
            work_performed: data.work_performed
                .split('\n')
                .map((line) => line.trim())
                .filter((line) => line !== ''),
            parts: data.parts
                .split(',')
                .map((p) => p.trim())
                .filter((p) => p !== ''),
            remarks: data.remarks,
            next_due_at: data.next_due_at ? data.next_due_at : null,
        }));
        releaseForm.post(`/operations/maintenance/${orderId}/release`, {
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                dispatchOrderAction({ type: 'CLOSE' });
                resetReleaseForm();
                setSuccessMessage('Work order released after verification.');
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
    const releasingOrder =
        releasingOrderId !== null
            ? (asset.maintenance_work_orders.find(
                  (order) => order.id === releasingOrderId,
              ) ?? null)
            : null;

    const isOrderPostRepairVerified = (
        order: (typeof asset.maintenance_work_orders)[number],
    ): boolean => {
        const qualifyingInspection = order.completed_at
            ? [...(asset.inspections ?? [])]
                  .sort(
                      (a, b) =>
                          new Date(b.completed_at ?? 0).getTime() -
                              new Date(a.completed_at ?? 0).getTime() ||
                          b.id - a.id,
                  )
                  .find(
                      (i) =>
                          i.result === 'passed' &&
                          i.type === 'post_repair' &&
                          i.completed_at &&
                          new Date(i.completed_at).getTime() >=
                              new Date(order.completed_at!).getTime(),
                  )
            : null;
        const verifiedAt = qualifyingInspection?.completed_at
            ? new Date(qualifyingInspection.completed_at).getTime()
            : null;
        const hasSubsequentDefect =
            verifiedAt !== null &&
            (asset.inspections.some(
                (inspection) =>
                    inspection.result !== 'passed' &&
                    inspection.completed_at &&
                    (new Date(inspection.completed_at).getTime() > verifiedAt ||
                        (new Date(inspection.completed_at).getTime() ===
                            verifiedAt &&
                            inspection.id > qualifyingInspection!.id)),
            ) ||
                [
                    ...(asset.dvir_inspections ?? []),
                    ...(asset.latest_dvir ? [asset.latest_dvir] : []),
                ].some(
                    (dvir) =>
                        (dvir.has_defects || dvir.critical_defects_count > 0) &&
                        dvir.completed_at &&
                        new Date(dvir.completed_at).getTime() > verifiedAt,
                ));

        return Boolean(qualifyingInspection && !hasSubsequentDefect);
    };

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
        resetReleaseForm();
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
        releaseForm,
        resetCompleteForm,
        resetReleaseForm,
        submitOpen,
        submitComplete,
        submitRelease,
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
