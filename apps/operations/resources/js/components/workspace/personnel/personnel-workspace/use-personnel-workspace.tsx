import { router, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    Download,
    Eye,
    FileText,
    Pencil,
    Plus,
    RefreshCw,
    ShieldAlert,
    ShieldCheck,
    Trash2,
    User as UserIcon,
} from 'lucide-react';
import type { FormEvent } from 'react';
import { useMemo, useState } from 'react';
import {
    Button,
    RowActions,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui';
import { AVAILABILITY_LABELS } from '@/components/workspace/personnel/personnel-profile-modal';
import { formatDate } from '@/lib/formatters';
import { resolveSafeAttachmentUrl } from '@/lib/safe-url';
import { cn } from '@/lib/utils';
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
    PersonnelWorkspaceSectionProps,
} from './personnel-credential-types';

export function usePersonnelWorkspace({
    users,
    capabilities,
    embedded = false,
}: PersonnelWorkspaceSectionProps) {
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

    const openUploadModal = (
        userId: number | null,
        mode: 'header' | 'row',
        trigger?: HTMLElement | null,
    ) => {
        setModalTrigger(trigger ?? null);
        const fallbackId = searchedEntries[0]?.user.id ?? users[0]?.id ?? null;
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

    const renderValidityBadge = (cred: PersonnelCredentialViewModel) => {
        switch (cred.validity_status) {
            case 'valid':
                return (
                    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-success-strong">
                        <ShieldCheck
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                        />
                        Valid
                    </span>
                );
            case 'expiring_soon':
                return (
                    <span className="inline-flex items-center gap-1 rounded-full border border-warning/30 bg-warning-soft px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-warning-strong">
                        <AlertTriangle
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                        />
                        Expiring soon
                    </span>
                );
            case 'expired':
                return (
                    <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-danger">
                        <ShieldAlert
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                        />
                        Expired
                    </span>
                );
            case 'revoked':
                return (
                    <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-danger">
                        Revoked
                    </span>
                );
            case 'superseded':
                return (
                    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-ink-soft">
                        Superseded
                    </span>
                );
            case 'no_expiration':
            default:
                return (
                    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-ink-soft">
                        No expiration date
                    </span>
                );
        }
    };

    const personnelOverview = useMemo(() => {
        const allCredentials = users.flatMap((user) => user.credentials ?? []);
        const expired = allCredentials.filter(
            (credential) => credential.validity_status === 'expired',
        ).length;
        const expiringSoon = allCredentials.filter(
            (credential) => credential.validity_status === 'expiring_soon',
        ).length;
        const missing = users.filter(
            (user) => (user.credentials ?? []).length === 0,
        ).length;

        return {
            people: users.length,
            credentials: allCredentials.length,
            expired,
            expiringSoon,
            missing,
        };
    }, [users]);

    const renderGroupTable = (
        headingId: string,
        title: string,
        dotClassName: string,
        entries: ComplianceMatrixEntry[],
    ) => {
        if (entries.length === 0) {
            return null;
        }

        return (
            <div className="border-t border-line first:border-t-0">
                <div className="flex items-center justify-between border-b border-line bg-surface-subtle/80 px-4 py-2">
                    <div className="flex items-center gap-2">
                        <span
                            aria-hidden="true"
                            className={cn('h-2 w-2 rounded-full', dotClassName)}
                        />
                        <h4
                            id={headingId}
                            className="text-xs font-semibold text-ink"
                        >
                            {title}
                        </h4>
                    </div>
                    <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-medium text-ink-soft tabular-nums ring-1 ring-line">
                        {entries.length}
                    </span>
                </div>

                <div
                    role="region"
                    aria-labelledby={headingId}
                    tabIndex={0}
                    className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring"
                >
                    <Table
                        density="compact"
                        stack
                        stickyHeader
                        className="lg:table-fixed"
                        containerClassName="border-0 rounded-none overflow-x-visible"
                        aria-labelledby={headingId}
                    >
                        <colgroup className="hidden lg:table-column-group">
                            <col className="w-[13%]" />
                            <col className="w-[20%]" />
                            <col className="w-[24%]" />
                            <col className="w-[15%]" />
                            <col className="w-[12%]" />
                            {canManage && <col className="w-[16%]" />}
                        </colgroup>
                        <TableHeader>
                            <TableRow hoverable={false}>
                                <TableHead scope="col">Status</TableHead>
                                <TableHead scope="col">
                                    Person &amp; role
                                </TableHead>
                                <TableHead scope="col">
                                    Credential &amp; number
                                </TableHead>
                                <TableHead scope="col">
                                    Issued / expires
                                </TableHead>
                                <TableHead scope="col">Document</TableHead>
                                {canManage && (
                                    <TableHead
                                        scope="col"
                                        className="text-right"
                                    >
                                        Actions
                                    </TableHead>
                                )}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {entries.map(({ key, user, cred }) => {
                                const rowAccent =
                                    !cred ||
                                    cred.validity_status === 'expired' ||
                                    cred.validity_status === 'revoked'
                                        ? 'bg-danger-row/60'
                                        : cred.validity_status ===
                                            'expiring_soon'
                                          ? 'bg-warning-soft/35'
                                          : '';

                                return (
                                    <TableRow
                                        key={key}
                                        hoverable
                                        data-testid={
                                            cred
                                                ? `credential-card-${cred.id}`
                                                : `missing-credential-${user.id}`
                                        }
                                        className={cn(rowAccent)}
                                    >
                                        <TableCell
                                            label="Status"
                                            className="align-top whitespace-nowrap"
                                        >
                                            {cred ? (
                                                renderValidityBadge(cred)
                                            ) : (
                                                <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-danger">
                                                    <ShieldAlert
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                    Missing
                                                </span>
                                            )}
                                        </TableCell>

                                        <TableCell
                                            label="Person & role"
                                            className="align-top"
                                        >
                                            <div className="min-w-0">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="font-semibold text-ink">
                                                        {user.name}
                                                    </span>
                                                    {!user.is_active && (
                                                        <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-soft ring-1 ring-line">
                                                            Suspended
                                                        </span>
                                                    )}
                                                    {user.profile
                                                        ?.availability_status &&
                                                        user.profile
                                                            .availability_status !==
                                                            'available' && (
                                                            <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning-strong ring-1 ring-warning/30">
                                                                {AVAILABILITY_LABELS[
                                                                    user.profile
                                                                        .availability_status
                                                                ] ??
                                                                    user.profile
                                                                        .availability_status}
                                                            </span>
                                                        )}
                                                </div>
                                                <p className="mt-0.5 text-xs text-ink-soft">
                                                    {user.role_label ??
                                                        user.role}
                                                    {user.profile
                                                        ?.employee_number
                                                        ? ` · #${user.profile.employee_number}`
                                                        : ''}
                                                </p>
                                                {canManage && (
                                                    <button
                                                        type="button"
                                                        className="mt-1 inline-flex min-h-9 items-center gap-1 rounded-md text-xs font-medium text-ink-soft underline-offset-2 hover:text-ink hover:underline focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                                        aria-label={`Edit personnel profile for ${user.name}`}
                                                        onClick={(event) => {
                                                            setModalTrigger(
                                                                event.currentTarget,
                                                            );
                                                            setProfileTarget(
                                                                user,
                                                            );
                                                        }}
                                                    >
                                                        <UserIcon
                                                            className="h-3.5 w-3.5"
                                                            aria-hidden="true"
                                                        />
                                                        Edit profile
                                                    </button>
                                                )}
                                            </div>
                                        </TableCell>

                                        <TableCell
                                            label="Credential & number"
                                            className="align-top"
                                        >
                                            {cred ? (
                                                <div className="min-w-0 space-y-0.5">
                                                    <p className="font-semibold text-ink">
                                                        {cred.credential_type}
                                                    </p>
                                                    <p className="text-xs text-ink-soft">
                                                        <span className="font-mono font-medium text-ink">
                                                            {
                                                                cred.credential_number
                                                            }
                                                        </span>
                                                        <span
                                                            aria-hidden="true"
                                                            className="mx-1.5"
                                                        >
                                                            &bull;
                                                        </span>
                                                        <span>
                                                            {cred.issuing_authority ||
                                                                'Unknown'}
                                                        </span>
                                                    </p>
                                                    {cred.notes && (
                                                        <p className="text-xs text-ink-soft">
                                                            {cred.notes}
                                                        </p>
                                                    )}
                                                </div>
                                            ) : (
                                                <div className="min-w-0">
                                                    <p className="font-medium text-ink">
                                                        No credentials on file
                                                    </p>
                                                    <p className="mt-0.5 text-xs text-ink-soft">
                                                        {canManage
                                                            ? 'Add a verified license, operator certification, or safety qualification.'
                                                            : 'No regulatory credentials have been recorded for this person.'}
                                                    </p>
                                                </div>
                                            )}
                                        </TableCell>

                                        <TableCell
                                            label="Issued / expires"
                                            className="align-top text-xs whitespace-nowrap text-ink-soft tabular-nums"
                                        >
                                            {cred ? (
                                                <dl className="space-y-0.5">
                                                    <div>
                                                        <dt className="inline font-medium text-ink">
                                                            Issued:{' '}
                                                        </dt>
                                                        <dd className="inline">
                                                            {cred.issued_at
                                                                ? formatDate(
                                                                      cred.issued_at,
                                                                  )
                                                                : 'N/A'}
                                                        </dd>
                                                    </div>
                                                    <div>
                                                        <dt className="inline font-medium text-ink">
                                                            Expires:{' '}
                                                        </dt>
                                                        <dd className="inline">
                                                            {cred.expires_at
                                                                ? formatDate(
                                                                      cred.expires_at,
                                                                  )
                                                                : 'No expiration date'}
                                                        </dd>
                                                    </div>
                                                </dl>
                                            ) : (
                                                <span aria-label="Not recorded">
                                                    —
                                                </span>
                                            )}
                                        </TableCell>

                                        <TableCell
                                            label="Document"
                                            className="align-top text-xs"
                                        >
                                            {cred ? (
                                                cred.attachment ? (
                                                    <div className="space-y-1">
                                                        <div className="flex flex-wrap items-center gap-1.5 text-ink-soft">
                                                            <FileText
                                                                className="h-3.5 w-3.5 shrink-0"
                                                                aria-hidden="true"
                                                            />
                                                            <span className="font-medium break-all text-ink">
                                                                {
                                                                    cred
                                                                        .attachment
                                                                        .original_filename
                                                                }
                                                            </span>
                                                            <span className="tabular-nums">
                                                                (
                                                                {Math.round(
                                                                    cred
                                                                        .attachment
                                                                        .size_bytes /
                                                                        1024,
                                                                )}{' '}
                                                                KB)
                                                            </span>
                                                        </div>
                                                        <div className="flex flex-wrap items-center gap-3">
                                                            <button
                                                                type="button"
                                                                onClick={(
                                                                    e,
                                                                ) => {
                                                                    setModalTrigger(
                                                                        e.currentTarget,
                                                                    );
                                                                    setPreviewCred(
                                                                        cred,
                                                                    );
                                                                }}
                                                                aria-label={`Preview ${cred.credential_type} for ${user.name}`}
                                                                className="inline-flex min-h-7 items-center gap-1 rounded-sm font-semibold text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-focus-ring"
                                                                data-testid={`preview-credential-${cred.id}`}
                                                            >
                                                                <Eye
                                                                    className="h-3.5 w-3.5"
                                                                    aria-hidden="true"
                                                                />
                                                                Preview
                                                            </button>
                                                            {(() => {
                                                                const safeDownloadUrl =
                                                                    resolveSafeAttachmentUrl(
                                                                        cred
                                                                            .attachment
                                                                            .download_url,
                                                                    );

                                                                return safeDownloadUrl ? (
                                                                    <a
                                                                        href={
                                                                            safeDownloadUrl
                                                                        }
                                                                        aria-label={`Download ${cred.credential_type} for ${user.name}`}
                                                                        className="inline-flex min-h-7 items-center gap-1 rounded-sm font-semibold text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-focus-ring"
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        data-testid={`download-credential-${cred.id}`}
                                                                    >
                                                                        <Download
                                                                            className="h-3.5 w-3.5"
                                                                            aria-hidden="true"
                                                                        />
                                                                        Download
                                                                    </a>
                                                                ) : (
                                                                    <span
                                                                        className="inline-flex min-h-7 items-center gap-1 text-ink-soft"
                                                                        data-testid={`download-credential-blocked-${cred.id}`}
                                                                    >
                                                                        Download
                                                                        unavailable
                                                                    </span>
                                                                );
                                                            })()}
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <span className="text-ink-soft italic">
                                                        No file attachment
                                                    </span>
                                                )
                                            ) : (
                                                <span
                                                    className="text-ink-soft"
                                                    aria-label="No document"
                                                >
                                                    —
                                                </span>
                                            )}
                                        </TableCell>

                                        {canManage && (
                                            <TableCell
                                                label="Actions"
                                                className="text-right align-top"
                                            >
                                                {cred ? (
                                                    <div className="flex flex-nowrap items-center justify-end gap-1.5">
                                                        {cred.attachment && (
                                                            <Button
                                                                size="sm"
                                                                variant="secondary"
                                                                aria-label={`Replace file for ${cred.credential_type} (${user.name})`}
                                                                onClick={(e) =>
                                                                    handleOpenReplace(
                                                                        user,
                                                                        cred,
                                                                        e.currentTarget,
                                                                    )
                                                                }
                                                                data-testid={`replace-credential-${cred.id}`}
                                                            >
                                                                <RefreshCw
                                                                    className="mr-1 h-3.5 w-3.5"
                                                                    aria-hidden="true"
                                                                />
                                                                Replace file
                                                            </Button>
                                                        )}
                                                        <Button
                                                            size="sm"
                                                            variant="secondary"
                                                            aria-label={`Edit ${cred.credential_type} for ${user.name}`}
                                                            onClick={(e) =>
                                                                handleOpenEdit(
                                                                    user,
                                                                    cred,
                                                                    e.currentTarget,
                                                                )
                                                            }
                                                            data-testid={`edit-credential-${cred.id}`}
                                                        >
                                                            <Pencil
                                                                className="mr-1 h-3.5 w-3.5"
                                                                aria-hidden="true"
                                                            />
                                                            Edit
                                                        </Button>
                                                        <RowActions
                                                            label={`More actions for ${cred.credential_type} (${user.name})`}
                                                            triggerTestId={`more-credential-actions-${cred.id}`}
                                                            items={[
                                                                {
                                                                    id: 'remove',
                                                                    label: 'Remove credential',
                                                                    tone: 'danger',
                                                                    'data-testid': `delete-credential-${cred.id}`,
                                                                    icon: (
                                                                        <Trash2
                                                                            className="h-3.5 w-3.5"
                                                                            aria-hidden="true"
                                                                        />
                                                                    ),
                                                                    onSelect:
                                                                        () => {
                                                                            setDeletingTarget(
                                                                                {
                                                                                    user,
                                                                                    cred,
                                                                                },
                                                                            );
                                                                        },
                                                                },
                                                            ]}
                                                        />
                                                    </div>
                                                ) : (
                                                    <Button
                                                        size="sm"
                                                        variant="secondary"
                                                        aria-label={`Add compliance credential for ${user.name}`}
                                                        onClick={(e) =>
                                                            openUploadModal(
                                                                user.id,
                                                                'row',
                                                                e.currentTarget,
                                                            )
                                                        }
                                                    >
                                                        <Plus
                                                            className="mr-1 h-3.5 w-3.5"
                                                            aria-hidden="true"
                                                        />
                                                        Add Credential
                                                    </Button>
                                                )}
                                            </TableCell>
                                        )}
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </div>
            </div>
        );
    };

    return {
        users,
        capabilities,
        embedded,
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
        openUploadModal,
        handleUploadSubmit,
        handleOpenEdit,
        handleEditSubmit,
        handleOpenReplace,
        handleReplaceSubmit,
        confirmDelete,
        renderValidityBadge,
        personnelOverview,
        renderGroupTable,
    };
}

export type PersonnelWorkspaceState = ReturnType<typeof usePersonnelWorkspace>;
