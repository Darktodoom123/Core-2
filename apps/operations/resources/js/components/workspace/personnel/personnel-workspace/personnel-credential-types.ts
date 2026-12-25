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

export type CredentialStatusFilter =
    'all' | 'needs_attention' | 'expiring_soon' | 'valid';

export interface ComplianceMatrixEntry {
    key: string;
    user: WorkspaceUserViewModel;
    cred: PersonnelCredentialViewModel | null;
    group: 'needs_attention' | 'current';
    statusRank: number;
}

export interface CredentialRowTarget {
    user: WorkspaceUserViewModel;
    cred: PersonnelCredentialViewModel;
}
