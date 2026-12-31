import { router } from '@inertiajs/react';
import { ChevronLeft } from 'lucide-react';
import { Button } from '@/components/ui';
import { useOwner } from '@/hooks/use-kept-draft';
import { cn } from '@/lib/utils';
import type {
    FuelApprovePayload,
    FuelExtendPoPayload,
    FuelProxyLogPayload,
    FuelReissuePayload,
} from '../fuel-authorization-dialogs';
import { FuelRequestDetail } from '../fuel-request-detail';
import type { FuelReviewDecision } from '../fuel-request-detail';
import { rememberDecided } from './just-decided';
import type { FuelSurfaceState } from './use-fuel-surface';

export function FuelSurfaceDetail({ surface }: { surface: FuelSurfaceState }) {
    // Split out of FuelSurface, which React Compiler cannot compile (try/finally and throw inside try/catch), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        requests,
        capabilities,
        currentUserId,
        fuelConfig,
        query,
        pendingActionId,
        setPendingActionId,
        actionRevision,
        setActionRevision,
        serverErrors,
        setServerErrors,
        setMobileDetail,
        detailRef,
        selected,
        post,
        patch,
        select,
        closeDetail,
        backToResults,
        showMobileDetail,
    } = surface;
    const owner = useOwner();

    return (
        <>
            {selected && (
                <div
                    ref={detailRef}
                    tabIndex={-1}
                    className={cn(
                        'min-w-0 outline-none lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto',
                        !showMobileDetail && 'hidden lg:block',
                    )}
                >
                    <Button
                        variant="secondary"
                        className="mb-3 lg:hidden"
                        onClick={backToResults}
                    >
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                        Back to results
                    </Button>
                    <FuelRequestDetail
                        key={selected.id}
                        request={selected}
                        capabilities={capabilities}
                        fuelConfig={fuelConfig}
                        currentUserId={currentUserId}
                        pendingActionId={pendingActionId}
                        actionRevision={actionRevision}
                        serverErrors={serverErrors}
                        onClearServerErrors={() => setServerErrors({})}
                        onSelectRequest={(id, searchHint) => {
                            if (requests.some((req) => req.id === id)) {
                                select(id);
                            } else {
                                setServerErrors({});
                                setMobileDetail(true);
                                query.jumpToRequest(id, searchHint);
                            }
                        }}
                        onClose={closeDetail}
                        onTransition={(id, status, reason) =>
                            post(
                                `/operations/fuel-requests/${id}/status`,
                                { status, reason },
                                `${id}:${status}`,
                            )
                        }
                        onReview={(
                            id: number,
                            decision: FuelReviewDecision,
                            reason?: string,
                            authorization?: FuelApprovePayload,
                        ) =>
                            post(
                                `/operations/fuel-requests/${id}/review`,
                                {
                                    decision,
                                    ...(authorization ?? {}),
                                    ...(reason !== undefined ? { reason } : {}),
                                },
                                `${id}:${decision}`,
                                () => rememberDecided(id, owner),
                            )
                        }
                        onCancel={(id, reason) =>
                            post(
                                `/operations/fuel-requests/${id}/cancel`,
                                { reason },
                                `${id}:cancelled`,
                            )
                        }
                        onExtendPo={(
                            id: number,
                            payload: FuelExtendPoPayload,
                        ) =>
                            patch(
                                `/operations/fuel-requests/${id}/po-expiry`,
                                { ...payload },
                                `${id}:po-expiry`,
                            )
                        }
                        onReissue={(id: number, payload: FuelReissuePayload) =>
                            post(
                                `/operations/fuel-requests/${id}/reissue`,
                                { ...payload },
                                `${id}:reissue`,
                            )
                        }
                        onProxyLog={(
                            id: number,
                            payload: FuelProxyLogPayload,
                        ) => {
                            const formPayload: Record<string, string | File> = {
                                proxy_reason: payload.proxy_reason,
                                quantity_litres: payload.quantity_litres,
                            };

                            if (payload.odometer_km) {
                                formPayload.odometer_km = payload.odometer_km;
                            }

                            if (payload.hour_meter) {
                                formPayload.hour_meter = payload.hour_meter;
                            }

                            if (payload.total_cost) {
                                formPayload.total_cost = payload.total_cost;
                            }

                            if (payload.fuel_station) {
                                formPayload.fuel_station = payload.fuel_station;
                            }

                            if (payload.dispensed_at) {
                                formPayload.dispensed_at = payload.dispensed_at;
                            }

                            if (payload.receipt_number) {
                                formPayload.receipt_number =
                                    payload.receipt_number;
                            }

                            if (payload.receipt) {
                                formPayload.receipt = payload.receipt;
                            } else if (payload.no_receipt_reason) {
                                formPayload.no_receipt_reason =
                                    payload.no_receipt_reason;

                                if (payload.no_receipt_note) {
                                    formPayload.no_receipt_note =
                                        payload.no_receipt_note;
                                }
                            }

                            if (payload.remarks) {
                                formPayload.remarks = payload.remarks;
                            }

                            router.post(
                                `/operations/fuel-requests/${id}/proxy-log`,
                                formPayload,
                                {
                                    forceFormData: true,
                                    preserveScroll: true,
                                    onStart: () => {
                                        setServerErrors({});
                                        setPendingActionId(`${id}:proxy-log`);
                                    },
                                    onSuccess: () => {
                                        setServerErrors({});
                                        setActionRevision((rev) => rev + 1);
                                    },
                                    onError: (errors) =>
                                        setServerErrors(
                                            errors as Record<string, string>,
                                        ),
                                    onFinish: () => setPendingActionId(null),
                                },
                            );
                        }}
                        onReviewReceipt={(logId) =>
                            post(
                                `/operations/fuel-logs/${logId}/receipt-review`,
                                { note: undefined },
                                `log:${logId}:receipt-review`,
                            )
                        }
                        onReviewAnomaly={(logId, note) =>
                            post(
                                `/operations/fuel-logs/${logId}/anomaly-review`,
                                { note: note?.trim() || undefined },
                                `log:${logId}:anomaly-review`,
                            )
                        }
                    />
                </div>
            )}
        </>
    );
}
