import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MobileAssignmentActionBar } from '@/components/dispatch-detail/assignment-action-bars';
import { followSkipLink } from '@/lib/skip-link';

it('moves focus without touching the address, which holds the open view', () => {
    window.history.replaceState(null, '', '/job/1#crew-candidates');
    render(
        <>
            <a href="#workspace-content" onClick={followSkipLink}>
                Skip to workspace
            </a>
            <main id="workspace-content" tabIndex={-1} />
        </>,
    );

    fireEvent.click(screen.getByText('Skip to workspace'));

    expect(screen.getByRole('main')).toHaveFocus();
    expect(window.location.hash).toBe('#crew-candidates');
});

it('leads from the phone bar to the saved crew, to reassign or end it', () => {
    render(
        <>
            <section id="assignment-summary">
                <h2>Assignment summary</h2>
            </section>
            <MobileAssignmentActionBar
                action={{
                    kind: 'activate',
                    label: 'Activate dispatch',
                    enabled: true,
                    reason: '',
                }}
                checks={[]}
                formId="form"
                saving={false}
                activation={{ processing: false } as never}
                onActivateRequest={vi.fn()}
                selection="Alex Reyes"
                saved
                hasSavedResources
            />
        </>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Show checklist/ }));
    fireEvent.click(
        screen.getByRole('button', {
            name: 'Reassign or end saved crew and equipment',
        }),
    );

    expect(
        screen.getByRole('heading', { name: 'Assignment summary' }),
    ).toHaveFocus();
});
