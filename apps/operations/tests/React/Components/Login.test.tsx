import { render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import Login from '@/pages/auth/login';

let mockErrors: Record<string, string> = {};

vi.mock('@inertiajs/react', () => ({
    Head: ({ title }: { title?: string }) => <title>{title}</title>,
    Link: ({
        href,
        children,
        ...props
    }: {
        href: string;
        children: React.ReactNode;
    }) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
    usePage: () => ({
        props: { flash: null, errors: mockErrors },
        url: '/login',
    }),
    useForm: (initial: { username: string; password: string }) => {
        const [data, setDataState] = useState(initial);

        return {
            data,
            errors: mockErrors,
            processing: false,
            setData: (key: 'username' | 'password', value: string) =>
                setDataState((prev) => ({ ...prev, [key]: value })),
            post: vi.fn(),
            reset: vi.fn(),
        };
    },
}));

describe('Login Page Component', () => {
    it('renders email and unexpected validation errors in the top alert banner', () => {
        mockErrors = {
            email: 'Your account email is not authorized for sign-in.',
        };

        render(<Login />);

        expect(screen.getByRole('alert')).toHaveTextContent(
            'Your account email is not authorized for sign-in.',
        );
    });

    it('falls back to any other form error when username, password, and email are absent', () => {
        mockErrors = {
            account: 'Account is temporarily locked.',
        };

        render(<Login />);

        expect(screen.getByRole('alert')).toHaveTextContent(
            'Account is temporarily locked.',
        );
    });

    it('tabs from username to password before the forgot link', () => {
        mockErrors = {};
        render(<Login />);
        const password = screen.getByLabelText('Password', {
            selector: 'input',
        });
        const forgot = screen.getByRole('link', { name: 'Forgot?' });

        expect(
            screen
                .getByLabelText('Username')
                .compareDocumentPosition(password) &
                Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        expect(
            password.compareDocumentPosition(forgot) &
                Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
    });
});
