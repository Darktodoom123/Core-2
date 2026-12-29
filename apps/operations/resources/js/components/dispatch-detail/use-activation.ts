import { router, useForm, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { craneErrors } from '@/lib/crane-type';
import type { DispatchDetailPageProps } from '@/types/workspace';
import type { CraneTypeConfirmation } from '@/types/workspace-planning';
import { firstErrorMessage } from './dispatch-detail-helpers';

/**
 * Activation request for the job page: posts the current version, keeps the
 * server's refusal (stale version or a blocker) and offers a refresh.
 */
export function useActivation(job: DispatchDetailPageProps['job']) {
    const form = useForm({ version: job.version });
    const { errors } = usePage().props;
    const [attempted, setAttempted] = useState(false);
    const error = attempted
        ? firstErrorMessage(
              errors.version,
              errors.status,
              errors.resource_requirements,
              errors.personnel,
              errors.assets,
              errors.resources,
              errors.safety,
              errors.project_plan,
          )
        : null;
    const stale = attempted && errors.version !== undefined;
    // v3 F34b lists every blocker the server found, not just the first.
    const blockers = attempted
        ? (
              [
                  errors.status,
                  errors.resource_requirements,
                  errors.personnel,
                  errors.assets,
                  errors.resources,
                  errors.safety,
                  errors.project_plan,
              ] as unknown[]
          )
              .flat()
              .filter(
                  (message): message is string =>
                      typeof message === 'string' && message !== '',
              )
        : [];
    const dismiss = () => {
        setAttempted(false);
        form.clearErrors();
    };

    const activate = (options?: {
        confirmations?: CraneTypeConfirmation[];
        /** Closes the dialog; not called while it has a crane check to show. */
        onClose?: () => void;
    }) => {
        const confirmations = options?.confirmations ?? [];
        let asksForCrane = false;

        form.transform(() => ({
            version: job.version,
            ...(confirmations.length > 0 && {
                crane_type_confirmations: confirmations,
            }),
        }));
        form.post(`/operations/dispatch-jobs/${job.id}/activate`, {
            preserveScroll: true,
            onStart: () => setAttempted(true),
            onError: (refused) => {
                asksForCrane = craneErrors(refused).length > 0;
            },
            onFinish: () => {
                if (!asksForCrane) {
                    options?.onClose?.();
                }
            },
        });
    };

    const refresh = () => {
        setAttempted(false);
        form.clearErrors();
        router.reload({ only: ['job', 'activation', 'capabilities'] });
    };

    return {
        activate,
        refresh,
        dismiss,
        processing: form.processing,
        error,
        stale,
        blockers,
        craneRefusal: attempted ? craneErrors(errors) : [],
    };
}
