import type * as InertiaReact from '@inertiajs/react';
import { router } from '@inertiajs/react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ServiceOrderDetail } from '@/components/workspace/incoming-work/incoming-work-detail';
import { discardDrafts } from '@/hooks/use-kept-draft';
import type { ServiceRequestViewModel } from '@/types/workspace';

vi.mock('@inertiajs/react', async (importOriginal) => ({
    ...(await importOriginal<typeof InertiaReact>()),
    usePage: () => ({
        props: { auth: { user: { id: 7 } }, flash: {}, errors: {} },
        url: '/',
        component: 'workspace',
        version: null,
    }),
}));

const order = {
    id: 11,
    reference: 'JO-2026-0201',
    client: { id: 1, code: 'C1-CL-0101', company_name: 'Tower Builders Inc.' },
    project_name: 'Panel lift',
    service_type: 'crane_lift',
    location: 'Taguig City',
    site_notes: null,
    scheduled_date: '2026-10-01T06:00:00+08:00',
    priority: { value: 'priority', label: 'Priority', tone: 'warning' },
    status: { value: 'submitted', label: 'Submitted', tone: 'info' },
    requirements: [],
    dispatch_jobs_count: 0,
} as unknown as ServiceRequestViewModel;

type Options = Record<string, (errors?: unknown) => void>;
let post: ReturnType<typeof vi.spyOn>;
const sentId = (call: number) =>
    (post.mock.calls[call][1] as { command_id: string }).command_id;
const options = (call: number) => post.mock.calls[call][2] as Options;

function openOrder() {
    return render(
        <ServiceOrderDetail
            request={order}
            canConvert
            onBack={vi.fn()}
            onUnfinished={vi.fn()}
        />,
    );
}

function createDraft() {
    const start = screen.queryByRole('button', { name: 'Create dispatch' });

    if (start) {
        fireEvent.click(start);
    }

    fireEvent.click(
        screen.getByRole('button', { name: 'Create draft dispatch' }),
    );
}

beforeEach(() => {
    discardDrafts('');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    post = vi.spyOn(router, 'post').mockImplementation(() => {});
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it('sends an interrupted order again under the same id, and the next one under a new id', async () => {
    const first = openOrder();
    createDraft();
    expect(sentId(0)).toMatch(/^[0-9a-f-]{36}$/);
    first.unmount();
    await act(async () => options(0).onCancel());

    openOrder();
    createDraft();
    expect(sentId(1)).toBe(sentId(0));

    await act(async () => {
        await options(1).onSuccess();
        options(1).onFinish();
    });
    createDraft();
    expect(sentId(2)).not.toBe(sentId(0));
});

it('says when the order was already saved and starts over under a new id', async () => {
    openOrder();
    createDraft();
    await act(async () => {
        await options(0).onError({ command_id: 'Already saved' });
        options(0).onFinish();
    });

    expect(screen.getByRole('alert')).toHaveTextContent('Already saved');
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    createDraft();
    expect(sentId(1)).not.toBe(sentId(0));
});
