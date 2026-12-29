import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PersonnelCandidateRow } from '@/components/dispatch-detail/personnel-candidate-row';
import { ReassignmentModal } from '@/components/dispatch-detail/reassignment-modal';
import { ActiveSosContext } from '@/components/sos/active-sos';
import { person } from '../support/assign-page';

const busy = person(7, 'Jordan Cruz', {
    eligible: false,
    reasons: ['Booked on DSP-50.'],
    availability: { value: 'on_job_now', label: 'On a job now' },
    on_job_now: {
        id: 9,
        reference: 'DSP-9',
        title: 'Lift',
        status: { value: 'working', label: 'Working' },
    },
    jobs_that_day: [
        {
            job_id: 11,
            reference: 'DSP-11',
            starts_at: null,
            ends_at: null,
            status: { value: 'draft', label: 'Draft' },
        },
    ],
    hos_summary: {
        shift_active: true,
        hours_elapsed: 9.2,
        limit_cap_hours: 10,
        limit_warning_hours: 9,
        dole_warning: true,
        dole_limit_reached: false,
        fatigue_status: 'warning',
        current_duty_status: 'Operating',
    },
    hos_applies_to_job: true,
    warnings: [
        {
            code: 'declined_today',
            severity: 'warning',
            message: 'Declined DSP-3 today: sick.',
        },
    ],
});

const job = {
    id: 42,
    reference: 'DSP-42',
    title: 'Harbor lift',
    version: 3,
    status: { value: 'draft', label: 'Draft' },
    scheduled_start: '2026-12-28T08:00:00+08:00',
    scheduled_end: '2026-12-28T16:00:00+08:00',
    personnel_assignments: [],
    asset_assignments: [],
} as any;

const replacing = (candidate: ReturnType<typeof person>) => (
    <ReassignmentModal
        job={job}
        target={{
            kind: 'personnel',
            id: 91,
            name: 'Old Operator',
            type: 'crane_operator',
        }}
        personnelCandidates={[candidate]}
        assetCandidates={[]}
        onClose={vi.fn()}
    />
);

function expectEverything(row: HTMLElement) {
    expect(row).toHaveTextContent('Jordan Cruz');
    expect(row).toHaveTextContent('Crane operator');
    expect(row).toHaveTextContent(
        /TESDA NC II Mobile Crane Operation · valid until .*2099/,
    );
    expect(row).toHaveTextContent('9.2 / 10 h today · 9 h warning');
    expect(row).toHaveTextContent('On a job now: DSP-9');
    expect(row).toHaveTextContent('Also that day: DSP-11, time not set');
    expect(row).toHaveTextContent('Booked on DSP-50.');
    expect(row).toHaveTextContent('Declined DSP-3 today: sick.');
}

describe('one candidate row for assigning and reassigning', () => {
    it('asks to check availability, as the Assign roster does', () => {
        const row = (value: string, label: string) =>
            render(
                <PersonnelCandidateRow
                    candidate={person(3, 'Benjie Ramos', {
                        availability: { value, label } as never,
                    })}
                    selected={false}
                    canAssign
                    onToggle={vi.fn()}
                />,
            );

        const unsure = row('assigned', 'Assigned');
        expect(
            screen.getByText('Can assign · Check availability'),
        ).toBeInTheDocument();
        expect(screen.getByRole('checkbox')).toBeEnabled();
        unsure.unmount();

        row('available', 'Available');
        expect(screen.getByText('Can assign')).toBeInTheDocument();
    });

    it('shows everything on the assign list', () => {
        render(
            <ul>
                <PersonnelCandidateRow
                    candidate={busy}
                    selected={false}
                    canAssign
                    onToggle={vi.fn()}
                />
            </ul>,
        );

        expectEverything(screen.getAllByRole('listitem')[0]);
        expect(screen.getByRole('checkbox')).toBeDisabled();
    });

    it('shows the same when reassigning, with a radio', () => {
        render(replacing(busy));

        const radio = screen.getByRole('radio', {
            name: 'Select Jordan Cruz as Crane operator',
        });
        expectEverything(radio.closest('li')!);
        expect(radio).toBeDisabled();
    });

    it('keeps the certificate and the open SOS beside the chosen replacement', () => {
        render(
            <ActiveSosContext.Provider value={[{ worker: { id: 7 } }] as any}>
                {replacing(person(7, 'Jordan Cruz'))}
            </ActiveSosContext.Provider>,
        );
        fireEvent.click(screen.getByRole('radio'));

        const review = screen.getByRole('complementary');
        expect(review).toHaveTextContent('TESDA NC II Mobile Crane Operation');
        expect(
            within(review).getAllByText('Jordan Cruz has an active SOS'),
        ).not.toHaveLength(0);
    });

    it('says a certificate that only ends before the job ends, not expired', () => {
        render(
            <ul>
                <PersonnelCandidateRow
                    candidate={person(7, 'Jordan Cruz', {
                        eligible: false,
                        credential: {
                            kind: 'operator_certification',
                            label: 'Operator certification',
                            name: null,
                            status: 'expired',
                            expires_at: '2099-03-04',
                        },
                    })}
                    selected={false}
                    canAssign
                    onToggle={vi.fn()}
                />
            </ul>,
        );

        const row = screen.getAllByRole('listitem')[0];
        expect(row).toHaveTextContent(
            /Operator certification · ends .*2099, before this job/,
        );
        expect(row).not.toHaveTextContent(/expired/i);
    });
});
