import type { FuelRequestViewModel } from '@/types/workspace';
import type { FuelProxyLogPayload } from '../fuel-dialog-shared';

export interface RecordProxyFuelLogDialogProps {
    open: boolean;
    request: FuelRequestViewModel;
    busy: boolean;
    serverErrors?: Record<string, string>;
    onClose: () => void;
    onSubmit: (payload: FuelProxyLogPayload) => void;
}
