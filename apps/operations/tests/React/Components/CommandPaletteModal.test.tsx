import { router } from '@inertiajs/react';
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
} from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import {
    afterAll,
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { CommandPaletteModal } from '@/components/workspace/command-palette-modal';
import { LiveWorkspaceShell } from '@/components/workspace/live-workspace-shell';
import ErrorPage from '@/pages/error';
import type { WorkspaceNavigationItem } from '@/types/workspace';

const sampleNavigation: WorkspaceNavigationItem[] = [
    { id: 'overview', key: 'overview', label: 'Today', group: null },
    { id: 'dispatch', key: 'dispatch', label: 'Dispatch', group: null },
    {
        id: 'assets',
        key: 'fleet',
        label: 'Fleet',
        group: null,
    },
    {
        id: 'users',
        key: 'users',
        label: 'Users & access',
        group: 'administration',
    },
];

describe('CommandPaletteModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers({ shouldAdvanceTime: true });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('renders search landmark, accessible label, and filters navigation pages + Account + Notifications', () => {
        const onNavigate = vi.fn();
        const onNavigateUrl = vi.fn();
        const onClose = vi.fn();

        render(
            <CommandPaletteModal
                open={true}
                onClose={onClose}
                navigation={sampleNavigation}
                onNavigate={onNavigate}
                onNavigateUrl={onNavigateUrl}
            />,
        );

        expect(
            screen.getByRole('dialog', { name: 'Search or jump' }),
        ).toBeInTheDocument();
        expect(document.querySelector('search')).toBeInTheDocument();

        const input = screen.getByRole('combobox', { name: 'Search or jump' });
        expect(input).toHaveAttribute('autocomplete', 'off');
        expect(input).toHaveAttribute('spellcheck', 'false');
        expect(input).toHaveFocus();

        fireEvent.change(input, { target: { value: 'disp' } });
        expect(
            screen.getByRole('option', { name: /Dispatch/i }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('option', { name: /Fleet/i }),
        ).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('option', { name: /Dispatch/i }));
        expect(onNavigate).toHaveBeenCalledWith(sampleNavigation[1]);
        expect(onClose).toHaveBeenCalled();

        // Also shows Account and Notifications
        fireEvent.change(input, { target: { value: 'acc' } });
        fireEvent.click(screen.getByRole('option', { name: /Account/i }));
        expect(onNavigateUrl).toHaveBeenCalledWith('/account');
    });

    it('debounces server search for 2+ characters and renders grouped results', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                dispatches: [
                    {
                        id: 42,
                        reference: 'DSP-042',
                        title: 'Harbor Lift',
                        client: 'Port Corp',
                        site: 'Pier 4',
                        status: { value: 'dispatched', label: 'Dispatched' },
                        url: '/operations/dispatch-jobs/42',
                    },
                ],
                assets: [
                    {
                        id: 9,
                        code: 'CRN-09',
                        name: 'Tadano 80T',
                        kind: 'mobile_crane',
                        subtype: 'mobile_crane',
                        scope: 'equipment',
                        status: { value: 'available', label: 'Available' },
                        url: '/operations?view=assets&asset_scope=equipment&asset_search=CRN-09',
                    },
                ],
                people: [
                    {
                        id: 3,
                        name: 'Maria Santos',
                        role_label: 'Operations Manager',
                        url: '/operations?view=users',
                    },
                ],
            }),
        });
        vi.stubGlobal('fetch', fetchMock);

        const onNavigateUrl = vi.fn();

        render(
            <CommandPaletteModal
                open={true}
                onClose={vi.fn()}
                navigation={sampleNavigation}
                onNavigate={vi.fn()}
                onNavigateUrl={onNavigateUrl}
            />,
        );

        const input = screen.getByRole('combobox', { name: 'Search or jump' });

        // Single character does not call /operations/search
        fireEvent.change(input, { target: { value: 'a' } });
        await act(async () => {
            vi.advanceTimersByTime(300);
        });
        expect(fetchMock).not.toHaveBeenCalled();

        // 2+ characters triggers debounced fetch
        fireEvent.change(input, { target: { value: '04' } });
        await act(async () => {
            vi.advanceTimersByTime(220);
        });

        await waitFor(() => {
            expect(fetchMock).toHaveBeenCalledWith(
                '/operations/search?q=04',
                expect.objectContaining({
                    headers: expect.objectContaining({
                        Accept: 'application/json',
                    }),
                }),
            );
        });

        expect(
            await screen.findByRole('option', {
                name: /DSP-042 · Harbor Lift/i,
            }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('option', { name: /CRN-09 · Tadano 80T/i }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('option', { name: /Maria Santos/i }),
        ).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('option', { name: /DSP-042 · Harbor Lift/i }),
        );
        expect(onNavigateUrl).toHaveBeenCalledWith(
            '/operations/dispatch-jobs/42',
        );
    });

    it('supports ArrowDown/ArrowUp/Enter navigation and ignores Enter during IME composition', () => {
        const onNavigate = vi.fn();
        const onClose = vi.fn();

        render(
            <CommandPaletteModal
                open={true}
                onClose={onClose}
                navigation={sampleNavigation}
                onNavigate={onNavigate}
                onNavigateUrl={vi.fn()}
            />,
        );

        const input = screen.getByRole('combobox', { name: 'Search or jump' });

        // Move from Today (index 0) -> Dispatch (index 1)
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        const dispatchOption = screen.getByRole('option', {
            name: /Dispatch/i,
        });
        expect(dispatchOption).toHaveAttribute('aria-selected', 'true');

        // Enter while composing (isComposing: true) MUST NOT select
        const composingEvent = new KeyboardEvent('keydown', {
            key: 'Enter',
            bubbles: true,
            cancelable: true,
            isComposing: true,
        });
        input.dispatchEvent(composingEvent);
        expect(onNavigate).not.toHaveBeenCalled();

        // Enter with keyCode 229 (Safari IME fallback) MUST NOT select
        fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
        expect(onNavigate).not.toHaveBeenCalled();

        // Normal Enter selects active item
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(onNavigate).toHaveBeenCalledWith(sampleNavigation[1]);
        expect(onClose).toHaveBeenCalled();
    });

    it('closes when Escape is pressed', () => {
        const onClose = vi.fn();

        render(
            <CommandPaletteModal
                open={true}
                onClose={onClose}
                navigation={sampleNavigation}
                onNavigate={vi.fn()}
                onNavigateUrl={vi.fn()}
            />,
        );

        const input = screen.getByRole('combobox', { name: 'Search or jump' });
        fireEvent.keyDown(input, { key: 'Escape' });
        expect(onClose).toHaveBeenCalled();
    });

    it('highlights the active palette option with Penpot warm gold tint and leaves inactive options neutral', () => {
        render(
            <CommandPaletteModal
                open={true}
                onClose={vi.fn()}
                navigation={sampleNavigation}
                onNavigate={vi.fn()}
                onNavigateUrl={vi.fn()}
            />,
        );

        const options = screen.getAllByRole('option');
        expect(options.length).toBeGreaterThan(1);
        expect(options[0]).toHaveAttribute('aria-selected', 'true');
        // v3: the active option uses the selected-row tint and full border, never a side bar.
        expect(options[0].className).toMatch(/\bui-table-row-selected\b/);

        for (const option of options.slice(1)) {
            expect(option.className).not.toMatch(/\bui-table-row-selected\b/);
            expect(option.className).not.toMatch(/\bbg-brand/);
        }
    });

    it('shows Live tracking under Pages when canViewTracking is enabled and opens the live map', () => {
        const onNavigateUrl = vi.fn();
        const onClose = vi.fn();

        const { rerender } = render(
            <CommandPaletteModal
                open={true}
                onClose={onClose}
                navigation={sampleNavigation}
                onNavigate={vi.fn()}
                onNavigateUrl={onNavigateUrl}
                canViewTracking={false}
            />,
        );

        expect(
            screen.queryByRole('option', { name: /Live tracking/i }),
        ).not.toBeInTheDocument();

        rerender(
            <CommandPaletteModal
                open={true}
                onClose={onClose}
                navigation={sampleNavigation}
                onNavigate={vi.fn()}
                onNavigateUrl={onNavigateUrl}
                canViewTracking={true}
            />,
        );

        const input = screen.getByRole('combobox', { name: 'Search or jump' });
        fireEvent.change(input, { target: { value: 'tracking' } });

        const option = screen.getByRole('option', { name: /Live tracking/i });
        expect(option).toBeInTheDocument();
        fireEvent.click(option);

        expect(onNavigateUrl).toHaveBeenCalledWith(
            '/?view=assets&asset_view=map',
        );
        expect(onClose).toHaveBeenCalled();
    });
});

describe('LiveWorkspaceShell Command Palette Shortcut', () => {
    let previousSkipAnimations: boolean | undefined;

    beforeAll(() => {
        previousSkipAnimations = MotionGlobalConfig.skipAnimations;
        MotionGlobalConfig.skipAnimations = true;
    });

    afterAll(() => {
        MotionGlobalConfig.skipAnimations = previousSkipAnimations;
    });

    beforeEach(() => {
        vi.clearAllMocks();
        Object.defineProperty(window, 'matchMedia', {
            writable: true,
            value: vi.fn().mockImplementation((query: string) => ({
                matches: query === '(min-width: 840px)',
                media: query,
                onchange: null,
                addListener: vi.fn(),
                removeListener: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                dispatchEvent: vi.fn(),
            })),
        });
    });

    it('opens on Ctrl+K and sidebar trigger, and ignores Ctrl+K in inputs except when already open', async () => {
        render(
            <LiveWorkspaceShell
                navigation={sampleNavigation}
                section="overview"
                stale={false}
                refreshing={false}
                onNavigate={vi.fn()}
                onSectionChange={vi.fn()}
                onRefresh={vi.fn()}
                onRefreshNotifications={vi.fn()}
            >
                <input aria-label="Workspace form field" />
            </LiveWorkspaceShell>,
        );

        // Ignore Ctrl+K when focused inside an input while palette is closed
        const formInput = screen.getByLabelText('Workspace form field');
        formInput.focus();
        fireEvent.keyDown(formInput, { key: 'k', ctrlKey: true });
        expect(
            screen.queryByRole('dialog', { name: 'Search or jump' }),
        ).not.toBeInTheDocument();

        // Unified Search or jump (Ctrl K) sidebar button opens the command palette
        expect(screen.queryByLabelText('Search pages')).not.toBeInTheDocument();
        const sidebarSearchButton = screen.getByRole('button', {
            name: 'Search or jump (Ctrl K)',
        });
        fireEvent.click(sidebarSearchButton);
        expect(
            screen.getByRole('dialog', { name: 'Search or jump' }),
        ).toBeInTheDocument();
        fireEvent.keyDown(window, { key: 'Escape' });

        // Open with global Ctrl+K outside inputs
        fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
        expect(
            screen.getByRole('dialog', { name: 'Search or jump' }),
        ).toBeInTheDocument();

        // Pressing Ctrl+K while focus is inside the palette input toggles it closed
        const paletteInput = screen.getByRole('combobox', {
            name: 'Search or jump',
        });
        fireEvent.keyDown(paletteInput, { key: 'k', ctrlKey: true });
        await waitFor(() => {
            expect(
                screen.queryByRole('dialog', { name: 'Search or jump' }),
            ).not.toBeInTheDocument();
        });

        // Clicking sidebar Ctrl K button opens it
        fireEvent.click(
            screen.getByRole('button', { name: 'Search or jump (Ctrl K)' }),
        );
        expect(
            screen.getByRole('dialog', { name: 'Search or jump' }),
        ).toBeInTheDocument();
    });
});

describe('ErrorPage M18 No Access in Authenticated Shell', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Object.defineProperty(window, 'matchMedia', {
            writable: true,
            value: vi.fn().mockImplementation((query: string) => ({
                matches: true,
                media: query,
                onchange: null,
                addListener: vi.fn(),
                removeListener: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                dispatchEvent: vi.fn(),
            })),
        });
    });

    it('renders authenticated 403 inside LiveWorkspaceShell with Go to Today and sidebar navigation', () => {
        const visitMock = vi.mocked(router.visit);

        render(<ErrorPage status={403} navigation={sampleNavigation} />);

        expect(
            screen.getByRole('heading', { level: 1, name: 'No access' }),
        ).toBeInTheDocument();
        expect(
            screen.getByText(
                "You don't have access to this page — Your role does not include it. Ask a System Administrator if you need it.",
            ),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /Notifications/i }),
        ).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Go to Today/i }));
        expect(visitMock).toHaveBeenCalledWith('/operations');

        fireEvent.click(screen.getByRole('button', { name: 'Dispatch' }));
        expect(visitMock).toHaveBeenCalledWith(
            expect.stringContaining('/operations?view=dispatch'),
        );
    });

    it('renders unauthenticated 403 and other error statuses standalone outside LiveWorkspaceShell', () => {
        const { rerender } = render(<ErrorPage status={403} />);
        expect(
            screen.getByRole('heading', { level: 1, name: 'No access' }),
        ).toBeInTheDocument();
        expect(
            screen.queryByLabelText('Workspace navigation'),
        ).not.toBeInTheDocument();

        rerender(<ErrorPage status={404} />);
        expect(
            screen.getByRole('heading', {
                level: 1,
                name: 'Page not found',
            }),
        ).toBeInTheDocument();
    });
});
