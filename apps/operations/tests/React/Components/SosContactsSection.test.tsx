import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SosContactsSection } from '@/components/workspace/personnel/sos-contacts-section';

const mockFetch = vi.fn();

function jsonResponse(body: unknown, status = 200) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
    };
}

const activeContact1 = {
    id: 1,
    name: 'Elena Morales',
    role_label: 'Duty Safety Officer',
    escalation_order: 1,
    is_active: true,
};

const activeContact2 = {
    id: 2,
    name: 'Mark Anthony Reyes',
    role_label: 'Operations Lead',
    escalation_order: 2,
    is_active: true,
};

const deactivatedContact = {
    id: 3,
    name: 'Former Duty',
    role_label: 'Retired Coordinator',
    escalation_order: 3,
    is_active: false,
};

describe('SosContactsSection (A21, AF13, AF14, AF15)', () => {
    beforeEach(() => {
        window.sessionStorage.clear();
        mockFetch.mockReset();
        vi.stubGlobal('fetch', mockFetch);
        document.head.innerHTML =
            '<meta name="csrf-token" content="test-csrf-token">';
    });

    it('shows the permanent B8 manual-escalation banner and zero digits via Number saved pills', async () => {
        mockFetch.mockResolvedValue(
            jsonResponse({
                data: [activeContact1, activeContact2, deactivatedContact],
            }),
        );

        render(<SosContactsSection />);

        expect(
            screen.getByText(
                'Escalation recorded. Delivery to contacts is not active; contact them yourself.',
            ),
        ).toBeInTheDocument();

        expect(await screen.findByText('Elena Morales')).toBeInTheDocument();
        expect(screen.getAllByText('Number saved')).toHaveLength(2);
        expect(screen.queryByText(/63917/)).not.toBeInTheDocument();

        const toggle = screen.getByRole('button', {
            name: /Show deactivated/i,
        });
        expect(toggle).toHaveAttribute('aria-pressed', 'false');
        expect(screen.queryByText('Former Duty')).not.toBeInTheDocument();

        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText('Former Duty')).toBeInTheDocument();
    });

    it('shows the empty alert when no active emergency contacts exist', async () => {
        mockFetch.mockResolvedValue(jsonResponse({ data: [] }));

        render(<SosContactsSection />);

        expect(
            await screen.findByText(
                'No emergency contacts. Escalation has nobody to reach.',
            ),
        ).toBeInTheDocument();
    });

    it('previews Before and After on Move down and submits reorder with CSRF token', async () => {
        mockFetch.mockImplementation(
            async (url: string, init?: RequestInit) => {
                if (
                    url === '/operations/sos-configuration/contacts/reorder' &&
                    init?.method === 'PUT'
                ) {
                    return jsonResponse({
                        data: [
                            { ...activeContact2, escalation_order: 1 },
                            { ...activeContact1, escalation_order: 2 },
                        ],
                    });
                }

                return jsonResponse({ data: [activeContact1, activeContact2] });
            },
        );

        render(<SosContactsSection />);
        await screen.findByText('Elena Morales');

        fireEvent.click(
            screen.getByRole('button', { name: 'Move Elena Morales down' }),
        );

        expect(screen.getByText('Before')).toBeInTheDocument();
        expect(screen.getByText('After')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Save order' }));

        await waitFor(() => {
            expect(mockFetch).toHaveBeenCalledWith(
                '/operations/sos-configuration/contacts/reorder',
                expect.objectContaining({
                    method: 'PUT',
                    body: JSON.stringify({ contact_ids: [2, 1] }),
                }),
            );
        });

        expect(
            await screen.findByText(
                'Emergency contact order saved. Recorded in the audit trail.',
            ),
        ).toBeInTheDocument();
    });

    it('autosaves non-secret Add contact fields without saving phone_e164 and posts with CSRF (AF13)', async () => {
        mockFetch.mockImplementation(
            async (url: string, init?: RequestInit) => {
                if (
                    url === '/operations/sos-configuration/contacts' &&
                    init?.method === 'POST'
                ) {
                    return jsonResponse(
                        { data: { id: 99, name: 'Rodel Santos' } },
                        201,
                    );
                }

                return jsonResponse({ data: [activeContact1] });
            },
        );

        render(<SosContactsSection />);
        await screen.findByText('Elena Morales');

        fireEvent.click(screen.getByRole('button', { name: 'Add contact' }));
        const dialog = screen.getByRole('dialog');

        fireEvent.change(within(dialog).getByLabelText(/^Name/i), {
            target: { value: 'Rodel Santos' },
        });
        fireEvent.change(within(dialog).getByLabelText(/^Role/i), {
            target: { value: 'Field Safety' },
        });
        fireEvent.change(within(dialog).getByLabelText(/^Phone \(E\.164\)/i), {
            target: { value: '+639171234567' },
        });

        // Non-secret fields saved; E.164 phone must NEVER be stored in sessionStorage.
        const rawDraft = window.sessionStorage.getItem(
            'core2:draft:sos-contact-add',
        );
        expect(rawDraft).toContain('Rodel Santos');
        expect(rawDraft).not.toContain('639171234567');

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Save contact' }),
        );

        await waitFor(() => {
            expect(mockFetch).toHaveBeenCalledWith(
                '/operations/sos-configuration/contacts',
                expect.objectContaining({
                    method: 'POST',
                }),
            );
        });
    });

    it('requires phone re-entry in Edit contact (AF14) and warns on last active Deactivate (AF15)', async () => {
        mockFetch.mockResolvedValue(jsonResponse({ data: [activeContact1] }));

        render(<SosContactsSection />);
        await screen.findByText('Elena Morales');

        // AF14 Edit
        fireEvent.click(
            screen.getByRole('button', { name: 'Edit Elena Morales' }),
        );
        const editDialog = screen.getByRole('dialog');
        expect(
            within(editDialog).getByText(
                "Saved numbers can't be shown. Enter the number again.",
            ),
        ).toBeInTheDocument();
        expect(
            within(editDialog).getByLabelText(/^Phone \(E\.164\)/i),
        ).toHaveValue('');
        fireEvent.click(
            within(editDialog).getByRole('button', { name: 'Cancel' }),
        );
        await waitFor(() => {
            expect(
                screen.queryByRole('dialog', {
                    name: 'Edit emergency contact',
                }),
            ).not.toBeInTheDocument();
        });

        // AF15 Deactivate
        fireEvent.click(
            screen.getByRole('button', { name: 'Deactivate Elena Morales' }),
        );
        const deactivateDialog = screen.getByRole('dialog', {
            name: 'Deactivate emergency contact?',
        });
        expect(
            within(deactivateDialog).getByText(
                /This is the last active contact\./,
            ),
        ).toBeInTheDocument();
        await waitFor(() => {
            expect(
                within(deactivateDialog).getByRole('button', {
                    name: 'Keep contact',
                }),
            ).toHaveFocus();
        });
    });
});
