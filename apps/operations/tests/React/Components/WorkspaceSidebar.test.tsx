import type * as InertiaReact from '@inertiajs/react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveWorkspaceShell } from '@/components/workspace/live-workspace-shell';
import { WorkspaceSidebar } from '@/components/workspace/workspace-sidebar';
import { installSosVisits } from '@/lib/sos-visit';
import type {
    SosIncidentViewModel,
    WorkspaceNavigationItem,
} from '@/types/workspace';

const mockState = vi.hoisted(() => ({
    url: '/operations',
    roleLabel: 'Operations Manager' as string | null,
    userName: 'Elena Morales',
    badges: undefined as unknown,
}));

vi.mock('@inertiajs/react', async (importOriginal) => {
    const actual = await importOriginal<typeof InertiaReact>();

    return {
        ...actual,
        usePage: () => ({
            props: {
                auth: {
                    user: {
                        id: 1,
                        name: mockState.userName,
                        username: 'elena.morales',
                        email: 'elena@alibaton.ph',
                        email_verified_at: '2026-09-01T00:00:00Z',
                        created_at: '2026-09-01T00:00:00Z',
                        updated_at: '2026-09-01T00:00:00Z',
                    },
                    role_label: mockState.roleLabel,
                },
                badges: mockState.badges,
                flash: {},
                errors: {},
            },
            url: mockState.url,
            component: 'Workspace',
            version: null,
        }),
    };
});

const managerNav: WorkspaceNavigationItem[] = [
    { id: 'overview', key: 'overview', label: 'Today', group: null },
    { id: 'dispatch', key: 'dispatch', label: 'Dispatch', group: null },
    {
        id: 'dispatch',
        key: 'assign',
        label: 'Assign',
        group: null,
        params: { dispatch_view: 'schedule', dispatch_mode: 'resources' },
    },
    {
        id: 'assets',
        key: 'fleet',
        label: 'Fleet',
        group: null,
        params: { asset_scope: 'fleet' },
    },
    {
        id: 'assets',
        key: 'equipment',
        label: 'Cranes & equipment',
        group: null,
        params: { asset_scope: 'equipment' },
    },
    { id: 'fuel', key: 'fuel', label: 'Fuel', group: null },
    {
        id: 'reports',
        key: 'reports',
        label: 'Completion records',
        group: 'records',
    },
    {
        id: 'reports',
        key: 'asset-reports',
        label: 'Reports',
        group: 'records',
        params: { report: 'asset' },
    },
    {
        id: 'sos',
        key: 'sos',
        label: 'SOS incidents',
        group: 'records',
    },
];

const adminNav: WorkspaceNavigationItem[] = [
    { id: 'overview', key: 'overview', label: 'Today', group: null },
    { id: 'dispatch', key: 'dispatch', label: 'Dispatch', group: null },
    {
        id: 'assets',
        key: 'fleet',
        label: 'Fleet',
        group: null,
        params: { asset_scope: 'fleet' },
    },
    {
        id: 'assets',
        key: 'equipment',
        label: 'Cranes & equipment',
        group: null,
        params: { asset_scope: 'equipment' },
    },
    { id: 'fuel', key: 'fuel', label: 'Fuel', group: null },
    {
        id: 'archive',
        key: 'archive',
        label: 'Archived dispatches',
        group: 'records',
    },
    {
        id: 'sos',
        key: 'sos',
        label: 'SOS incidents',
        group: 'records',
    },
    {
        id: 'users',
        key: 'users',
        label: 'Users & access',
        group: 'administration',
    },
    {
        id: 'gpt-recommendations',
        key: 'gpt-recommendations',
        label: 'AI advice',
        group: 'administration',
    },
    {
        id: 'audit',
        key: 'audit',
        label: 'Audit trail',
        group: 'administration',
    },
];

function makeIncident(
    statusValue: 'active' | 'escalated' | 'acknowledged',
): SosIncidentViewModel {
    return {
        id: 'sos-901',
        category: { value: 'site_accident', label: 'Site accident' },
        status: {
            value: statusValue,
            label:
                statusValue === 'acknowledged'
                    ? 'Acknowledged'
                    : statusValue === 'escalated'
                      ? 'Escalated'
                      : 'Active',
        },
        note: null,
        worker: { id: 12, name: 'Rico Mendoza', phone: null },
        received_at: '2026-11-22T04:00:00Z',
        device_activated_at: null,
        escalation_due_at: null,
        escalated_at:
            statusValue === 'escalated' ? '2026-11-22T04:03:00Z' : null,
        acknowledged_at:
            statusValue === 'acknowledged' ? '2026-11-22T04:01:00Z' : null,
        acknowledged_by: null,
        resolved_at: null,
        resolved_by: null,
        resolution_code: null,
        resolution_notes: null,
        cancelled_at: null,
        cancellation_reason: null,
        dispatch: {
            id: 42,
            reference: 'DSP-042',
            title: 'Harbor Lift',
            site: 'Pier 4',
        },
        asset: null,
        location: null,
        delivery_attempts: [],
        can_acknowledge: statusValue !== 'acknowledged',
        can_resolve: true,
        can_cancel: false,
    };
}

function setMatchMedia(initialDesktop: boolean) {
    let isDesktop = initialDesktop;
    const listeners = new Map<
        string,
        Set<(event: MediaQueryListEvent) => void>
    >();

    Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: vi.fn().mockImplementation((query: string) => ({
            get matches() {
                return query === '(min-width: 840px)' ? isDesktop : false;
            },
            media: query,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn(
                (type: string, cb: (event: MediaQueryListEvent) => void) => {
                    if (!listeners.has(type)) {
                        listeners.set(type, new Set());
                    }

                    listeners.get(type)!.add(cb);
                },
            ),
            removeEventListener: vi.fn(
                (type: string, cb: (event: MediaQueryListEvent) => void) => {
                    listeners.get(type)?.delete(cb);
                },
            ),
            dispatchEvent: vi.fn(),
        })),
    });

    return {
        trigger(desktop: boolean) {
            isDesktop = desktop;
            const event = {
                matches: desktop,
                media: '(min-width: 840px)',
            } as MediaQueryListEvent;
            listeners.get('change')?.forEach((cb) => cb(event));
        },
    };
}

describe('WorkspaceSidebar Penpot Calm Light specification', () => {
    beforeEach(() => {
        mockState.url = '/operations';
        mockState.roleLabel = 'Operations Manager';
        mockState.userName = 'Elena Morales';
        setMatchMedia(true);
    });

    it('renders the v3 white active pill with ink indicator and calm muted inactive text', () => {
        const navRef = createRef<HTMLElement>();
        const closeRef = createRef<HTMLButtonElement>();

        render(
            <WorkspaceSidebar
                ref={navRef}
                closeButtonRef={closeRef}
                navigation={managerNav}
                activeKey="dispatch"
                badges={{
                    fleet: {
                        count: 2,
                        label: 'blocked from dispatch',
                        tone: 'neutral',
                    },
                    equipment: {
                        count: 3,
                        label: 'blocked from dispatch',
                        tone: 'neutral',
                    },
                    fuel: {
                        count: 4,
                        label: 'fuel requests waiting',
                        tone: 'warning',
                    },
                    dispatch: {
                        count: 0,
                        label: 'need you',
                        tone: 'neutral',
                    },
                }}
                mobileOpen={false}
                onNavigate={vi.fn()}
                onCloseMobile={vi.fn()}
                onOpenCommandPalette={vi.fn()}
            />,
        );

        const activeBtn = screen.getByRole('button', { name: 'Dispatch' });
        expect(activeBtn).toHaveAttribute('aria-current', 'page');
        expect(activeBtn).toHaveAttribute('data-sidebar-active', 'true');
        expect(activeBtn).toHaveClass('text-ink', 'ui-sidebar-active-pill');
        // v3: no gold on navigation; gold is reserved for the one main action.
        expect(activeBtn).not.toHaveClass('bg-brand-soft');

        const inactiveBtn = screen.getByRole('button', { name: 'Today' });
        expect(inactiveBtn).not.toHaveAttribute('aria-current');
        expect(inactiveBtn).toHaveClass('text-ink-soft');

        // Distinct blocking badges retain sr-only labels
        const fleetBtn = screen.getByRole('button', {
            name: /Fleet\s*,\s*2 blocked from dispatch/i,
        });
        expect(
            fleetBtn.querySelector('span[aria-hidden="true"]'),
        ).toHaveTextContent('2');
        const equipmentBtn = screen.getByRole('button', {
            name: /Cranes & equipment\s*,\s*3 blocked from dispatch/i,
        });
        expect(
            equipmentBtn.querySelector('span[aria-hidden="true"]'),
        ).toHaveTextContent('3');

        // Live-only warning badge with sr-only label
        const fuelBtn = screen.getByRole('button', {
            name: /Fuel\s*,\s*4 fuel requests waiting/i,
        });
        const fuelBadge = fuelBtn.querySelector('span[aria-hidden="true"]');
        expect(fuelBadge).toHaveClass(
            'bg-warning-soft',
            'text-warning',
            'border-warning-edge',
        );
        expect(fuelBadge).toHaveTextContent('4');

        // Dispatch badge with count 0 stays hidden
        expect(activeBtn.textContent).toBe('Dispatch');
    });

    it('renders the v3 Alibaton header, Core 2 · Admin subtitle, only the Administration heading, and single Ctrl K button', () => {
        mockState.roleLabel = 'System Administrator';
        mockState.userName = 'Carlo Reyes';
        const onOpenPalette = vi.fn();

        render(
            <WorkspaceSidebar
                ref={createRef<HTMLElement>()}
                closeButtonRef={createRef<HTMLButtonElement>()}
                navigation={adminNav}
                activeKey="users"
                badges={{}}
                mobileOpen={false}
                onNavigate={vi.fn()}
                onCloseMobile={vi.fn()}
                onOpenCommandPalette={onOpenPalette}
            />,
        );

        expect(screen.getByText('Alibaton')).toBeInTheDocument();
        expect(screen.getByText('Core 2 · Admin')).toBeInTheDocument();
        expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();

        const searchTrigger = screen.getByRole('button', {
            name: 'Search or jump (Ctrl K)',
        });
        expect(searchTrigger).toHaveClass(
            'max-md:min-h-11',
            '[@media(pointer:coarse)]:h-11',
        );
        fireEvent.click(searchTrigger);
        expect(onOpenPalette).toHaveBeenCalledTimes(1);

        // v3: Records items join the top list without a heading; Administration keeps one.
        expect(screen.queryByText('Records')).not.toBeInTheDocument();
        const archiveBtn = screen.getByRole('button', {
            name: 'Archived dispatches',
        });
        expect(archiveBtn).toBeInTheDocument();
        expect(archiveBtn).toHaveClass(
            'max-md:min-h-11',
            '[@media(pointer:coarse)]:h-11',
        );
        expect(screen.getByText('Administration')).toHaveClass(
            'text-xs',
            'font-semibold',
        );
        expect(screen.getByText('Administration')).not.toHaveClass('uppercase');
    });

    it('highlights Account footer with Penpot active pill on /account* and clears nav current state', () => {
        render(
            <WorkspaceSidebar
                ref={createRef<HTMLElement>()}
                closeButtonRef={createRef<HTMLButtonElement>()}
                navigation={managerNav}
                activeKey="dispatch"
                isAccountActive={true}
                badges={{}}
                mobileOpen={false}
                onNavigate={vi.fn()}
                onCloseMobile={vi.fn()}
            />,
        );

        const accountTrigger = screen.getByRole('button', {
            name: /Elena Morales/i,
        });
        expect(accountTrigger).toHaveAttribute('aria-current', 'page');
        expect(accountTrigger).toHaveAttribute('data-sidebar-active', 'true');
        expect(accountTrigger).toHaveClass(
            'text-ink',
            'ui-sidebar-active-pill',
        );
        expect(accountTrigger).not.toHaveClass('bg-brand-soft');

        expect(
            screen.getByRole('button', { name: 'Dispatch' }),
        ).not.toHaveAttribute('aria-current');
    });

    it('toggles role="dialog" from the (min-width: 840px) breakpoint only when open as a mobile drawer', () => {
        const media = setMatchMedia(false);
        render(
            <WorkspaceSidebar
                ref={createRef<HTMLElement>()}
                closeButtonRef={createRef<HTMLButtonElement>()}
                navigation={managerNav}
                activeKey="overview"
                badges={{}}
                mobileOpen={true}
                onNavigate={vi.fn()}
                onCloseMobile={vi.fn()}
            />,
        );

        expect(
            screen.getByRole('dialog', { name: 'Operations menu' }),
        ).toBeInTheDocument();

        act(() => {
            media.trigger(true);
        });

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
});

describe('Dispatch badge', () => {
    afterEach(() => {
        mockState.badges = undefined;
    });

    function show(total: number) {
        render(
            <LiveWorkspaceShell
                navigation={
                    [
                        {
                            id: 'dispatch',
                            label: 'Dispatch',
                            href: '/?view=dispatch',
                        },
                    ] as never
                }
                section={'overview' as never}
                stale={false}
                refreshing={false}
                title="Today"
                pendingApprovalCount={total}
                onNavigate={vi.fn()}
                onSectionChange={vi.fn()}
                onRefresh={vi.fn()}
                onRefreshNotifications={vi.fn()}
            >
                <div />
            </LiveWorkspaceShell>,
        );
    }

    it('names the parts of its number', () => {
        mockState.badges = {
            dispatch_needs_action: {
                total: 5,
                incoming: 3,
                declined: 1,
                delayed: 1,
            },
        };
        show(5);

        const item = screen.getAllByRole('button', { name: /^Dispatch/ })[0];
        expect(item).toHaveAccessibleName(
            'Dispatch, 5 need you: 3 new requests, 1 crew declined, 1 late or delayed',
        );
        expect(item).toHaveTextContent('5');
        expect(
            screen.getAllByTitle(
                '3 new requests, 1 crew declined, 1 late or delayed',
            ).length,
        ).toBeGreaterThan(0);
    });

    it.each([
        [4, 'Dispatch, 4 need you'],
        [1, 'Dispatch, 1 needs you'],
        [0, 'Dispatch'],
    ])(
        'names only the number when its parts are not known (%i)',
        (total, name) => {
            show(total);

            expect(
                screen.getAllByRole('button', { name }).length,
            ).toBeGreaterThan(0);
        },
    );
});

describe('Page header', () => {
    function show(
        props: Partial<Parameters<typeof LiveWorkspaceShell>[0]> = {},
    ) {
        return render(
            <LiveWorkspaceShell
                navigation={managerNav}
                section="dispatch"
                stale={false}
                refreshing={false}
                title="Dispatch"
                updatedAt="2026-10-15T08:00:00+08:00"
                onNavigate={vi.fn()}
                onSectionChange={vi.fn()}
                onRefresh={vi.fn()}
                onRefreshNotifications={vi.fn()}
                {...props}
            >
                <div />
            </LiveWorkspaceShell>,
        );
    }

    it('wraps a long subtitle instead of cutting it', () => {
        const text =
            '3 new requests · 1 crew declined · 1 delayed · 20 need crew or equipment';
        show({ subtitle: text });

        const line = screen.getByText(text);
        expect(line).not.toHaveClass('truncate');
        expect(line).toHaveClass('max-[839px]:basis-full');
    });

    it('keeps the refreshing note out of the page flow', () => {
        show({ refreshing: true });

        const note = screen.getByText('Refreshing').closest('p');
        expect(note).toHaveClass('max-[839px]:sr-only', 'min-[840px]:absolute');
    });

    it.each([
        ['New dispatch', true],
        ['Export job reports', false],
    ])(
        'names the button on a phone (%s), in view when it fits',
        (label, fits) => {
            show({ primaryAction: { label, onClick: vi.fn() } });

            const button = screen.getByRole('button', { name: label });
            expect(button).toHaveAttribute('title', label);
            expect(
                within(button)
                    .getByText(label)
                    .classList.contains('min-[385px]:not-sr-only'),
            ).toBe(fits);
        },
    );
});

describe('LiveWorkspaceShell SOS top strip integration', () => {
    beforeEach(() => {
        mockState.url = '/operations';
        mockState.roleLabel = 'Operations Manager';
        setMatchMedia(true);
    });

    it('keeps --sos-strip-h at 0px when no SOS incidents are active', () => {
        const { container } = render(
            <LiveWorkspaceShell
                navigation={managerNav}
                section="overview"
                stale={false}
                refreshing={false}
                sosIncidents={[]}
                onNavigate={vi.fn()}
                onSectionChange={vi.fn()}
                onRefresh={vi.fn()}
                onRefreshNotifications={vi.fn()}
            >
                <div id="inner-test">Content</div>
            </LiveWorkspaceShell>,
        );

        const rootGrid = container.firstElementChild as HTMLElement;
        expect(rootGrid.style.getPropertyValue('--sos-strip-h')).toBe('0px');
        expect(document.getElementById('sos-alert-strip')).toBeNull();
        expect(
            screen.queryByRole('link', { name: 'Go to active SOS' }),
        ).not.toBeInTheDocument();
    });

    it('renders the 40px v3 SOS strip with Go to active SOS and opens the SOS queue', () => {
        const onSectionChange = vi.fn();
        const { container } = render(
            <LiveWorkspaceShell
                navigation={managerNav}
                section="overview"
                stale={false}
                refreshing={false}
                sosIncidents={[makeIncident('escalated')]}
                onNavigate={vi.fn()}
                onSectionChange={onSectionChange}
                onRefresh={vi.fn()}
                onRefreshNotifications={vi.fn()}
            >
                <div>Content</div>
            </LiveWorkspaceShell>,
        );

        const rootGrid = container.firstElementChild as HTMLElement;
        expect(rootGrid.style.getPropertyValue('--sos-strip-h')).toBe('40px');

        const sosSkip = screen.getByRole('link', {
            name: 'Go to active SOS',
        });
        const sosStrip = document.getElementById('sos-alert-strip');
        const workspaceSkip = screen.getByRole('link', {
            name: 'Skip to workspace',
        });
        const aside = container.querySelector('aside');

        expect(sosStrip).not.toBeNull();
        expect(sosStrip).toHaveAttribute('role', 'region');
        expect(sosStrip).toHaveAttribute('data-sos-state', 'active');
        expect(sosStrip).toHaveAttribute('data-sos-phase', 'escalated');
        expect(sosStrip).toHaveClass('bg-danger-solid', 'text-white');
        expect(sosStrip).toHaveTextContent('Escalated SOS');
        expect(sosStrip).toHaveTextContent('Call contacts manually');
        expect(sosStrip).toHaveTextContent('Rico Mendoza · DSP-042');
        expect(sosStrip).toHaveTextContent('Site accident');
        expect(sosStrip).toHaveTextContent('Pier 4');
        expect(
            Boolean(
                sosSkip.compareDocumentPosition(workspaceSkip) &
                Node.DOCUMENT_POSITION_FOLLOWING,
            ),
        ).toBe(true);
        expect(
            Boolean(
                workspaceSkip.compareDocumentPosition(aside!) &
                Node.DOCUMENT_POSITION_FOLLOWING,
            ),
        ).toBe(true);

        const nav = document.getElementById('workspace-navigation');
        expect(nav).not.toBeNull();
        expect(nav).toBe(aside);
        fireEvent.click(
            screen.getByRole('button', { name: /^SOS:.*Open SOS incident/i }),
        );
        expect(onSectionChange).toHaveBeenCalledWith('sos');
    });

    it('collapses the v3 SOS strip to 24px once acknowledged', () => {
        const { container } = render(
            <LiveWorkspaceShell
                navigation={managerNav}
                section="overview"
                stale={false}
                refreshing={false}
                sosIncidents={[makeIncident('acknowledged')]}
                onNavigate={vi.fn()}
                onSectionChange={vi.fn()}
                onRefresh={vi.fn()}
                onRefreshNotifications={vi.fn()}
            >
                <div>Content</div>
            </LiveWorkspaceShell>,
        );

        const rootGrid = container.firstElementChild as HTMLElement;
        expect(rootGrid.style.getPropertyValue('--sos-strip-h')).toBe('24px');
        const acknowledgedStrip = document.getElementById('sos-alert-strip');
        expect(acknowledgedStrip).toHaveAttribute(
            'data-sos-state',
            'acknowledged',
        );
        expect(acknowledgedStrip).toHaveAttribute(
            'data-sos-phase',
            'acknowledged',
        );
        expect(acknowledgedStrip).toHaveTextContent(
            'AcknowledgedRico Mendoza · DSP-042 · resolve it in the incident',
        );
    });

    it('hides Open SOS on the SOS page so the strip never links to itself', () => {
        render(
            <LiveWorkspaceShell
                navigation={managerNav}
                section="sos"
                stale={false}
                refreshing={false}
                sosIncidents={[makeIncident('active')]}
                onNavigate={vi.fn()}
                onSectionChange={vi.fn()}
                onRefresh={vi.fn()}
                onRefreshNotifications={vi.fn()}
            >
                <div>Content</div>
            </LiveWorkspaceShell>,
        );

        expect(document.getElementById('sos-alert-strip')).not.toBeNull();
        expect(
            screen.queryByRole('button', { name: /Open SOS incident/i }),
        ).not.toBeInTheDocument();
    });

    it('opens the Help drawer from the ? button with page help and keyboard shortcuts', () => {
        render(
            <LiveWorkspaceShell
                navigation={managerNav}
                section="overview"
                stale={false}
                refreshing={false}
                onNavigate={vi.fn()}
                onSectionChange={vi.fn()}
                onRefresh={vi.fn()}
                onRefreshNotifications={vi.fn()}
            >
                <div>Content</div>
            </LiveWorkspaceShell>,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Help' }));

        const drawer = screen.getByRole('dialog', { name: 'Help' });
        expect(drawer).toHaveTextContent('On this page');
        expect(drawer).toHaveTextContent('Search or jump to any screen');
        expect(drawer).toHaveTextContent('Go to the active SOS');
        expect(drawer.innerHTML).not.toMatch(/#e6ecf2|#cbd5e1|#f1f5f9/i);

        const closeHelpBtn = screen.getByRole('button', {
            name: 'Close help',
        });
        expect(closeHelpBtn).toHaveClass(
            'max-md:min-h-11',
            'max-md:min-w-11',
            '[@media(pointer:coarse)]:min-h-11',
            '[@media(pointer:coarse)]:min-w-11',
        );
    });

    it('provides contextual Help drawer copy for admin, notifications, and 403 views', () => {
        for (const [section, expectedSnippet] of [
            ['archive', /Archived dispatches/i],
            ['gpt-recommendations', /AI advice/i],
            ['audit', /request ID/i],
            ['notifications', /Filter safety, dispatch, fuel/i],
            [null, /authorized workspace screen/i],
        ] as const) {
            const { unmount } = render(
                <LiveWorkspaceShell
                    navigation={adminNav}
                    section={section}
                    stale={false}
                    refreshing={false}
                    onNavigate={vi.fn()}
                    onSectionChange={vi.fn()}
                    onRefresh={vi.fn()}
                    onRefreshNotifications={vi.fn()}
                >
                    <div>Content</div>
                </LiveWorkspaceShell>,
            );

            fireEvent.click(screen.getByRole('button', { name: 'Help' }));
            const drawer = screen.getByRole('dialog', { name: 'Help' });
            expect(drawer).toHaveTextContent('On this page');
            expect(drawer).toHaveTextContent(expectedSnippet);
            unmount();
        }
    });

    it('renders the 28px v3 page heading and demotes the header primary CTA when detailOpen is true', () => {
        const primaryClick = vi.fn();
        const { rerender } = render(
            <LiveWorkspaceShell
                navigation={managerNav}
                section="dispatch"
                stale={false}
                refreshing={false}
                primaryAction={{ label: 'New dispatch', onClick: primaryClick }}
                onNavigate={vi.fn()}
                onSectionChange={vi.fn()}
                onRefresh={vi.fn()}
                onRefreshNotifications={vi.fn()}
            >
                <div>Content</div>
            </LiveWorkspaceShell>,
        );

        const heading = screen.getByRole('heading', { name: 'Dispatch' });
        expect(heading).toHaveClass('sm:text-[28px]', 'font-bold');

        const headerAction = screen.getByRole('button', {
            name: 'New dispatch',
        });
        expect(headerAction).toHaveClass('bg-brand');

        rerender(
            <LiveWorkspaceShell
                navigation={managerNav}
                section="dispatch"
                stale={false}
                refreshing={false}
                primaryAction={{ label: 'New dispatch', onClick: primaryClick }}
                detailOpen
                onNavigate={vi.fn()}
                onSectionChange={vi.fn()}
                onRefresh={vi.fn()}
                onRefreshNotifications={vi.fn()}
            >
                <div>Content</div>
            </LiveWorkspaceShell>,
        );

        const demotedAction = screen.getByRole('button', {
            name: 'New dispatch',
        });
        expect(demotedAction).toHaveClass('bg-surface');
        expect(demotedAction).not.toHaveClass('bg-brand');
    });

    it('renders SOS incidents under Records without a sidebar badge while SosTopStrip owns active urgency', () => {
        render(
            <LiveWorkspaceShell
                navigation={managerNav}
                section="overview"
                stale={false}
                refreshing={false}
                sosIncidents={[makeIncident('active')]}
                onNavigate={vi.fn()}
                onSectionChange={vi.fn()}
                onRefresh={vi.fn()}
                onRefreshNotifications={vi.fn()}
            >
                <div>Content</div>
            </LiveWorkspaceShell>,
        );

        const sidebar = document.getElementById('workspace-navigation')!;
        const sosNavBtn = sidebar.querySelector(
            'button[data-nav-key="sos"]',
        ) as HTMLElement | null;
        const allButtons = Array.from(sidebar.querySelectorAll('button'));
        const sosButton =
            sosNavBtn ??
            allButtons.find(
                (btn) => btn.textContent?.trim() === 'SOS incidents',
            );

        expect(sosButton).toBeTruthy();
        expect(sosButton!.textContent).toBe('SOS incidents');
        expect(sosButton!.querySelector('span[aria-hidden="true"]')).toBeNull();
        expect(document.getElementById('sos-alert-strip')).not.toBeNull();
    });

    it('renders structured interactive breadcrumbs with nav/ol, decorative separators, and aria-current="page"', () => {
        const onOverview = vi.fn();

        render(
            <LiveWorkspaceShell
                navigation={managerNav}
                section="dispatch"
                stale={false}
                refreshing={false}
                title="Assign crew & equipment"
                breadcrumb={[
                    { label: 'Dispatch', href: '/?view=dispatch' },
                    {
                        label: 'DSP-2026-0103',
                        href: '/operations/dispatch-jobs/103',
                        onClick: (event) => {
                            event.preventDefault();
                            onOverview();
                        },
                    },
                    { label: 'Assign' },
                ]}
                onNavigate={vi.fn()}
                onSectionChange={vi.fn()}
                onRefresh={vi.fn()}
                onRefreshNotifications={vi.fn()}
            >
                <div>Content</div>
            </LiveWorkspaceShell>,
        );

        const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
        expect(nav.querySelector('ol')).not.toBeNull();
        expect(
            within(nav).getByRole('link', { name: 'Dispatch' }),
        ).toHaveAttribute('href', '/?view=dispatch');
        const overviewLink = within(nav).getByRole('link', {
            name: 'DSP-2026-0103',
        });
        fireEvent.click(overviewLink);
        expect(onOverview).toHaveBeenCalledTimes(1);
        expect(within(nav).getByText('Assign')).toHaveAttribute(
            'aria-current',
            'page',
        );
        const separators = nav.querySelectorAll('span[aria-hidden="true"]');
        expect(separators).toHaveLength(2);
    });
});

describe('the account menu and an SOS', () => {
    it.each([['/?view=fuel'], ['/?view=sos']])(
        'closes when an SOS is opened from %s',
        (page) => {
            setMatchMedia(true);
            window.history.replaceState({}, '', page);
            const uninstall = installSosVisits();
            render(
                <WorkspaceSidebar
                    ref={createRef<HTMLElement>()}
                    closeButtonRef={createRef<HTMLButtonElement>()}
                    navigation={managerNav}
                    activeKey="fuel"
                    badges={{}}
                    mobileOpen={false}
                    onNavigate={vi.fn()}
                    onCloseMobile={vi.fn()}
                />,
            );
            const trigger = document.getElementById('user-menu-trigger')!;
            fireEvent.click(trigger);
            expect(trigger).toHaveAttribute('aria-expanded', 'true');

            act(() => {
                document.dispatchEvent(
                    new CustomEvent('inertia:start', {
                        detail: {
                            visit: {
                                id: 'sos-visit',
                                url: new URL(
                                    '/?view=sos',
                                    window.location.origin,
                                ),
                            },
                        },
                    }),
                );
            });

            expect(trigger).toHaveAttribute('aria-expanded', 'false');
            uninstall();
        },
    );
});
