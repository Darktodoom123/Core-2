import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceFlash } from '@/types/workspace';

const page = vi.hoisted(() => ({
    props: {} as { flash?: WorkspaceFlash | null },
}));

vi.mock('@inertiajs/react', () => ({ usePage: () => page }));

/** A new document: the module starts again and reads what was already shown. */
async function open() {
    vi.resetModules();
    const { useFlash } = await import('@/hooks/use-flash');

    return function Message() {
        return <p>{useFlash()?.message ?? 'No message'}</p>;
    };
}

const flash = (id: string): WorkspaceFlash => ({
    id,
    tone: 'success',
    message: `Saved ${id}.`,
});

const goBack = (state: unknown) =>
    window.dispatchEvent(new PopStateEvent('popstate', { state }));

afterEach(() => window.sessionStorage.clear());

describe('a flash message', () => {
    it('stays while its page is read and is not said again from history', async () => {
        page.props = { flash: flash('a') };
        const Message = await open();
        const view = render(<Message />);
        view.rerender(<Message />);
        expect(screen.getByText('Saved a.')).toBeInTheDocument();

        // Another page, then the browser's Back hands the stored props back.
        goBack({ page: {} });
        page.props = { flash: { ...flash('a') } };
        view.rerender(<Message />);
        expect(screen.getByText('No message')).toBeInTheDocument();

        page.props = { flash: flash('b') };
        view.rerender(<Message />);
        expect(screen.getByText('Saved b.')).toBeInTheDocument();
    });

    it('stays when only a link within the page is followed', async () => {
        page.props = { flash: flash('c') };
        const Message = await open();
        const view = render(<Message />);

        goBack(null);
        view.rerender(<Message />);

        expect(screen.getByText('Saved c.')).toBeInTheDocument();
    });

    it('is not said again when a later document restores the page', async () => {
        page.props = { flash: flash('d') };
        const First = await open();
        render(<First />).unmount();

        const Again = await open();
        render(<Again />);

        expect(screen.getByText('No message')).toBeInTheDocument();
    });
});
