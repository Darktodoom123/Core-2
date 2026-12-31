import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { expect, it, vi } from 'vitest';
import { MobileAssignmentActionBar } from '@/components/dispatch-detail/assignment-action-bars';
import { toCredentialLine } from '@/components/dispatch-detail/dispatch-detail-helpers';
import { credentialText } from '@/components/personnel/credential-line';

const DANGER =
    'Arturo Domingo: 12.2 of 10 h today: the phone will not let them start work.';

it('says the danger beside the button on a phone, and points the button to it', () => {
    render(
        <MobileAssignmentActionBar
            action={{
                kind: 'activate',
                label: 'Activate dispatch',
                enabled: true,
                reason: 'Arturo Domingo is over the 10 h limit today.',
                danger: true,
            }}
            checks={[
                {
                    id: 'crew',
                    title: 'Crew',
                    state: 'done',
                    detail: 'Arturo Domingo',
                    danger: [DANGER],
                },
            ]}
            formId="form"
            saving={false}
            activation={
                { processing: false } as ComponentProps<
                    typeof MobileAssignmentActionBar
                >['activation']
            }
            onActivateRequest={vi.fn()}
            selection="Arturo Domingo"
            saved
        />,
    );

    const button = screen.getByRole('button', { name: 'Activate dispatch' });
    expect(button).toHaveAccessibleDescription(DANGER);

    fireEvent.click(screen.getByRole('button', { name: /Show checklist/ }));
    expect(screen.getAllByText(DANGER)).toHaveLength(1);
    expect(button.getAttribute('aria-describedby')).toMatch(/-crew$/);
});

it('says how a saved certificate stands, in words', () => {
    vi.useFakeTimers({ now: new Date('2026-12-28T09:00:00+08:00') });
    const text = (status: string, expires_at: string | null) =>
        credentialText(
            toCredentialLine({
                label: 'Operator certificate',
                name: 'TESDA NC II',
                status,
                expires_at,
            }),
        ).text;

    expect(text('valid', '2027-12-27')).toMatch(/^TESDA NC II · valid until /);
    expect(text('valid', '2026-12-28')).toMatch(/· valid until /);
    expect(text('valid', '2026-12-27')).toMatch(
        /^TESDA NC II · expired .*, valid at the scheduled start$/,
    );
    expect(text('missing', null)).toBe('No certificate recorded');
    vi.useRealTimers();
});
