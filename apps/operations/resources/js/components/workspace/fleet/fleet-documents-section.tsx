import { Paperclip, Plus, ShieldCheck } from 'lucide-react';
import { Button, InlineNotice } from '@/components/ui';
import {
    FleetPill,
    FleetSectionHeader,
} from '@/components/workspace/fleet/fleet-detail-primitives';
import { FleetPermitChecklist } from '@/components/workspace/fleet/fleet-permit-checklist';
import { FleetDocumentEditModal } from './documents/fleet-document-edit-modal';
import { FleetDocumentList } from './documents/fleet-document-list';
import { FleetDocumentPreviewModal } from './documents/fleet-document-preview-modal';
import { FleetDocumentReplaceDialogs } from './documents/fleet-document-replace-dialogs';
import { FleetDocumentUploadModal } from './documents/fleet-document-upload-modal';
import type { FleetDocumentsSectionProps } from './documents/fleet-documents-helpers';
import { useFleetDocuments } from './documents/use-fleet-documents';

export type { FleetDocumentsSectionProps } from './documents/fleet-documents-helpers';

export function FleetDocumentsSection(props: FleetDocumentsSectionProps) {
    const state = useFleetDocuments(props);
    const {
        asset,
        canManage,
        successMessage,
        documents,
        openBlankUpload,
        openPermitUpload,
        openPermitRenewal,
        expiredCount,
        expiringCount,
        missingFileCount,
        permitCompliance,
    } = state;

    return (
        <div className="space-y-5">
            <FleetSectionHeader
                title="Permits & documents"
                description={`Authorized certificates, road transit clearances, and proof of insurance for ${asset.code}.`}
                action={
                    canManage && (
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={openBlankUpload}
                        >
                            <Plus className="h-3.5 w-3.5" />
                            Add Document
                        </Button>
                    )
                }
            />

            {permitCompliance && permitCompliance.items.length > 0 && (
                <FleetPermitChecklist
                    assetCode={asset.code}
                    compliance={permitCompliance}
                    canManage={canManage}
                    onUpload={openPermitUpload}
                    onRenew={openPermitRenewal}
                />
            )}

            {documents.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
                    <span className="mr-1 font-medium tabular-nums">
                        {documents.length}{' '}
                        {documents.length === 1 ? 'document' : 'documents'}
                    </span>
                    {expiredCount > 0 && (
                        <FleetPill tone="danger" dot>
                            {expiredCount} expired
                        </FleetPill>
                    )}
                    {expiringCount > 0 && (
                        <FleetPill tone="warning" dot>
                            {expiringCount} expiring soon
                        </FleetPill>
                    )}
                    {missingFileCount > 0 && (
                        <FleetPill tone="warning" icon={Paperclip}>
                            {missingFileCount} missing{' '}
                            {missingFileCount === 1 ? 'file' : 'files'}
                        </FleetPill>
                    )}
                    {expiredCount === 0 &&
                        expiringCount === 0 &&
                        missingFileCount === 0 && (
                            <FleetPill tone="success" icon={ShieldCheck}>
                                All current
                            </FleetPill>
                        )}
                </div>
            )}

            {successMessage && (
                <InlineNotice tone="success" title={successMessage} />
            )}

            <FleetDocumentUploadModal state={state} />

            <FleetDocumentList state={state} />

            <FleetDocumentPreviewModal state={state} />

            <FleetDocumentEditModal state={state} />

            <FleetDocumentReplaceDialogs state={state} />
        </div>
    );
}
