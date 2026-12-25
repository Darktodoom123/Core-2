import {
    ApproveReleaseFuelDialog,
    CancelFuelRequestDialog,
    ExtendFuelPoDialog,
    RecordProxyFuelLogDialog,
    ReissueFuelPoDialog,
} from '../fuel-authorization-dialogs';
import type { FuelRequestDetailState } from './use-fuel-request-detail';

export function FuelRequestDialogs({
    state,
}: {
    state: FuelRequestDetailState;
}) {
    const {
        request,
        capabilities,
        fuelConfig,
        onCancel,
        onExtendPo,
        onReissue,
        onProxyLog,
        serverErrors,
        activeDialog,
        isPending,
        decide,
        closeDialog,
    } = state;

    return (
        <>
            <ApproveReleaseFuelDialog
                open={activeDialog === 'approve'}
                request={request}
                fuelConfig={fuelConfig}
                canVerify={capabilities.verify_fuel}
                busy={isPending('approved')}
                serverErrors={
                    activeDialog === 'approve' ? serverErrors : undefined
                }
                onClose={closeDialog}
                onSubmit={(payload) => {
                    decide('approved', payload.reason, payload);
                }}
            />
            <ExtendFuelPoDialog
                open={activeDialog === 'extend'}
                request={request}
                fuelConfig={fuelConfig}
                busy={isPending('po-expiry')}
                serverErrors={
                    activeDialog === 'extend' ? serverErrors : undefined
                }
                onClose={closeDialog}
                onSubmit={(payload) => {
                    onExtendPo?.(request.id, payload);
                }}
            />
            <ReissueFuelPoDialog
                open={activeDialog === 'reissue'}
                request={request}
                fuelConfig={fuelConfig}
                busy={isPending('reissue')}
                serverErrors={
                    activeDialog === 'reissue' ? serverErrors : undefined
                }
                onClose={closeDialog}
                onSubmit={(payload) => {
                    onReissue?.(request.id, payload);
                }}
            />
            <RecordProxyFuelLogDialog
                open={activeDialog === 'proxy-log'}
                request={request}
                busy={isPending('proxy-log')}
                serverErrors={
                    activeDialog === 'proxy-log' ? serverErrors : undefined
                }
                onClose={closeDialog}
                onSubmit={(payload) => {
                    onProxyLog?.(request.id, payload);
                }}
            />
            <CancelFuelRequestDialog
                open={activeDialog === 'cancel'}
                request={request}
                busy={isPending('cancelled')}
                serverErrors={
                    activeDialog === 'cancel' ? serverErrors : undefined
                }
                onClose={closeDialog}
                onSubmit={(cancelReason) => {
                    onCancel?.(request.id, cancelReason);
                }}
            />
        </>
    );
}
