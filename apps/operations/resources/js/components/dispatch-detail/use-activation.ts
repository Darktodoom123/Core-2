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
              errors.personnel,
              errors.assets,
              errors.resources,
              errors.safety,
              errors.project_plan,
          )
        : null;
    const stale = attempted && errors.version !== undefined;

    const activate = () => {
        form.transform(() => ({ version: job.version }));
        form.post(`/operations/dispatch-jobs/${job.id}/activate`, {
            preserveScroll: true,
            onStart: () => setAttempted(true),
        });
    };

    const refresh = () => {
        setAttempted(false);
        form.clearErrors();
        router.reload({ only: ['job', 'activation', 'capabilities'] });
    };

    return { activate, refresh, processing: form.processing, error, stale };
}
