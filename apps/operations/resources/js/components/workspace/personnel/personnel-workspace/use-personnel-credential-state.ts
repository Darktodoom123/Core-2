import { useForm } from '@inertiajs/react';
import { useMemo, useState } from 'react';
import { resolveSafeAttachmentUrl } from '@/lib/safe-url';
import type {
    PersonnelCredentialViewModel,
    WorkspaceUserViewModel,
} from '@/types/workspace';
import { isNeedsAttentionCred } from './personnel-credential-helpers';
import type {
    ComplianceMatrixEntry,
    CredentialRowTarget,
} from './personnel-credential-types';
import type { PersonnelWorkspaceInputs } from './personnel-workspace-inputs';
import { usePersonnelRoster } from './use-personnel-roster';

export function usePersonnelCredentialState({
    users,
    capabilities,
}: PersonnelWorkspaceInputs) {
    const canManage = capabilities.manage_users ?? false;
    const rosterState = usePersonnelRoster(users);
    const { roster } = rosterState;
    const [previewCred, setPreviewCred] =
        useState<PersonnelCredentialViewModel | null>(null);
    const safePreviewAttachmentUrl = resolveSafeAttachmentUrl(
        previewCred?.attachment?.download_url,
    );
    const [uploadTargetUserId, setUploadTargetUserId] = useState<number | null>(
        null,
    );
    const [uploadMode, setUploadMode] = useState<'header' | 'row'>('header');
    const [editingTarget, setEditingTarget] =
        useState<CredentialRowTarget | null>(null);
    const [replacingTarget, setReplacingTarget] =
        useState<CredentialRowTarget | null>(null);
    const [deletingTarget, setDeletingTarget] =
        useState<CredentialRowTarget | null>(null);
    const [deletingCred, setDeletingCred] = useState(false);
    const [modalTrigger, setModalTrigger] = useState<HTMLElement | null>(null);
    const [profileTarget, setProfileTarget] =
        useState<WorkspaceUserViewModel | null>(null);

    const visibleEntries = useMemo<ComplianceMatrixEntry[]>(
        () =>
            (roster?.data ?? []).map(({ credential_id, user }) => {
                const cred =
                    user.credentials?.find(
                        (credential) => credential.id === credential_id,
                    ) ?? null;

                return {
                    key: cred ? `cred-${cred.id}` : `missing-${user.id}`,
                    user,
                    cred,
                    group:
                        !cred || isNeedsAttentionCred(cred)
                            ? 'needs_attention'
                            : 'current',
                };
            }),
        [roster],
    );

    const needsAttentionEntries = useMemo(
        () =>
            visibleEntries.filter((entry) => entry.group === 'needs_attention'),
        [visibleEntries],
    );
    const currentEntries = useMemo(
        () => visibleEntries.filter((entry) => entry.group === 'current'),
        [visibleEntries],
    );

    const people = roster?.people;
    const uploadTargetUser = useMemo(
        () =>
            people?.find((person) => person.id === uploadTargetUserId) ?? null,
        [uploadTargetUserId, people],
    );

    const uploadForm = useForm<{
        kind: string;
        credential_type: string;
        credential_number: string;
        issuing_authority: string;
        issued_at: string;
        expires_at: string;
        notes: string;
        file: File | null;
    }>({
        kind: 'driver_license',
        credential_type: '',
        credential_number: '',
        issuing_authority: '',
        issued_at: '',
        expires_at: '',
        notes: '',
        file: null,
    });

    const editForm = useForm<{
        kind: string;
        credential_type: string;
        credential_number: string;
        issuing_authority: string;
        issued_at: string;
        expires_at: string;
        notes: string;
        status: string;
    }>({
        kind: 'driver_license',
        credential_type: '',
        credential_number: '',
        issuing_authority: '',
        issued_at: '',
        expires_at: '',
        notes: '',
        status: 'active',
    });

    const replaceForm = useForm<{
        file: File | null;
        notes: string;
        expires_at: string;
    }>({
        file: null,
        notes: '',
        expires_at: '',
    });

    return {
        canManage,
        ...rosterState,
        previewCred,
        setPreviewCred,
        safePreviewAttachmentUrl,
        uploadTargetUserId,
        setUploadTargetUserId,
        uploadMode,
        setUploadMode,
        editingTarget,
        setEditingTarget,
        replacingTarget,
        setReplacingTarget,
        deletingTarget,
        setDeletingTarget,
        deletingCred,
        setDeletingCred,
        modalTrigger,
        setModalTrigger,
        profileTarget,
        setProfileTarget,
        visibleEntries,
        needsAttentionEntries,
        currentEntries,
        uploadTargetUser,
        uploadForm,
        editForm,
        replaceForm,
    };
}

export type PersonnelCredentialLocalState = ReturnType<
    typeof usePersonnelCredentialState
>;
