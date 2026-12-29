import { Check, TriangleAlert } from 'lucide-react';
import { formatDate } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { CredentialLineViewModel } from '@/types/workspace-credential-line';

/** Certificates end with the day in Manila, whatever the viewer's clock says. */
function manilaToday(): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Manila',
    }).format(new Date());
}

/** Name and validity in words. The server decides both; nothing is worked out here. */
export function credentialText(
    credential: CredentialLineViewModel,
    /** What the server judged it for: a job in the picker, a day on the roster. */
    judgedFor?: string,
): {
    text: string;
    isWarning: boolean;
} {
    const name = credential.name ?? credential.kind_label;
    const until = credential.expires_at
        ? formatDate(credential.expires_at)
        : null;
    const today = manilaToday();

    switch (credential.status) {
        case 'not_required':
            return { text: 'No certificate needed', isWarning: false };
        case 'missing':
            return { text: 'No certificate recorded', isWarning: true };
        case 'expired': {
            // The server also calls a certificate expired when it ends before the job.
            const endsLater =
                credential.expires_at !== null &&
                credential.expires_at >= today;

            return {
                text: !until
                    ? `${name} · expired`
                    : endsLater
                      ? `${name} · ends ${until}, before ${judgedFor ?? 'this job'}`
                      : `${name} · expired ${until}`,
                isWarning: true,
            };
        }
        case 'inactive':
            return { text: `${name} · not active`, isWarning: true };
        case 'not_yet_valid':
            return { text: `${name} · not valid yet`, isWarning: true };
        default:
            // Judged at the job's start: a running job can outlive the certificate.
            if (until && (credential.expires_at ?? today) < today) {
                return {
                    text: `${name} · expired ${until}, valid ${judgedFor ? `on ${judgedFor}` : 'at the scheduled start'}`,
                    isWarning: true,
                };
            }

            if (credential.expires_soon && until) {
                return {
                    text: `${name} · expires soon, ${until}`,
                    isWarning: true,
                };
            }

            return {
                text: until
                    ? `${name} · valid until ${until}`
                    : `${name} · valid`,
                isWarning: false,
            };
    }
}

/** The one way a certificate is shown: roster, picker, saved crew, AI advice. */
export function CredentialLine({
    credential,
    judgedFor,
    className,
}: {
    credential: CredentialLineViewModel;
    judgedFor?: string;
    className?: string;
}) {
    const { text, isWarning } = credentialText(credential, judgedFor);
    const Icon = isWarning ? TriangleAlert : Check;

    return (
        <span
            className={cn(
                'inline-flex items-start gap-1.5 text-xs leading-4',
                isWarning ? 'font-medium text-warning' : 'text-ink-soft',
                className,
            )}
        >
            {credential.status !== 'not_required' && (
                <Icon
                    className="mt-px h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                />
            )}
            <span className="min-w-0 break-words">{text}</span>
        </span>
    );
}
