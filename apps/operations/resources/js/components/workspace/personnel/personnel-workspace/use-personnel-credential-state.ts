import { useForm } from '@inertiajs/react';
import { useMemo, useState } from 'react';
import { resolveSafeAttachmentUrl } from '@/lib/safe-url';
import type {
    PersonnelCredentialViewModel,
    WorkspaceUserViewModel,
} from '@/types/workspace';
import {
    credStatusRank,
    isNeedsAttentionCred,
} from './personnel-credential-helpers';
import type {
    ComplianceMatrixEntry,
    CredentialRowTarget,
    CredentialStatusFilter,
} from './personnel-credential-types';
import type { PersonnelWorkspaceInputs } from './personnel-workspace-inputs';

export function usePersonnelCredentialState({
    users,
    capabilities,
}: PersonnelWorkspaceInputs) {
    const canManage = capabilities.manage_users ?? false;
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] =
        useState<CredentialStatusFilter>('all');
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

    const allEntries = useMemo<ComplianceMatrixEntry[]>(() => {
        const entries: ComplianceMatrixEntry[] = [];

        for (const user of users) {
            const creds = user.credentials ?? [];

            if (creds.length === 0) {
                entries.push({
                    key: `missing-${user.id}`,
                    user,
                    cred: null,
                    group: 'needs_attention',
                    statusRank: 1,
                });
                continue;
            }

            for (const cred of creds) {
                entries.push({
                    key: `cred-${cred.id}`,
                    user,
                    cred,
                    group: isNeedsAttentionCred(cred)
                        ? 'needs_attention'
                        : 'current',
                    statusRank: credStatusRank(cred),
                });
            }
        }

        return entries.sort(
            (a, b) =>
                a.statusRank - b.statusRank ||
                a.user.name.localeCompare(b.user.name),
        );
    }, [users]);

    const searchedEntries = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();

        if (!query) {
            return allEntries;
        }

        return allEntries.filter(({ user, cred }) => {
            const nameMatch = user.name.toLowerCase().includes(query);
            const emailMatch = user.email.toLowerCase().includes(query);
            const roleMatch = (user.role_label ?? user.role ?? '')
                .toLowerCase()
                .includes(query);
            const empMatch = (user.profile?.employee_number ?? '')
                .toLowerCase()
                .includes(query);
            const credTypeMatch = (cred?.credential_type ?? '')
                .toLowerCase()
                .includes(query);
            const credNumMatch = (cred?.credential_number ?? '')
                .toLowerCase()
                .includes(query);
            const authorityMatch = (cred?.issuing_authority ?? '')
                .toLowerCase()
                .includes(query);

            return (
                nameMatch ||
                emailMatch ||
                roleMatch ||
                empMatch ||
                credTypeMatch ||
                credNumMatch ||
                authorityMatch
            );
        });
    }, [allEntries, searchQuery]);

    const filterCounts = useMemo(() => {
        let needsAttention = 0;
        let expiringSoon = 0;
        let valid = 0;

        for (const entry of searchedEntries) {
            if (!entry.cred || isNeedsAttentionCred(entry.cred)) {
                needsAttention += 1;
            } else if (entry.cred.validity_status === 'expiring_soon') {
                expiringSoon += 1;
            } else if (
                entry.cred.validity_status === 'valid' ||
                entry.cred.validity_status === 'no_expiration'
            ) {
                valid += 1;
            }
        }

        return {
            all: searchedEntries.length,
            needs_attention: needsAttention,
            expiring_soon: expiringSoon,
            valid,
        };
    }, [searchedEntries]);

    const visibleEntries = useMemo(() => {
        if (statusFilter === 'all') {
            return searchedEntries;
        }

        return searchedEntries.filter(({ cred }) => {
            if (statusFilter === 'needs_attention') {
                return !cred || isNeedsAttentionCred(cred);
            }

            if (statusFilter === 'expiring_soon') {
                return cred?.validity_status === 'expiring_soon';
            }

            return (
                cred !== null &&
                (cred.validity_status === 'valid' ||
                    cred.validity_status === 'no_expiration')
            );
        });
    }, [searchedEntries, statusFilter]);

    const needsAttentionEntries = useMemo(
        () =>
            visibleEntries.filter((entry) => entry.group === 'needs_attention'),
        [visibleEntries],
    );
    const currentEntries = useMemo(
        () => visibleEntries.filter((entry) => entry.group === 'current'),
        [visibleEntries],
    );

    const uploadTargetUser = useMemo(
        () =>
            uploadTargetUserId !== null
                ? (users.find((u) => u.id === uploadTargetUserId) ?? null)
                : null,
        [uploadTargetUserId, users],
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
        searchQuery,
        setSearchQuery,
        statusFilter,
        setStatusFilter,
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
        allEntries,
        searchedEntries,
        filterCounts,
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
