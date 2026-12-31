import { router } from '@inertiajs/react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { discardDrafts } from '@/hooks/use-kept-draft';
import { AssignPage, listOf, person, unit } from '../support/assign-page';

vi.mock('@/components/workspace/live-workspace-shell', () => ({
    LiveWorkspaceShell: ({ children }: { children: React.ReactNode }) => (
        <div>{children}</div>
    ),
}));

const firstPage = listOf([person(1, 'Dina Cruz')], 3);
const units = listOf([unit(5, 'CRN-01')]);
const noel = person(9, 'Noel Castillo');
const prefill = { person: noel, notice: null };
const ADDRESS =
    '/operations/dispatch-jobs/42?assign=1&personnel=9&assignment_type=crane_operator&return_to=%2F%3Fview%3Dassign#crew-candidates';

const box = (name: string) =>
    screen.getByRole('checkbox', { name: new RegExp(name) });
const picked = () =>
    document.querySelectorAll('[data-assignment-state="selected"]');

beforeEach(() => {
    discardDrafts('');
    window.history.replaceState({}, '', ADDRESS);
    vi.mocked(router.replace).mockClear();
    vi.stubGlobal(
        'matchMedia',
        vi.fn(() => ({
            matches: false,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        })),
    );
});
afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
});

describe('arriving from "Assign to a job"', () => {
    it('ticks the person who is not on the first page, once, at the top', () => {
        render(
            <AssignPage people={firstPage} units={units} prefill={prefill} />,
        );

        expect(box('Noel Castillo')).toBeChecked();
        expect(
            within(
                screen.getByRole('group', { name: 'Person you chose' }),
            ).getByRole('checkbox'),
        ).toBe(box('Noel Castillo'));
        expect(picked()).toHaveLength(1);
        expect(picked()[0]).toHaveTextContent('Noel Castillo');
        expect(picked()[0]).toHaveTextContent(
            'TESDA NC II Mobile Crane Operation · valid until',
        );
        expect(
            screen.getAllByRole('button', { name: /^Save/ }).at(0),
        ).toBeEnabled();
    });

    it('lists the person once when the first page holds them too', () => {
        render(
            <AssignPage
                people={listOf([person(1, 'Dina Cruz'), noel])}
                units={units}
                prefill={prefill}
            />,
        );

        expect(
            screen.getAllByRole('checkbox', { name: /Noel Castillo/ }),
        ).toHaveLength(1);
        expect(picked()).toHaveLength(1);
    });

    it('shows the role that will be saved, not another role in the list', () => {
        const driver = person(9, 'Noel Castillo', {
            assignment_type: 'driver',
            assignment_label: 'Driver',
        });

        render(
            <AssignPage
                people={listOf([person(1, 'Dina Cruz'), noel])}
                units={units}
                prefill={{ person: driver, notice: null }}
            />,
        );

        const chosen = screen.getByRole('group', { name: 'Person you chose' });
        expect(chosen).toHaveTextContent('Driver');
        expect(chosen).not.toHaveTextContent('Crane operator');
        expect(picked()).toHaveLength(1);
        expect(picked()[0]).toHaveTextContent('Driver');
        expect(picked()[0]).not.toHaveTextContent('Crane operator');
    });

    it('keeps the person through search, filters and paging', () => {
        render(
            <AssignPage people={firstPage} units={units} prefill={prefill} />,
        );

        fireEvent.change(screen.getByLabelText('Search personnel candidates'), {
            target: { value: 'zzz' },
        });
        fireEvent.change(screen.getByLabelText('Filter personnel type'), {
            target: { value: 'driver' },
        });
        fireEvent.click(screen.getAllByRole('button', { name: 'Next' })[0]);

        expect(box('Noel Castillo')).toBeChecked();
    });

    it('does not tick the person again after a refresh', () => {
        const page = render(
            <AssignPage people={firstPage} units={units} prefill={prefill} />,
        );
        fireEvent.click(box('Noel Castillo'));

        page.rerender(
            <AssignPage
                people={listOf([person(1, 'Dina Cruz')], 3)}
                units={units}
                prefill={{ person: { ...noel }, notice: null }}
            />,
        );

        expect(box('Noel Castillo')).not.toBeChecked();
        expect(picked()).toHaveLength(0);
    });

    it('takes the person out of the address, so a reload or Back cannot re-tick', () => {
        render(
            <AssignPage people={firstPage} units={units} prefill={prefill} />,
        );

        expect(window.location.search).toBe(
            '?assign=1&return_to=%2F%3Fview%3Dassign',
        );
        expect(window.location.hash).toBe('#crew-candidates');
        const options = vi.mocked(router.replace).mock.calls[0][0] as {
            preserveState: boolean;
            props: (current: object) => Record<string, unknown>;
        };
        expect(options.preserveState).toBe(true);
        expect(options.props({ personnel_prefill: prefill, a: 1 })).toEqual({
            personnel_prefill: null,
            a: 1,
        });
    });

    it('leaves the address alone while the lists load, or they never arrive', () => {
        const page = render(<AssignPage prefill={prefill} />);
        expect(router.replace).not.toHaveBeenCalled();

        page.rerender(<AssignPage people={firstPage} prefill={prefill} />);
        expect(router.replace).not.toHaveBeenCalled();

        page.rerender(
            <AssignPage people={firstPage} units={units} prefill={prefill} />,
        );
        expect(router.replace).toHaveBeenCalledTimes(1);
        expect(box('Noel Castillo')).toBeChecked();
    });

    it('keeps the tick when an SOS takes the screen', () => {
        const page = render(
            <AssignPage people={firstPage} units={units} prefill={prefill} />,
        );
        page.unmount();

        render(<AssignPage people={firstPage} units={units} prefill={null} />);

        expect(picked()).toHaveLength(1);
        expect(picked()[0]).toHaveTextContent('Noel Castillo');
    });

    it('stops offering the person once they are saved on the job', () => {
        const page = render(
            <AssignPage people={firstPage} units={units} prefill={prefill} />,
        );

        page.rerender(
            <AssignPage
                people={firstPage}
                units={units}
                job={{
                    personnel_assignments: [
                        {
                            id: 1,
                            user_id: 9,
                            name: 'Noel Castillo',
                            type: 'crane_operator',
                            response_status: {
                                value: 'pending',
                                label: 'Waiting',
                            },
                            responded_at: null,
                            response_reason: null,
                        },
                    ],
                }}
            />,
        );

        expect(
            screen.queryByRole('group', { name: 'Person you chose' }),
        ).toBeNull();
    });

    it('says why nobody was ticked, in the server words', () => {
        render(
            <AssignPage
                people={firstPage}
                units={units}
                prefill={{
                    person: null,
                    notice: 'Noel Castillo is already on this dispatch.',
                }}
            />,
        );

        expect(
            screen.getByText('Noel Castillo is already on this dispatch.'),
        ).toHaveAttribute('role', 'status');
        expect(picked()).toHaveLength(0);
    });
});

describe('keyboard way past the list', () => {
    it('offers "Go to equipment" after a ticked person and moves there', () => {
        render(
            <AssignPage
                people={listOf([person(1, 'Dina Cruz'), noel])}
                units={units}
            />,
        );
        expect(
            screen.queryByRole('link', { name: /Go to equipment/ }),
        ).toBeNull();

        fireEvent.click(box('Dina Cruz'));
        fireEvent.click(box('Noel Castillo'));

        const links = screen.getAllByRole('link', { name: /Go to equipment/ });
        expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
            'Go to equipment, after Dina Cruz',
            'Go to equipment, after Noel Castillo',
        ]);
        expect(links[0]).toHaveClass('sr-only', 'focus:not-sr-only');
        expect(box('Dina Cruz').compareDocumentPosition(links[0])).toBe(
            Node.DOCUMENT_POSITION_FOLLOWING,
        );

        fireEvent.click(links[0]);
        expect(screen.getByLabelText('Search asset candidates')).toHaveFocus();
    });

    it('offers "Go to save" after a ticked unit and moves to the button', () => {
        render(
            <AssignPage
                people={listOf([person(1, 'Dina Cruz')])}
                units={units}
            />,
        );
        fireEvent.click(box('CRN-01'));

        fireEvent.click(
            screen.getByRole('link', { name: 'Go to save, after CRN-01' }),
        );

        expect(document.activeElement).toHaveAttribute(
            'data-primary-action',
            'save',
        );
    });
});
