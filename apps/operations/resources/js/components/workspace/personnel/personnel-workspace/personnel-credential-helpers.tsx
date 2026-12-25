import type { PersonnelCredentialViewModel } from '@/types/workspace';

export const CREDENTIAL_KINDS = [
    { value: 'driver_license', label: 'Driver License (LTO Professional)' },
    {
        value: 'operator_certification',
        label: 'Operator Certification (TESDA NC-II/NC-III)',
    },
    { value: 'qualification', label: 'Safety / Medical / DPWH Qualification' },
];

export function FieldError({ id, message }: { id: string; message?: string }) {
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

export function isNeedsAttentionCred(
    cred: PersonnelCredentialViewModel,
): boolean {
    return (
        cred.validity_status === 'expired' || cred.validity_status === 'revoked'
    );
}

export function credStatusRank(cred: PersonnelCredentialViewModel): number {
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
