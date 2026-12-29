import type * as InertiaReact from '@inertiajs/react';
import { router } from '@inertiajs/react';
import {
    act,
    fireEvent,
    render,
    renderHook,
    screen,
    waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DispatchDesk } from '@/components/workspace/dispatch-desk';
import { useWorkspacePageView } from '@/components/workspace/workspace-page/use-workspace-page-view';
import { SECTION_PROPS } from '@/components/workspace/workspace-page/workspace-coordinator';
import { discardDrafts } from '@/hooks/use-kept-draft';
import type {
    WorkspaceCapabilities,
    WorkspacePageProps,
} from '@/types/workspace';

vi.mock('@inertiajs/react', async (importOriginal) => ({
    ...(await importOriginal<typeof InertiaReact>()),
    usePage: () => ({
        props: { auth: { user: { id: 7 } }, flash: {}, errors: {} },
        url: window.location.pathname + window.location.search,
        component: 'workspace',
        version: null,
    }),
}));

beforeEach(() => {
    discardDrafts('');
    window.history.replaceState({}, '', '/?view=dispatch');
    vi.spyOn(router, 'replace').mockImplementation(((options: {
        url: string;
    }) => window.history.replaceState({}, '', options.url)) as never);
    vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('{}', { status: 500 })),
    );
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

const capabilities = {
    create_dispatch: true,
    convert_service_request: true,
} as WorkspaceCapabilities;

function openDesk(view: string, incomingTotal = 3) {
    window.history.replaceState(
        {},
        '',
        `/?view=dispatch&dispatch_view=${view}`,
    );

    return render(
        <DispatchDesk
            jobs={[]}
            clients={[]}
            serviceRequests={[]}
            rentalHandoffs={[]}
            incomingTotal={incomingTotal}
            capabilities={capabilities}
            canCreate
            headerCreateHandled
            refreshing={false}
        />,
    );
}

const createDirect = () => {
    const event = new CustomEvent('core2:dispatch-create-direct', {
        cancelable: true,
    });
    act(() => {
        window.dispatchEvent(event);
    });

    return event;
};

describe('opening the booking form', () => {
    it.each(['incoming', 'schedule', 'in-progress', 'history'])(
        'opens it empty and focused straight from %s',
        (view) => {
            openDesk(view);

            expect(createDirect().defaultPrevented).toBe(true);

            expect(screen.getByLabelText(/Job title/)).toHaveValue('');
            expect(
                screen.getByRole('heading', { name: 'New dispatch' }),
            ).toHaveFocus();
            expect(window.location.search).toContain(
                'dispatch_intake_mode=manual',
            );
            expect(
                screen.queryByRole('button', { name: /new dispatch/i }),
            ).not.toBeInTheDocument();
        },
    );

    it.each([
        ['a desktop', true, /^Client/],
        ['a phone', false, /^New dispatch$/],
    ])('puts the cursor where it helps on %s', (_, finePointer, name) => {
        vi.stubGlobal('matchMedia', (query: string) => ({
            matches: finePointer && query.includes('pointer: fine'),
            media: query,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            addListener: vi.fn(),
            removeListener: vi.fn(),
        }));
        openDesk('schedule');
        createDirect();

        expect(
            finePointer
                ? screen.getByLabelText(name)
                : screen.getByRole('heading', { name }),
        ).toHaveFocus();
        vi.unstubAllGlobals();
    });

    it('links to the waiting requests and keeps what was typed', async () => {
        openDesk('schedule');
        createDirect();
        fireEvent.change(screen.getByLabelText(/Job title/), {
            target: { value: 'Night lift' },
        });

        fireEvent.click(
            screen.getByRole('link', {
                name: '3 requests are waiting in Incoming',
            }),
        );

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        const queue = screen.getByRole('region', { name: 'Incoming work' });
        await waitFor(() => expect(queue).toHaveFocus());

        createDirect();
        expect(screen.getByLabelText(/Job title/)).toHaveValue('Night lift');
        expect(
            screen.getByText('Your unfinished booking is still here.'),
        ).toBeInTheDocument();
    });

    it.each([
        [1, '1 request is waiting in Incoming'],
        [0, null],
    ])('names %i waiting', (count, name) => {
        openDesk('schedule', count);
        createDirect();

        const link = screen.queryByRole('link', { name: /waiting/ });

        if (name === null) {
            expect(link).not.toBeInTheDocument();
        } else {
            expect(link).toHaveAccessibleName(name);
        }
    });
});

function view(url: string, props: Partial<WorkspacePageProps> = {}) {
    const visitSection = vi.fn();
    const { result } = renderHook(() =>
        useWorkspacePageView({
            props: {
                ...Object.fromEntries(
                    SECTION_PROPS.dispatch.map((prop) => [prop, undefined]),
                ),
                navigation: [{ id: 'overview' }, { id: 'dispatch' }],
                capabilities,
                workspace: {},
                activeSosIncidents: [],
                jobs: [],
                ...props,
            },
            page: { url },
            currentTime: Date.now(),
            todayNeedCount: 0,
            pendingVisit: null,
            availableSection: url.includes('dispatch')
                ? 'dispatch'
                : 'overview',
            pendingDispatchView: null,
            visitSection,
        } as never),
    );

    return { ...result.current, visitSection };
}

describe('the header button', () => {
    it.each(['incoming', 'schedule', 'in-progress', 'history'])(
        'is "New dispatch" on %s and asks the desk for the form',
        (tab) => {
            const { primaryAction, visitSection } = view(
                `/?view=dispatch&dispatch_view=${tab}`,
            );
            expect(primaryAction?.label).toBe('New dispatch');
            const asked = vi.fn((event: Event) => event.preventDefault());
            window.addEventListener('core2:dispatch-create-direct', asked);
            primaryAction?.onClick();
            window.removeEventListener('core2:dispatch-create-direct', asked);

            expect(asked).toHaveBeenCalledOnce();
            expect(visitSection).not.toHaveBeenCalled();
        },
    );

    it.each(['/?view=overview', '/?view=dispatch'])(
        'opens the form by its address when no desk answers (%s)',
        (url) => {
            const { primaryAction, visitSection } = view(url);
            primaryAction?.onClick();

            const [section, target] = visitSection.mock.calls[0];
            expect(section).toBe('dispatch');
            expect(target.searchParams.get('view')).toBe('dispatch');
            expect(target.searchParams.get('dispatch_view')).toBe('incoming');
            expect(target.searchParams.get('dispatch_intake')).toBe('1');
            expect(target.searchParams.get('dispatch_intake_mode')).toBe(
                'manual',
            );
        },
    );
});

describe('the Dispatch subtitle', () => {
    const subtitle = (
        needs: Record<string, number> | undefined,
        needs_assignment?: number,
        tab = 'schedule',
    ) =>
        view(`/?view=dispatch&dispatch_view=${tab}`, {
            badges: needs && { dispatch_needs_action: needs },
            dispatch_desk_counts:
                needs_assignment === undefined
                    ? undefined
                    : {
                          in_progress: 5,
                          needs_attention: 24,
                          needs_assignment,
                      },
        } as never).workspaceSubtitle;

    it('says what each number is, in one order, on every tab', () => {
        const needs = { total: 5, incoming: 3, declined: 1, delayed: 1 };
        const text =
            '3 new requests · 1 crew declined · 1 late or delayed · 20 need crew or equipment';

        expect(subtitle(needs, 20)).toBe(text);
        expect(subtitle(needs, 20, 'incoming')).toBe(text);
    });

    it('leaves out what is zero or not known', () => {
        expect(
            subtitle({ total: 1, incoming: 1, declined: 0, delayed: 0 }),
        ).toBe('1 new request');
        expect(
            subtitle({ total: 0, incoming: 0, declined: 0, delayed: 0 }, 1),
        ).toBe('1 needs crew or equipment');
        expect(
            subtitle({ total: 0, incoming: 0, declined: 0, delayed: 0 }, 0),
        ).toBe('Nothing needs you right now');
        expect(subtitle(undefined)).toBeUndefined();
    });
});
