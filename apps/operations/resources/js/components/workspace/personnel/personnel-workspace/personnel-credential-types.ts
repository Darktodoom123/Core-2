import type {
    AuditEventViewModel,
    PaginationMeta,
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
}

/** A person as the "Add credential" picker lists them. */
export interface RosterPerson {
    id: number;
    name: string;
    role_label: string | null;
}

/** `GET /operations/personnel-credentials`. */
export interface PersonnelRoster {
    data: Array<{
        credential_id: number | null;
        user: WorkspaceUserViewModel;
    }>;
    meta: PaginationMeta;
    counts: Record<CredentialStatusFilter, number>;
    overview: {
        people: number;
        credentials: number;
        expired: number;
        expiring_soon: number;
        missing: number;
    };
    people: RosterPerson[];
}

export interface CredentialRowTarget {
    user: WorkspaceUserViewModel;
    cred: PersonnelCredentialViewModel;
}
