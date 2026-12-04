export type User = {
    id: number;
    name: string;
    username: string;
    email: string;
    email_verified_at: string | null;
    is_active?: boolean;
    /** Not emitted by HandleInertiaRequests::serializeUser(); kept optional for existing test fixtures. */
    created_at?: string;
    /** Not emitted by HandleInertiaRequests::serializeUser(); kept optional for existing test fixtures. */
    updated_at?: string;
};

export type Auth = {
    user: User | null;
    role: string | null;
    role_label: string | null;
    prototype_role: string | null;
    permissions: string[];
};
