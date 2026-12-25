import { router, useForm } from '@inertiajs/react';
import { AlertTriangle, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { FormEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import { FleetPill } from '@/components/workspace/fleet/fleet-detail-primitives';
import { resolveSafeAttachmentUrl } from '@/lib/safe-url';
import type {
    AssetDocumentViewModel,
    AssetPermitItemViewModel,
} from '@/types/workspace';
import { resolveInlineAttachmentUrl } from './fleet-documents-helpers';
import type { FleetDocumentsSectionProps } from './fleet-documents-helpers';

export function useFleetDocuments({
    asset,
    canManage,
}: FleetDocumentsSectionProps) {
    const [showUploadForm, setShowUploadForm] = useState(false);
    const [previewDoc, setPreviewDoc] = useState<AssetDocumentViewModel | null>(
        null,
    );
    const safePreviewUrl = resolveSafeAttachmentUrl(
        previewDoc?.attachment?.download_url,
    );
    const safeInlinePreviewUrl = resolveInlineAttachmentUrl(
        previewDoc?.attachment?.download_url,
    );
    const [editingDoc, setEditingDoc] = useState<AssetDocumentViewModel | null>(
        null,
    );
    const [replacingDoc, setReplacingDoc] =
        useState<AssetDocumentViewModel | null>(null);
    const [deletingDoc, setDeletingDoc] =
        useState<AssetDocumentViewModel | null>(null);
    const [deletingBusy, setDeletingBusy] = useState(false);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [renewing, setRenewing] = useState<AssetPermitItemViewModel | null>(
        null,
    );
    const [draftContext, setDraftContext] = useState<string | null>(null);
    const previousAssetIdRef = useRef(asset.id);

    const documents = asset.documents ?? [];
    // Superseded permits are history: listed last and left out of the alerts.
    const currentDocuments = documents.filter(
        (doc) => doc.status !== 'superseded',
    );
    const sortedDocuments = [...documents].sort((a, b) => {
        const priority = (document: AssetDocumentViewModel) =>
            document.status === 'superseded'
                ? 3
                : document.is_expired
                  ? 0
                  : document.expires_soon
                    ? 1
                    : 2;
        const priorityDifference = priority(a) - priority(b);

        if (priorityDifference !== 0) {
            return priorityDifference;
        }

        const expiryDate = (document: AssetDocumentViewModel) => {
            if (!document.expires_at) {
                return Number.POSITIVE_INFINITY;
            }

            const timestamp = Date.parse(document.expires_at);

            return Number.isNaN(timestamp)
                ? Number.POSITIVE_INFINITY
                : timestamp;
        };

        return expiryDate(a) - expiryDate(b) || b.id - a.id;
    });

    const form = useForm<{
        category: string;
        title: string;
        document_number: string;
        issuing_authority: string;
        issued_at: string;
        expires_at: string;
        notes: string;
        file: File | null;
        supersedes_document_id: number | null;
    }>({
        category: 'road_permits',
        title: '',
        document_number: '',
        issuing_authority: '',
        issued_at: '',
        expires_at: '',
        notes: '',
        file: null,
        supersedes_document_id: null,
    });

    const editForm = useForm<{
        category: string;
        title: string;
        document_number: string;
        issuing_authority: string;
        issued_at: string;
        expires_at: string;
        notes: string;
        status: string;
    }>({
        category: 'road_permits',
        title: '',
        document_number: '',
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
        status?: string;
    }>({
        file: null,
        notes: '',
        expires_at: '',
    });

    const submitUpload = (e: FormEvent) => {
        e.preventDefault();
        form.post(`/operations/assets/${asset.id}/documents`, {
            preserveScroll: true,
            preserveState: true,
            forceFormData: true,
            onSuccess: () => {
                setShowUploadForm(false);
                form.reset();
                setDraftContext(null);
                setSuccessMessage(
                    renewing
                        ? `${renewing.label} renewed. The earlier permit is kept as superseded.`
                        : 'Document uploaded.',
                );
                setRenewing(null);
            },
        });
    };

    useEffect(() => {
        if (previousAssetIdRef.current !== asset.id) {
            previousAssetIdRef.current = asset.id;
            setShowUploadForm(false);
            setRenewing(null);
            setDraftContext(null);
            form.reset();
            form.clearErrors();
        }
    }, [asset.id, form]);

    const openEdit = (doc: AssetDocumentViewModel) => {
        editForm.clearErrors();
        setEditingDoc(doc);
        editForm.setData({
            category: doc.category,
            title: doc.title,
            document_number: doc.document_number || '',
            issuing_authority: doc.issuing_authority || '',
            issued_at: doc.issued_at || '',
            expires_at: doc.expires_at || '',
            notes: doc.notes || '',
            status: doc.status || 'active',
        });
    };

    const submitEdit = (e: FormEvent) => {
        e.preventDefault();

        if (!editingDoc) {
            return;
        }

        editForm.patch(
            `/operations/assets/${asset.id}/documents/${editingDoc.id}`,
            {
                preserveScroll: true,
                preserveState: true,
                onSuccess: () => {
                    setEditingDoc(null);
                    editForm.reset();
                    setSuccessMessage('Document details updated.');
                },
            },
        );
    };

    const openReplace = (doc: AssetDocumentViewModel) => {
        replaceForm.clearErrors();
        setReplacingDoc(doc);
        replaceForm.setData({
            file: null,
            notes: doc.notes || '',
            expires_at: doc.expires_at || '',
        });
    };

    const submitReplace = (e: FormEvent) => {
        e.preventDefault();

        if (!replacingDoc) {
            return;
        }

        replaceForm.post(
            `/operations/assets/${asset.id}/documents/${replacingDoc.id}/replace`,
            {
                preserveScroll: true,
                preserveState: true,
                forceFormData: true,
                onSuccess: () => {
                    setReplacingDoc(null);
                    replaceForm.reset();
                    setSuccessMessage('Document attachment replaced.');
                },
            },
        );
    };

    const confirmDelete = () => {
        if (!deletingDoc || deletingBusy) {
            return;
        }

        setDeletingBusy(true);
        router.delete(
            `/operations/assets/${asset.id}/documents/${deletingDoc.id}`,
            {
                preserveScroll: true,
                preserveState: true,
                onSuccess: () => {
                    setSuccessMessage('Document removed.');
                    setDeletingDoc(null);
                },
                onFinish: () => setDeletingBusy(false),
            },
        );
    };

    const openUploadDialog = () => {
        setSuccessMessage(null);
        form.clearErrors();
        setShowUploadForm(true);
    };

    const closeUploadDialog = () => {
        setShowUploadForm(false);
        form.clearErrors();
    };

    const openBlankUpload = () => {
        if (draftContext !== 'blank') {
            setRenewing(null);
            form.reset();
            form.clearErrors();
            setDraftContext('blank');
        }

        openUploadDialog();
    };

    const openPermitUpload = (item: AssetPermitItemViewModel) => {
        const key = `permit:${item.category}`;

        if (draftContext !== key) {
            setRenewing(null);
            form.reset();
            form.clearErrors();
            form.setData((current) => ({
                ...current,
                category: item.category,
                title: item.label,
                supersedes_document_id: null,
            }));
            setDraftContext(key);
        }

        openUploadDialog();
    };

    // A renewal is a new permit record; the one it replaces becomes superseded.
    const openPermitRenewal = (item: AssetPermitItemViewModel) => {
        const key = `renew:${item.category}:${item.document_id ?? 'none'}`;

        if (draftContext !== key) {
            const current = documents.find(
                (doc) => doc.id === item.document_id,
            );
            setRenewing(item);
            form.setData({
                category: item.category,
                title: current?.title ?? item.label,
                document_number: '',
                issuing_authority: current?.issuing_authority ?? '',
                issued_at: '',
                expires_at: '',
                notes: '',
                file: null,
                supersedes_document_id:
                    current && current.status === 'active' ? current.id : null,
            });
            setDraftContext(key);
        }

        openUploadDialog();
    };

    const renderValidityBadge = (doc: AssetDocumentViewModel) => {
        switch (doc.validity_status) {
            case 'valid':
                return (
                    <FleetPill tone="success" icon={ShieldCheck}>
                        Valid
                    </FleetPill>
                );
            case 'expiring_soon':
                return (
                    <FleetPill tone="warning" icon={AlertTriangle}>
                        Expiring soon
                    </FleetPill>
                );
            case 'expired':
                return (
                    <FleetPill tone="danger" icon={ShieldAlert}>
                        Expired
                    </FleetPill>
                );
            case 'revoked':
                return <FleetPill tone="danger">Revoked</FleetPill>;
            case 'superseded':
                return <FleetPill tone="neutral">Superseded</FleetPill>;
            case 'no_expiration':
            case 'permanent':
            default:
                return <FleetPill tone="neutral">No expiration date</FleetPill>;
        }
    };

    const expiredCount = currentDocuments.filter(
        (doc) => doc.is_expired,
    ).length;
    const expiringCount = currentDocuments.filter(
        (doc) => !doc.is_expired && doc.expires_soon,
    ).length;
    const missingFileCount = currentDocuments.filter(
        (doc) => !doc.attachment,
    ).length;
    const permitCompliance = asset.permit_compliance;

    return {
        asset,
        canManage,
        showUploadForm,
        setShowUploadForm,
        previewDoc,
        setPreviewDoc,
        safePreviewUrl,
        safeInlinePreviewUrl,
        editingDoc,
        setEditingDoc,
        replacingDoc,
        setReplacingDoc,
        deletingDoc,
        setDeletingDoc,
        deletingBusy,
        setDeletingBusy,
        successMessage,
        setSuccessMessage,
        renewing,
        setRenewing,
        draftContext,
        setDraftContext,
        previousAssetIdRef,
        documents,
        currentDocuments,
        sortedDocuments,
        form,
        editForm,
        replaceForm,
        submitUpload,
        openEdit,
        submitEdit,
        openReplace,
        submitReplace,
        confirmDelete,
        openUploadDialog,
        closeUploadDialog,
        openBlankUpload,
        openPermitUpload,
        openPermitRenewal,
        renderValidityBadge,
        expiredCount,
        expiringCount,
        missingFileCount,
        permitCompliance,
    };
}

export type FleetDocumentsState = ReturnType<typeof useFleetDocuments>;
