export interface SosEmergencyContact {
    id: number;
    name: string;
    role_label: string;
    escalation_order: number;
    is_active: boolean;
}

export interface ContactDraft {
    name: string;
    role_label: string;
    escalation_order: string;
}

export interface AddFormState extends ContactDraft {
    phone_e164: string;
}

export interface EditFormState {
    name: string;
    role_label: string;
    phone_e164: string;
    is_active: boolean;
}
