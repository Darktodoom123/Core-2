import type { EquipmentHosViewModel } from './workspace-assets';

export interface PersonnelCredentialViewModel {
    id: number;
    kind:
        'driver_license' | 'operator_certification' | 'qualification' | string;
    credential_number: string;
    credential_type: string;
    issuing_authority?: string | null;
    issued_at: string | null;
    expires_at: string | null;
    status:
        'active' | 'expired' | 'suspended' | 'revoked' | 'superseded' | string;
    validity_status?:
        | 'valid'
        | 'expiring_soon'
        | 'expired'
        | 'revoked'
        | 'superseded'
        | 'permanent'
        | 'no_expiration'
        | string;
    is_expired?: boolean;
    expires_soon?: boolean;
    notes?: string | null;
    verified_at?: string | null;
    attachment?: {
        id: number;
        original_filename: string;
        mime_type: string;
        size_bytes: number;
        download_url: string;
    } | null;
}

export interface PersonnelProfileViewModel {
    employee_number: string | null;
    availability_status: string;
    emergency_contact_name: string | null;
    emergency_contact_phone: string | null;
}

export interface WorkspaceUserViewModel {
    id: number;
    name: string;
    username?: string;
    email: string;
    phone?: string | null;
    is_active: boolean;
    suspended_at?: string | null;
    role: string | null;
    role_label: string | null;
    profile?: PersonnelProfileViewModel | null;
    credentials?: PersonnelCredentialViewModel[];
}

export interface OperatorCurrentShiftResponseViewModel {
    operator: {
        id: number;
        name: string;
    };
    shift: EquipmentHosViewModel | null;
    dole_thresholds?: {
        warning_minutes: number;
        cap_minutes: number;
    };
}
