/** A certificate as the server sends it to every screen that shows people. */
export interface CredentialLineViewModel {
    /** The recorded certificate, such as "TESDA NC II – Mobile Crane Operation". */
    name: string | null;
    kind_label: string;
    status:
        | 'valid'
        | 'missing'
        | 'expired'
        | 'inactive'
        | 'not_yet_valid'
        | 'not_required'
        | (string & {});
    /** Y-m-d */
    expires_at: string | null;
    expires_soon?: boolean;
}
