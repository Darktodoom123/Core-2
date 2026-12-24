import { router } from '@inertiajs/react';
import { useState } from 'react';
import { BreakGlassDialog } from '@/components/ui';
import type { AssetViewModel } from '@/types/workspace';

const REASON_MIN = 6;

/**
 * Break-glass safety lockdown (F09 Class C; Design.md, "Break-glass"): it
 * lists what happens, requires a reason (min 6 chars) and typed asset code,
 * and confirms with a solid red button. Matches `AdminOverrideController::safetyLockdownAsset`.
 */
export function SafetyLockdownDialog({
    asset,
    hasActiveSos,
    onSkipToSos,
    onClose,
}: {
    asset: Pick<AssetViewModel, 'id' | 'code' | 'name'>;
    hasActiveSos?: boolean;
    onSkipToSos?: () => void;
    /** Called after cancel or success; the caller returns focus to its trigger. */
    onClose: () => void;
}) {
    const [busy, setBusy] = useState(false);
    const [serverError, setServerError] = useState<string | null>(null);

    const submit = ({ reason }: { reason: string }) => {
        if (busy) {
            return;
        }

        setBusy(true);
        setServerError(null);
        router.post(
            `/operations/admin/assets/${asset.id}/safety-lockdown`,
            { reason },
            {
                preserveScroll: true,
                preserveState: true,
                onSuccess: () => onClose(),
                onError: (errors) => {
                    const record = errors as Record<string, string | undefined>;
                    setServerError(
                        record.reason ??
                            record.message ??
                            'Could not place this asset under safety lockdown.',
                    );
                },
                onFinish: () => setBusy(false),
            },
        );
    };

    return (
        <BreakGlassDialog
            open
            onClose={onClose}
            title={`Lock down ${asset.code}?`}
            consequence={`${asset.name}. To lift this lockdown, complete a new passing workshop inspection after the lockdown and then change the asset status.`}
            impactItems={[
                `${asset.code} is taken off every dispatch it is on now.`,
                'Its status becomes Unavailable, so it cannot be assigned.',
                'The lockdown and your reason are recorded in the audit trail.',
            ]}
            confirmIdentifier={asset.code}
            identifierLabel={`Type ${asset.code} to confirm`}
            reasonLabel="Reason (required)"
            reasonPlaceholder="What is wrong, e.g. hydraulic leak on the boom, cracked outrigger weld"
            minReasonLength={REASON_MIN}
            safeLabel="Keep asset in service"
            confirmLabel={busy ? 'Locking down…' : `Lock down ${asset.code}`}
            auditNote="This is audited."
            busy={busy}
            serverError={serverError}
            hasActiveSos={hasActiveSos}
            onSkipToSos={onSkipToSos}
            onConfirm={submit}
        />
    );
}
