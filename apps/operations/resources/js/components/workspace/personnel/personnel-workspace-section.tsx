import { router, useForm } from '@inertiajs/react';
import {
    AlertTriangle,
    Download,
    Eye,
    FileText,
    Pencil,
    Plus,
    RefreshCw,
    Search,
    ShieldAlert,
    ShieldCheck,
    Trash2,
    User as UserIcon,
} from 'lucide-react';
import type { FormEvent } from 'react';
import React, { useMemo, useState } from 'react';
import {
    Button,
    DestructiveDialog,
    EmptyState,
    Modal,
    RowActions,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    buttonVariants,
} from '@/components/ui';
import {
    FilterBar,
    SectionCard,
    SectionCardHeader,
} from '@/components/ui/surface';
import {
    AVAILABILITY_LABELS,
    PersonnelProfileModal,
} from '@/components/workspace/personnel/personnel-profile-modal';
import { formatDate } from '@/lib/formatters';
import { resolveSafeAttachmentUrl } from '@/lib/safe-url';
import { cn } from '@/lib/utils';
import type {
    AuditEventViewModel,
    PersonnelCredentialViewModel,
    WorkspaceCapabilities,
    WorkspaceUserViewModel,
} from '@/types/workspace';

export interface PersonnelWorkspaceSectionProps {
    users: WorkspaceUserViewModel[];
    capabilities: WorkspaceCapabilities;
    auditEvents?: AuditEventViewModel[];
    embedded?: boolean;
}

type CredentialStatusFilter =
    'all' | 'needs_attention' | 'expiring_soon' | 'valid';

interface ComplianceMatrixEntry {
    key: string;
    user: WorkspaceUserViewModel;
    cred: PersonnelCredentialViewModel | null;
    group: 'needs_attention' | 'current';
    statusRank: number;
}

interface CredentialRowTarget {
    user: WorkspaceUserViewModel;
    cred: PersonnelCredentialViewModel;
}

const CREDENTIAL_KINDS = [
    { value: 'driver_license', label: 'Driver License (LTO Professional)' },
    {
        value: 'operator_certification',
        label: 'Operator Certification (TESDA NC-II/NC-III)',
    },
    { value: 'qualification', label: 'Safety / Medical / DPWH Qualification' },
];

function FieldError({ id, message }: { id: string; message?: string }) {
    if (!message) {
        return null;
    }

    return (
        <p
            id={id}
            role="alert"
            className="mt-1 text-xs font-medium text-danger"
        >
            {message}
        </p>
    );
}

function isNeedsAttentionCred(cred: PersonnelCredentialViewModel): boolean {
    return (
        cred.validity_status === 'expired' || cred.validity_status === 'revoked'
    );
}

function credStatusRank(cred: PersonnelCredentialViewModel): number {
    switch (cred.validity_status) {
        case 'expired':
            return 0;
        case 'revoked':
            return 2;
        case 'expiring_soon':
            return 3;
        case 'valid':
            return 4;
        case 'no_expiration':
            return 5;
        case 'superseded':
        default:
            return 6;
    }
}

export function PersonnelWorkspaceSection({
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

    return (
        <div className={embedded ? 'space-y-4' : 'space-y-4 p-4 md:p-6'}>
            {!embedded && (
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="text-xl font-bold tracking-tight text-ink">
                            Personnel Registry &amp; Compliance Credentials
                        </h2>
                        <p className="text-sm text-ink-soft">
                            Maintain driver licenses, heavy equipment operator
                            certifications, and regulatory qualification
                            documents.
                        </p>
                    </div>
                </div>
            )}

            <section
                aria-label="Personnel overview"
                className="flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-line py-2.5 text-sm"
            >
                <p className="inline-flex items-baseline gap-1.5">
                    <span
                        className="font-semibold text-ink tabular-nums"
                        data-testid="personnel-overview-people"
                    >
                        {personnelOverview.people}
                    </span>
                    <span className="text-ink-soft">people</span>
                </p>
                <span
                    aria-hidden="true"
                    className="hidden h-4 border-l border-line sm:block"
                />
                <p className="inline-flex items-baseline gap-1.5">
                    <span
                        className="font-semibold text-ink tabular-nums"
                        data-testid="personnel-overview-credentials"
                    >
                        {personnelOverview.credentials}
                    </span>
                    <span className="text-ink-soft">credentials on file</span>
                </p>
                <span
                    aria-hidden="true"
                    className="hidden h-4 border-l border-line sm:block"
                />
                <p
                    className="inline-flex flex-wrap items-baseline gap-x-1.5"
                    data-testid="personnel-overview-review"
                >
                    <span className="text-ink-soft">Needs review:</span>
                    <span
                        className={cn(
                            'font-medium tabular-nums',
                            personnelOverview.expired > 0
                                ? 'text-danger'
                                : 'text-ink',
                        )}
                    >
                        {personnelOverview.expired} expired
                    </span>
                    <span aria-hidden="true" className="text-ink-soft">
                        ·
                    </span>
                    <span
                        className={cn(
                            'font-medium tabular-nums',
                            personnelOverview.expiringSoon > 0
                                ? 'text-warning-strong'
                                : 'text-ink',
                        )}
                    >
                        {personnelOverview.expiringSoon} expiring soon
                    </span>
                    {personnelOverview.missing > 0 && (
                        <>
                            <span aria-hidden="true" className="text-ink-soft">
                                ·
                            </span>
                            <span className="font-medium text-danger tabular-nums">
                                {personnelOverview.missing} missing
                            </span>
                        </>
                    )}
                </p>
            </section>

            <SectionCard>
                <SectionCardHeader
                    headingLevel={3}
                    title={
                        <span id="personnel-credentials-heading">
                            Compliance Credentials
                        </span>
                    }
                    description={
                        <>
                            <span>
                                Licenses, certifications, and supporting
                                documents.
                            </span>{' '}
                            <span className="block sm:inline">
                                Core HR is meant to own these records. They are
                                maintained in Core-2 for now.
                            </span>
                        </>
                    }
                    actions={
                        canManage && users.length > 0 ? (
                            <Button
                                size="sm"
                                variant="primary"
                                onClick={(e) =>
                                    openUploadModal(
                                        null,
                                        'header',
                                        e.currentTarget,
                                    )
                                }
                                data-testid="add-credential-button"
                            >
                                <Plus
                                    className="mr-1.5 h-4 w-4"
                                    aria-hidden="true"
                                />
                                Add Credential
                            </Button>
                        ) : undefined
                    }
                />

                {users.length > 0 && (
                    <FilterBar
                        label="Filter credentials by status"
                        className="justify-between gap-3"
                    >
                        <div className="flex flex-wrap items-center gap-1.5">
                            {(
                                [
                                    ['all', 'All'],
                                    ['needs_attention', 'Needs attention'],
                                    ['expiring_soon', 'Expiring soon'],
                                    ['valid', 'Valid'],
                                ] as const
                            ).map(([key, label]) => {
                                const active = statusFilter === key;

                                return (
                                    <button
                                        key={key}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() => setStatusFilter(key)}
                                        className={cn(
                                            'inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring lg:min-h-9',
                                            active
                                                ? key === 'needs_attention'
                                                    ? 'border-danger/40 bg-danger-soft font-semibold text-danger'
                                                    : 'border-border-control bg-surface font-semibold text-ink shadow-2xs'
                                                : 'border-line bg-surface text-ink-soft hover:text-ink',
                                        )}
                                    >
                                        <span>{label}</span>
                                        <span className="tabular-nums">
                                            {filterCounts[key]}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        <div className="relative w-full sm:w-72">
                            <Search
                                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                                aria-hidden="true"
                            />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search personnel..."
                                className="min-h-11 w-full rounded-lg border border-line bg-surface py-1.5 pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden lg:min-h-9"
                                aria-label="Search personnel"
                            />
                        </div>
                    </FilterBar>
                )}

                {users.length === 0 ? (
                    <EmptyState
                        icon={UserIcon}
                        title="No personnel to review"
                        message="Personnel records will appear here when they are added to the workspace."
                        compact
                    />
                ) : visibleEntries.length === 0 ? (
                    <EmptyState
                        icon={UserIcon}
                        title="No matching personnel or credentials"
                        message={
                            searchQuery.trim()
                                ? `No personnel or credentials match “${searchQuery.trim()}”.`
                                : 'No credentials match this status filter.'
                        }
                        primaryAction={
                            <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                    setSearchQuery('');
                                    setStatusFilter('all');
                                }}
                            >
                                Clear filters
                            </Button>
                        }
                        compact
                    />
                ) : (
                    <div>
                        {renderGroupTable(
                            'personnel-needs-attention-heading',
                            'Needs attention (Expired or missing)',
                            'bg-danger-solid',
                            needsAttentionEntries,
                        )}
                        {renderGroupTable(
                            'personnel-current-heading',
                            'Current & expiring soon',
                            'bg-success-strong',
                            currentEntries,
                        )}
                    </div>
                )}
            </SectionCard>

            {/* Upload Modal */}
            {uploadTargetUser && (
                <Modal
                    open
                    returnFocusTo={modalTrigger}
                    onClose={() => {
                        if (!uploadForm.processing) {
                            setUploadTargetUserId(null);
                        }
                    }}
                    title={`Add Credential for ${uploadTargetUser.name}`}
                    size="md"
                    footer={
                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={uploadForm.processing}
                                onClick={() => setUploadTargetUserId(null)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                form="add-credential-form"
                                variant="primary"
                                disabled={uploadForm.processing}
                            >
                                {uploadForm.processing
                                    ? 'Saving...'
                                    : 'Save credential'}
                            </Button>
                        </div>
                    }
                >
                    <form
                        id="add-credential-form"
                        onSubmit={handleUploadSubmit}
                        className="space-y-4"
                    >
                        {uploadMode === 'header' && users.length > 1 && (
                            <div>
                                <label
                                    htmlFor="upload-personnel-user"
                                    className="block text-xs font-semibold text-ink"
                                >
                                    Personnel member
                                </label>
                                <select
                                    id="upload-personnel-user"
                                    value={uploadTargetUser.id}
                                    onChange={(e) =>
                                        setUploadTargetUserId(
                                            Number(e.target.value),
                                        )
                                    }
                                    className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                >
                                    {users.map((u) => (
                                        <option key={u.id} value={u.id}>
                                            {u.name} ({u.role_label ?? u.role})
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                        <div>
                            <label
                                htmlFor="credential-kind"
                                className="block text-xs font-semibold text-ink"
                            >
                                Credential Kind
                            </label>
                            <select
                                id="credential-kind"
                                aria-invalid={Boolean(uploadForm.errors.kind)}
                                aria-describedby={
                                    uploadForm.errors.kind
                                        ? 'credential-kind-error'
                                        : undefined
                                }
                                value={uploadForm.data.kind}
                                onChange={(e) =>
                                    uploadForm.setData('kind', e.target.value)
                                }
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            >
                                {CREDENTIAL_KINDS.map((k) => (
                                    <option key={k.value} value={k.value}>
                                        {k.label}
                                    </option>
                                ))}
                            </select>
                            <FieldError
                                id="credential-kind-error"
                                message={uploadForm.errors.kind}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="credential-type"
                                className="block text-xs font-semibold text-ink"
                            >
                                Credential Type / Title
                            </label>
                            <input
                                id="credential-type"
                                aria-invalid={Boolean(
                                    uploadForm.errors.credential_type,
                                )}
                                aria-describedby={
                                    uploadForm.errors.credential_type
                                        ? 'credential-type-error'
                                        : undefined
                                }
                                type="text"
                                required
                                value={uploadForm.data.credential_type}
                                onChange={(e) =>
                                    uploadForm.setData(
                                        'credential_type',
                                        e.target.value,
                                    )
                                }
                                placeholder="e.g. Heavy Mobile Crane NC-III"
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="credential-type-error"
                                message={uploadForm.errors.credential_type}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="credential-number"
                                className="block text-xs font-semibold text-ink"
                            >
                                Credential / License Number
                            </label>
                            <input
                                id="credential-number"
                                aria-invalid={Boolean(
                                    uploadForm.errors.credential_number,
                                )}
                                aria-describedby={
                                    uploadForm.errors.credential_number
                                        ? 'credential-number-error'
                                        : undefined
                                }
                                type="text"
                                required
                                value={uploadForm.data.credential_number}
                                onChange={(e) =>
                                    uploadForm.setData(
                                        'credential_number',
                                        e.target.value,
                                    )
                                }
                                placeholder="e.g. TESDA-NC3-99120"
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="credential-number-error"
                                message={uploadForm.errors.credential_number}
                            />
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                                <label
                                    htmlFor="credential-authority"
                                    className="block text-xs font-semibold text-ink"
                                >
                                    Issuing Authority
                                </label>
                                <input
                                    id="credential-authority"
                                    aria-invalid={Boolean(
                                        uploadForm.errors.issuing_authority,
                                    )}
                                    aria-describedby={
                                        uploadForm.errors.issuing_authority
                                            ? 'credential-authority-error'
                                            : undefined
                                    }
                                    type="text"
                                    value={uploadForm.data.issuing_authority}
                                    onChange={(e) =>
                                        uploadForm.setData(
                                            'issuing_authority',
                                            e.target.value,
                                        )
                                    }
                                    placeholder="e.g. TESDA Central Office"
                                    className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                />
                                <FieldError
                                    id="credential-authority-error"
                                    message={
                                        uploadForm.errors.issuing_authority
                                    }
                                />
                            </div>
                            <div>
                                <label
                                    htmlFor="credential-issued-at"
                                    className="block text-xs font-semibold text-ink"
                                >
                                    Issued Date
                                </label>
                                <input
                                    id="credential-issued-at"
                                    aria-invalid={Boolean(
                                        uploadForm.errors.issued_at,
                                    )}
                                    aria-describedby={
                                        uploadForm.errors.issued_at
                                            ? 'credential-issued-at-error'
                                            : undefined
                                    }
                                    type="date"
                                    value={uploadForm.data.issued_at}
                                    onChange={(e) =>
                                        uploadForm.setData(
                                            'issued_at',
                                            e.target.value,
                                        )
                                    }
                                    className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                />
                                <FieldError
                                    id="credential-issued-at-error"
                                    message={uploadForm.errors.issued_at}
                                />
                            </div>
                        </div>
                        <div>
                            <label
                                htmlFor="credential-expires-at"
                                className="block text-xs font-semibold text-ink"
                            >
                                Expiration Date
                            </label>
                            <input
                                id="credential-expires-at"
                                aria-invalid={Boolean(
                                    uploadForm.errors.expires_at,
                                )}
                                aria-describedby={
                                    uploadForm.errors.expires_at
                                        ? 'credential-expires-at-error'
                                        : undefined
                                }
                                type="date"
                                value={uploadForm.data.expires_at}
                                onChange={(e) =>
                                    uploadForm.setData(
                                        'expires_at',
                                        e.target.value,
                                    )
                                }
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="credential-expires-at-error"
                                message={uploadForm.errors.expires_at}
                            />
                            <span className="mt-0.5 block text-[11px] text-ink-soft">
                                Leave blank if no expiration date is specified.
                            </span>
                        </div>
                        <div>
                            <label
                                htmlFor="credential-file"
                                className="block text-xs font-semibold text-ink"
                            >
                                Attachment File (PDF, PNG, JPEG &le; 10MB)
                            </label>
                            <input
                                id="credential-file"
                                aria-invalid={Boolean(uploadForm.errors.file)}
                                aria-describedby={
                                    uploadForm.errors.file
                                        ? 'credential-file-error'
                                        : undefined
                                }
                                type="file"
                                accept="application/pdf,image/png,image/jpeg"
                                onChange={(e) =>
                                    uploadForm.setData(
                                        'file',
                                        e.target.files?.[0] ?? null,
                                    )
                                }
                                className="mt-1 min-h-11 w-full text-xs text-ink-soft focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="credential-file-error"
                                message={uploadForm.errors.file}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="credential-notes"
                                className="block text-xs font-semibold text-ink"
                            >
                                Operational Notes / Conditions
                            </label>
                            <textarea
                                id="credential-notes"
                                aria-invalid={Boolean(uploadForm.errors.notes)}
                                aria-describedby={
                                    uploadForm.errors.notes
                                        ? 'credential-notes-error'
                                        : undefined
                                }
                                value={uploadForm.data.notes}
                                onChange={(e) =>
                                    uploadForm.setData('notes', e.target.value)
                                }
                                rows={2}
                                placeholder="Optional restrictions or endorsement details..."
                                className="mt-1 min-h-20 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="credential-notes-error"
                                message={uploadForm.errors.notes}
                            />
                        </div>
                    </form>
                </Modal>
            )}

            {profileTarget && (
                <PersonnelProfileModal
                    user={profileTarget}
                    returnFocusTo={modalTrigger}
                    onClose={() => setProfileTarget(null)}
                />
            )}

            {/* Edit Metadata & Status Modal */}
            {editingTarget && (
                <Modal
                    open
                    returnFocusTo={modalTrigger}
                    onClose={() => {
                        if (!editForm.processing) {
                            setEditingTarget(null);
                        }
                    }}
                    title="Edit Credential Metadata"
                    description={`${editingTarget.user.name} · ${editingTarget.cred.credential_number}`}
                    size="md"
                    footer={
                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={editForm.processing}
                                onClick={() => setEditingTarget(null)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                form="edit-credential-form"
                                variant="primary"
                                disabled={editForm.processing}
                            >
                                {editForm.processing
                                    ? 'Saving...'
                                    : 'Update credential'}
                            </Button>
                        </div>
                    }
                >
                    <form
                        id="edit-credential-form"
                        onSubmit={handleEditSubmit}
                        className="space-y-4"
                    >
                        <div>
                            <label
                                htmlFor="edit-credential-status"
                                className="block text-xs font-semibold text-ink"
                            >
                                Credential Status
                            </label>
                            <select
                                id="edit-credential-status"
                                aria-invalid={Boolean(editForm.errors.status)}
                                aria-describedby={
                                    editForm.errors.status
                                        ? 'edit-credential-status-error'
                                        : undefined
                                }
                                value={editForm.data.status}
                                onChange={(e) =>
                                    editForm.setData('status', e.target.value)
                                }
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            >
                                <option value="active">Active</option>
                                <option value="revoked">Revoked</option>
                                <option value="superseded">Superseded</option>
                            </select>
                            <FieldError
                                id="edit-credential-status-error"
                                message={editForm.errors.status}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="edit-credential-type"
                                className="block text-xs font-semibold text-ink"
                            >
                                Credential Type / Title
                            </label>
                            <input
                                id="edit-credential-type"
                                aria-invalid={Boolean(
                                    editForm.errors.credential_type,
                                )}
                                aria-describedby={
                                    editForm.errors.credential_type
                                        ? 'edit-credential-type-error'
                                        : undefined
                                }
                                type="text"
                                required
                                value={editForm.data.credential_type}
                                onChange={(e) =>
                                    editForm.setData(
                                        'credential_type',
                                        e.target.value,
                                    )
                                }
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="edit-credential-type-error"
                                message={editForm.errors.credential_type}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="edit-credential-number"
                                className="block text-xs font-semibold text-ink"
                            >
                                Credential / License Number
                            </label>
                            <input
                                id="edit-credential-number"
                                aria-invalid={Boolean(
                                    editForm.errors.credential_number,
                                )}
                                aria-describedby={
                                    editForm.errors.credential_number
                                        ? 'edit-credential-number-error'
                                        : undefined
                                }
                                type="text"
                                required
                                value={editForm.data.credential_number}
                                onChange={(e) =>
                                    editForm.setData(
                                        'credential_number',
                                        e.target.value,
                                    )
                                }
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="edit-credential-number-error"
                                message={editForm.errors.credential_number}
                            />
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                                <label
                                    htmlFor="edit-credential-authority"
                                    className="block text-xs font-semibold text-ink"
                                >
                                    Issuing Authority
                                </label>
                                <input
                                    id="edit-credential-authority"
                                    aria-invalid={Boolean(
                                        editForm.errors.issuing_authority,
                                    )}
                                    aria-describedby={
                                        editForm.errors.issuing_authority
                                            ? 'edit-credential-authority-error'
                                            : undefined
                                    }
                                    type="text"
                                    value={editForm.data.issuing_authority}
                                    onChange={(e) =>
                                        editForm.setData(
                                            'issuing_authority',
                                            e.target.value,
                                        )
                                    }
                                    className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                />
                                <FieldError
                                    id="edit-credential-authority-error"
                                    message={editForm.errors.issuing_authority}
                                />
                            </div>
                            <div>
                                <label
                                    htmlFor="edit-credential-issued-at"
                                    className="block text-xs font-semibold text-ink"
                                >
                                    Issued Date
                                </label>
                                <input
                                    id="edit-credential-issued-at"
                                    aria-invalid={Boolean(
                                        editForm.errors.issued_at,
                                    )}
                                    aria-describedby={
                                        editForm.errors.issued_at
                                            ? 'edit-credential-issued-at-error'
                                            : undefined
                                    }
                                    type="date"
                                    value={editForm.data.issued_at}
                                    onChange={(e) =>
                                        editForm.setData(
                                            'issued_at',
                                            e.target.value,
                                        )
                                    }
                                    className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                />
                                <FieldError
                                    id="edit-credential-issued-at-error"
                                    message={editForm.errors.issued_at}
                                />
                            </div>
                        </div>
                        <div>
                            <label
                                htmlFor="edit-credential-expires-at"
                                className="block text-xs font-semibold text-ink"
                            >
                                Expiration Date
                            </label>
                            <input
                                id="edit-credential-expires-at"
                                aria-invalid={Boolean(
                                    editForm.errors.expires_at,
                                )}
                                aria-describedby={
                                    editForm.errors.expires_at
                                        ? 'edit-credential-expires-at-error'
                                        : undefined
                                }
                                type="date"
                                value={editForm.data.expires_at}
                                onChange={(e) =>
                                    editForm.setData(
                                        'expires_at',
                                        e.target.value,
                                    )
                                }
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="edit-credential-expires-at-error"
                                message={editForm.errors.expires_at}
                            />
                            <span className="mt-0.5 block text-[11px] text-ink-soft">
                                Leave blank if no expiration date is specified.
                            </span>
                        </div>
                        <div>
                            <label
                                htmlFor="edit-credential-notes"
                                className="block text-xs font-semibold text-ink"
                            >
                                Operational Notes / Conditions
                            </label>
                            <textarea
                                id="edit-credential-notes"
                                aria-invalid={Boolean(editForm.errors.notes)}
                                aria-describedby={
                                    editForm.errors.notes
                                        ? 'edit-credential-notes-error'
                                        : undefined
                                }
                                value={editForm.data.notes}
                                onChange={(e) =>
                                    editForm.setData('notes', e.target.value)
                                }
                                rows={2}
                                className="mt-1 min-h-20 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="edit-credential-notes-error"
                                message={editForm.errors.notes}
                            />
                        </div>
                    </form>
                </Modal>
            )}

            {/* Replace File Modal */}
            {replacingTarget && (
                <Modal
                    open
                    returnFocusTo={modalTrigger}
                    onClose={() => {
                        if (!replaceForm.processing) {
                            setReplacingTarget(null);
                        }
                    }}
                    title="Replace file Attachment"
                    description={`${replacingTarget.user.name} · ${replacingTarget.cred.credential_type}`}
                    size="md"
                    footer={
                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={replaceForm.processing}
                                onClick={() => setReplacingTarget(null)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                form="replace-credential-form"
                                variant="primary"
                                disabled={replaceForm.processing}
                            >
                                {replaceForm.processing
                                    ? 'Uploading...'
                                    : 'Replace file'}
                            </Button>
                        </div>
                    }
                >
                    <form
                        id="replace-credential-form"
                        onSubmit={handleReplaceSubmit}
                        className="space-y-4"
                    >
                        <p className="text-xs text-ink-soft">
                            Replacing this file will archive the previous
                            version and attach the new file to credential{' '}
                            <span className="font-semibold text-ink">
                                {replacingTarget.cred.credential_number}
                            </span>
                            .
                        </p>
                        <div>
                            <label
                                htmlFor="replace-credential-file"
                                className="block text-xs font-semibold text-ink"
                            >
                                New File (PDF, PNG, JPEG &le; 10MB)
                            </label>
                            <input
                                id="replace-credential-file"
                                aria-invalid={Boolean(replaceForm.errors.file)}
                                aria-describedby={
                                    replaceForm.errors.file
                                        ? 'replace-credential-file-error'
                                        : undefined
                                }
                                type="file"
                                required
                                accept="application/pdf,image/png,image/jpeg"
                                onChange={(e) =>
                                    replaceForm.setData(
                                        'file',
                                        e.target.files?.[0] ?? null,
                                    )
                                }
                                className="mt-1 min-h-11 w-full text-xs text-ink-soft focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="replace-credential-file-error"
                                message={replaceForm.errors.file}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="replace-credential-expires-at"
                                className="block text-xs font-semibold text-ink"
                            >
                                New Expiration Date (if renewed)
                            </label>
                            <input
                                id="replace-credential-expires-at"
                                aria-invalid={Boolean(
                                    replaceForm.errors.expires_at,
                                )}
                                aria-describedby={
                                    replaceForm.errors.expires_at
                                        ? 'replace-credential-expires-at-error'
                                        : undefined
                                }
                                type="date"
                                value={replaceForm.data.expires_at}
                                onChange={(e) =>
                                    replaceForm.setData(
                                        'expires_at',
                                        e.target.value,
                                    )
                                }
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="replace-credential-expires-at-error"
                                message={replaceForm.errors.expires_at}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="replace-credential-notes"
                                className="block text-xs font-semibold text-ink"
                            >
                                Replacement Reason / Notes
                            </label>
                            <textarea
                                id="replace-credential-notes"
                                aria-invalid={Boolean(replaceForm.errors.notes)}
                                aria-describedby={
                                    replaceForm.errors.notes
                                        ? 'replace-credential-notes-error'
                                        : undefined
                                }
                                value={replaceForm.data.notes}
                                onChange={(e) =>
                                    replaceForm.setData('notes', e.target.value)
                                }
                                rows={2}
                                placeholder="e.g. Renewed license for 2026-2029 cycle."
                                className="mt-1 min-h-20 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="replace-credential-notes-error"
                                message={replaceForm.errors.notes}
                            />
                        </div>
                    </form>
                </Modal>
            )}

            {/* Document Preview Modal */}
            {previewCred && previewCred.attachment && (
                <Modal
                    open
                    returnFocusTo={modalTrigger}
                    onClose={() => setPreviewCred(null)}
                    title={previewCred.credential_type}
                    description={previewCred.attachment.original_filename}
                    size="xl"
                >
                    {previewCred.attachment.mime_type.startsWith('image/') ? (
                        safePreviewAttachmentUrl ? (
                            <img
                                src={safePreviewAttachmentUrl}
                                alt={previewCred.credential_type}
                                className="max-h-[60vh] w-full rounded-md object-contain"
                            />
                        ) : (
                            <div className="flex min-h-[200px] items-center justify-center">
                                <p
                                    role="alert"
                                    className="max-w-md rounded-lg border border-warning/50 bg-warning-soft/40 px-4 py-3 text-center text-xs font-medium text-warning-strong"
                                >
                                    Preview blocked: attachment URL is not from
                                    a verified same-origin source.
                                </p>
                            </div>
                        )
                    ) : (
                        <div className="flex flex-col items-center justify-center py-10 text-center">
                            <FileText
                                className="h-14 w-14 text-ink-soft"
                                aria-hidden="true"
                            />
                            <p className="mt-3 text-sm font-semibold text-ink">
                                {previewCred.attachment.original_filename}
                            </p>
                            <p className="text-xs text-ink-soft">
                                PDF Document &bull;{' '}
                                {Math.round(
                                    previewCred.attachment.size_bytes / 1024,
                                )}{' '}
                                KB
                            </p>
                            {safePreviewAttachmentUrl ? (
                                <a
                                    href={safePreviewAttachmentUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={cn(
                                        'mt-4',
                                        buttonVariants({
                                            variant: 'secondary',
                                            size: 'sm',
                                        }),
                                    )}
                                >
                                    <Download
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                    Download PDF Document
                                </a>
                            ) : (
                                <p
                                    role="alert"
                                    className="mt-4 max-w-md rounded-lg border border-warning/50 bg-warning-soft/40 px-4 py-3 text-center text-xs font-medium text-warning-strong"
                                >
                                    Download blocked: attachment URL is not from
                                    a verified same-origin source.
                                </p>
                            )}
                        </div>
                    )}
                </Modal>
            )}

            <DestructiveDialog
                open={deletingTarget !== null}
                onClose={() => {
                    if (!deletingCred) {
                        setDeletingTarget(null);
                    }
                }}
                title="Remove credential?"
                consequence="This removes the credential from this person's active record and records an audit event."
                confirmLabel={deletingCred ? 'Removing…' : 'Remove credential'}
                safeLabel="Keep credential"
                busy={deletingCred}
                onConfirm={confirmDelete}
                size="md"
            >
                {deletingTarget && (
                    <div className="rounded-xl border border-line bg-surface-subtle p-3.5 text-xs">
                        <p className="font-semibold text-ink">
                            {deletingTarget.cred.credential_type}
                        </p>
                        <p className="mt-0.5 font-mono text-ink-soft">
                            {deletingTarget.cred.credential_number}
                        </p>
                    </div>
                )}
            </DestructiveDialog>
        </div>
    );
}
