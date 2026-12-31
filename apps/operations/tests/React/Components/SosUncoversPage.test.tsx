import { router } from '@inertiajs/react';
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
} from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Drawer } from '@/components/ui/drawer';
import { Modal } from '@/components/ui/modal';
import { LiveWorkspaceShell } from '@/components/workspace/live-workspace-shell';
import { WorkspaceSectionContent } from '@/components/workspace/workspace-page/workspace-section-content';
import { installSosVisits } from '@/lib/sos-visit';
import type { SosIncidentViewModel } from '@/types/workspace';

const never = vi.hoisted(() => new Promise<never>(() => undefined));

vi.mock('@/components/workspace/workspace-page/workspace-lazy-sections', () =>
    import('react').then(({ lazy }) => ({
        SosResponseQueue: lazy(() => never),
        FuelSurface: () => (
            <section>
                <Modal open onClose={vi.fn()} title="Approve fuel">
                    <input aria-label="Paper PO" />
                </Modal>
            </section>
        ),
    })),
);

const incident = {
    id: 'sos-1',
    category: { value: 'other', label: 'Other' },
    status: { value: 'active', label: 'Active' },
    worker: { id: 22, name: 'Carlos Reyes', phone: null },
    received_at: '2026-09-10T08:00:00Z',
    delivery_attempts: [],
} as unknown as SosIncidentViewModel;

let visitCount = 0;

function fire(name: string, detail: unknown) {
    act(() => {
        document.dispatchEvent(new CustomEvent(`inertia:${name}`, { detail }));
    });
}

function openSos(href = '/?view=sos') {
    const visit = {
        id: `visit-${++visitCount}`,
        url: new URL(href, window.location.origin),
        method: 'get',
        async: false,
        prefetch: false,
    };
    fire('start', { visit });

    return {
        fail: () => fire('finish', { visit }),
        arrive: () => {
            fire('success', { visitId: visit.id });
            fire('finish', { visit });
        },
    };
}

let uninstall: () => void;

beforeEach(() => {
    window.history.replaceState(null, '', '/?view=fuel');
    uninstall = installSosVisits();
});
afterEach(() => uninstall());

function TwoLayers() {
    const [drawer, setDrawer] = useState(true);
    const [dialog, setDialog] = useState(true);

    return (
        <main id="workspace-content" tabIndex={-1} aria-label="Workspace">
            <button type="button" onClick={() => setDialog(true)}>
                Open dialog
            </button>
            <Drawer
                open={drawer}
                onClose={() => setDrawer(false)}
                aria-label="Unit"
            >
                <button type="button">Edit</button>
            </Drawer>
            <Modal
                open={dialog}
                onClose={() => setDialog(false)}
                title="Reason"
            >
                <input aria-label="Reason text" />
            </Modal>
        </main>
    );
}

describe('opening an SOS uncovers the page', () => {
    it('takes every dialog and drawer away at once, while the page still loads', () => {
        render(<TwoLayers />);
        expect(screen.getAllByRole('dialog')).toHaveLength(2);

        openSos();

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(document.querySelector('[data-modal-dialog="true"]')).toBeNull();
        expect(screen.getByRole('main')).not.toHaveAttribute('inert');
        expect(screen.getByRole('main')).toHaveFocus();
        expect(document.body.style.overflow).not.toBe('hidden');
    });

    it('brings them back with what was typed when the SOS page cannot load', () => {
        render(<TwoLayers />);
        fireEvent.change(screen.getByLabelText('Reason text'), {
            target: { value: 'Leaking hose' },
        });

        openSos().fail();

        expect(screen.getAllByRole('dialog')).toHaveLength(2);
        expect(screen.getByLabelText('Reason text')).toHaveValue(
            'Leaking hose',
        );
    });

    it('keeps them away once the SOS page is there, and still opens new ones', () => {
        const { unmount } = render(<TwoLayers />);
        openSos().arrive();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        unmount();

        render(<TwoLayers />);
        expect(screen.getAllByRole('dialog')).toHaveLength(2);
    });

    it('a second press while the first is loading does not bring them back', () => {
        render(<TwoLayers />);
        const first = openSos();
        openSos();
        first.fail();

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('leaves dialogs alone for any other page and for dialogs of the SOS page', () => {
        render(<TwoLayers />);
        openSos('/?view=assets');
        expect(screen.getAllByRole('dialog')).toHaveLength(2);

        window.history.replaceState(null, '', '/?view=sos');
        openSos();
        expect(screen.getAllByRole('dialog')).toHaveLength(2);
    });
});

describe('the page behind overlays that close together', () => {
    // React cleans up siblings in tree order, not last opened first.
    const Siblings = ({
        first,
        second,
        sheet,
    }: {
        first: boolean;
        second: boolean;
        sheet: boolean;
    }) => (
        <>
            <main id="workspace-content" tabIndex={-1} aria-label="Workspace">
                Page
            </main>
            <Modal open={first} onClose={vi.fn()} title="First">
                <button type="button">One</button>
            </Modal>
            <Modal open={second} onClose={vi.fn()} title="Second">
                <button type="button">Two</button>
            </Modal>
            <Drawer open={sheet} onClose={vi.fn()} aria-label="Sheet">
                <button type="button">Three</button>
            </Drawer>
        </>
    );
    const show = (first: boolean, second: boolean, sheet: boolean) => (
        <Siblings first={first} second={second} sheet={sheet} />
    );
    const isFree = () => {
        expect(document.body.style.overflow).toBe('');
        expect(
            document.getElementById('workspace-content'),
        ).not.toHaveAttribute('inert');
        expect(screen.getByRole('main')).toHaveFocus();
    };

    it.each([
        ['first opened first', [false, true, true], [false, false, true]],
        ['last opened first', [true, true, false], [true, false, false]],
        ['all at once', [false, false, false], [false, false, false]],
    ])('can scroll again after they close: %s', (_name, step, next) => {
        const { rerender } = render(show(true, false, false));
        rerender(show(true, true, false));
        rerender(show(true, true, true));
        expect(document.body.style.overflow).toBe('hidden');

        for (const [first, second, sheet] of [step, next]) {
            rerender(show(first, second, sheet));

            if (first || second || sheet) {
                expect(document.body.style.overflow).toBe('hidden');
            }
        }

        rerender(show(false, false, false));

        isFree();
    });

    it('can scroll again after an SOS takes them away, and after it fails and they close', () => {
        const { rerender } = render(show(true, false, false));
        rerender(show(true, true, true));

        const sos = openSos();
        isFree();

        sos.fail();
        expect(document.body.style.overflow).toBe('hidden');
        expect(screen.getAllByRole('dialog')).toHaveLength(3);

        rerender(show(false, false, false));
        expect(document.body.style.overflow).toBe('');
        expect(
            document.getElementById('workspace-content'),
        ).not.toHaveAttribute('inert');
    });
});

describe('the workspace while the SOS page loads', () => {
    // React hides the old section but keeps its dialogs in <body> on screen
    // until the lazy section that replaces it has loaded.
    it('drops the dialog of the section it leaves before the SOS screen is there', () => {
        const state = {
            props: { activeSosIncidents: [incident] },
            pageParams: new URLSearchParams(),
            availableSections: ['fuel', 'sos'],
            sectionVisitError: null,
            sectionReady: true,
        };
        const at = (section: string) =>
            ({
                ...state,
                props: { ...state.props, navigation: [], capabilities: {} },
                availableSection: section,
                sectionViewKey: section,
            }) as never;
        const { rerender } = render(
            <WorkspaceSectionContent state={at('fuel')} />,
        );
        expect(screen.getByRole('dialog')).toBeInTheDocument();

        rerender(<WorkspaceSectionContent state={at('sos')} />);

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('closes the help drawer of the shell and gives the SOS page the focus', () => {
        const visit = vi.spyOn(router, 'visit');
        const shell = (section: 'fuel' | 'sos') => (
            <LiveWorkspaceShell
                navigation={[]}
                section={section}
                stale={false}
                refreshing={false}
                sosIncidents={[incident]}
                onNavigate={vi.fn()}
                onSectionChange={vi.fn()}
                onRefresh={vi.fn()}
                onRefreshNotifications={vi.fn()}
            >
                Page
            </LiveWorkspaceShell>
        );
        const { rerender } = render(shell('fuel'));
        fireEvent.click(screen.getByRole('button', { name: 'Help' }));
        expect(screen.getByRole('dialog')).toBeInTheDocument();

        const sos = openSos();
        rerender(shell('sos'));
        sos.arrive();

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(screen.getByRole('main')).toHaveFocus();

        fireEvent.click(screen.getByRole('button', { name: 'Help' }));
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        visit.mockRestore();
    });

    it.each([
        ['help', () => screen.getByRole('button', { name: 'Help' })],
        [
            'search',
            () => screen.getByRole('button', { name: /Search or jump/ }),
        ],
        [
            'notifications',
            () => screen.getByRole('button', { name: /notifications/i }),
        ],
    ])(
        'closes %s when the SOS page is already open, but not a dialog of that page',
        async (_name, trigger) => {
            window.history.replaceState(null, '', '/?view=sos');
            render(
                <LiveWorkspaceShell
                    navigation={[]}
                    section="sos"
                    stale={false}
                    refreshing={false}
                    sosIncidents={[incident]}
                    onNavigate={vi.fn()}
                    onSectionChange={vi.fn()}
                    onRefresh={vi.fn()}
                    onRefreshNotifications={vi.fn()}
                >
                    <Modal open onClose={vi.fn()} title="Resolve SOS">
                        <input aria-label="Closing note" />
                    </Modal>
                </LiveWorkspaceShell>,
            );
            fireEvent.click(trigger());
            expect(screen.getAllByRole('dialog')).toHaveLength(2);

            openSos().arrive();

            await waitFor(() =>
                expect(screen.getAllByRole('dialog')).toHaveLength(1),
            );
            expect(screen.getByRole('dialog')).toHaveAccessibleName(
                'Resolve SOS',
            );
        },
    );
});
