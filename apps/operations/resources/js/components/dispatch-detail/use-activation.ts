import { router, useForm, usePage } from '@inertiajs/react';
import { useState } from 'react';
import type { DispatchDetailPageProps } from '@/types/workspace';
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
        onFinish?: () => void;
        onSuccess?: () => void;
        onError?: () => void;
    }) => {
        form.transform(() => ({ version: job.version }));
        form.post(`/operations/dispatch-jobs/${job.id}/activate`, {
            preserveScroll: true,
            onStart: () => setAttempted(true),
            onSuccess: () => options?.onSuccess?.(),
            onError: () => options?.onError?.(),
            onFinish: () => options?.onFinish?.(),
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
    };
}
