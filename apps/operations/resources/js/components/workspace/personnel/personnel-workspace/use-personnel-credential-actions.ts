import { router } from '@inertiajs/react';
import type { FormEvent } from 'react';
import type {
    PersonnelCredentialViewModel,
    WorkspaceUserViewModel,
} from '@/types/workspace';
import type { PersonnelWorkspaceInputs } from './personnel-workspace-inputs';
import type { PersonnelCredentialLocalState } from './use-personnel-credential-state';

export function usePersonnelCredentialActions({
    roster,
    setUploadTargetUserId,
    setUploadMode,
    editingTarget,
    setEditingTarget,
    replacingTarget,
    setReplacingTarget,
    deletingTarget,
    setDeletingTarget,
    setDeletingCred,
    setModalTrigger,
    visibleEntries,
    uploadTargetUser,
    uploadForm,
    editForm,
    replaceForm,
}: PersonnelWorkspaceInputs & PersonnelCredentialLocalState) {
    // It calls no hooks, so the React Compiler would skip it by default; this keeps the
    // memoization these values had when they were part of the compiled component.
    'use memo';

    const openUploadModal = (
        userId: number | null,
        mode: 'header' | 'row',
        trigger?: HTMLElement | null,
    ) => {
        setModalTrigger(trigger ?? null);
        const fallbackId =
            visibleEntries[0]?.user.id ?? roster?.people[0]?.id ?? null;
        setUploadMode(mode);
        setUploadTargetUserId(userId ?? fallbackId);
    };

    const handleUploadSubmit = (e: FormEvent) => {
        e.preventDefault();

        if (!uploadTargetUser) {
            return;
        }

        uploadForm.post(
            `/operations/users/${uploadTargetUser.id}/credentials`,
            {
                preserveScroll: true,
                forceFormData: true,
                onSuccess: () => {
                    setUploadTargetUserId(null);
                    uploadForm.reset();
                },
            },
        );
    };

    const handleOpenEdit = (
        user: WorkspaceUserViewModel,
        cred: PersonnelCredentialViewModel,
        trigger?: HTMLElement | null,
    ) => {
        setModalTrigger(trigger ?? null);
        setEditingTarget({ user, cred });
        editForm.setData({
            kind: cred.kind || 'driver_license',
            credential_type: cred.credential_type || '',
            credential_number: cred.credential_number || '',
            issuing_authority: cred.issuing_authority || '',
            issued_at: cred.issued_at || '',
            expires_at: cred.expires_at || '',
            notes: cred.notes || '',
            status: cred.status || 'active',
        });
    };

    const handleEditSubmit = (e: FormEvent) => {
        e.preventDefault();

        if (!editingTarget) {
            return;
        }

        editForm.patch(
            `/operations/users/${editingTarget.user.id}/credentials/${editingTarget.cred.id}`,
            {
                preserveScroll: true,
                onSuccess: () => {
                    setEditingTarget(null);
                    editForm.reset();
                },
            },
        );
    };

    const handleOpenReplace = (
        user: WorkspaceUserViewModel,
        cred: PersonnelCredentialViewModel,
        trigger?: HTMLElement | null,
    ) => {
        setModalTrigger(trigger ?? null);
        setReplacingTarget({ user, cred });
        replaceForm.setData({
            file: null,
            notes: cred.notes || '',
            expires_at: cred.expires_at || '',
        });
    };

    const handleReplaceSubmit = (e: FormEvent) => {
        e.preventDefault();

        if (!replacingTarget) {
            return;
        }

        replaceForm.post(
            `/operations/users/${replacingTarget.user.id}/credentials/${replacingTarget.cred.id}/replace`,
            {
                preserveScroll: true,
                forceFormData: true,
                onSuccess: () => {
                    setReplacingTarget(null);
                    replaceForm.reset();
                },
            },
        );
    };

    const confirmDelete = () => {
        if (!deletingTarget) {
            return;
        }

        setDeletingCred(true);
        router.delete(
            `/operations/users/${deletingTarget.user.id}/credentials/${deletingTarget.cred.id}`,
            {
                preserveScroll: true,
                onFinish: () => {
                    setDeletingCred(false);
                    setDeletingTarget(null);
                },
            },
        );
    };

    return {
        openUploadModal,
        handleUploadSubmit,
        handleOpenEdit,
        handleEditSubmit,
        handleOpenReplace,
        handleReplaceSubmit,
        confirmDelete,
    };
}

export type PersonnelCredentialActions = ReturnType<
    typeof usePersonnelCredentialActions
>;
