import type * as InertiaReact from '@inertiajs/react';
import { router } from '@inertiajs/react';
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DirectDispatchView } from '@/components/workspace/direct-dispatch/direct-dispatch-view';
import { discardDrafts } from '@/hooks/use-kept-draft';

vi.mock('@inertiajs/react', async (importOriginal) => ({
    ...(await importOriginal<typeof InertiaReact>()),
    usePage: () => ({
        props: { auth: { user: { id: 7 } }, flash: {}, errors: {} },
        url: window.location.pathname + window.location.search,
        component: 'workspace',
        version: null,
    }),
}));

const KEPT = 'Your unfinished booking is still here.';

type Visit = {
    url: URL;
    method: string;
    only: string[];
    preserveUrl?: boolean;
};
let beforeVisit: Array<(event: unknown) => void> = [];

function visit(href: string, overrides: Partial<Visit> = {}) {
    const event = {
        detail: {
            visit: {
                url: new URL(href, window.location.origin),
                method: 'get',
                only: [],
                ...overrides,
            },
        },
        preventDefault: vi.fn(),
    };
    act(() => beforeVisit.forEach((listen) => listen(event)));

    return event;
}

const jobTitle = () => screen.getByLabelText(/Job title/);
const save = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
const type = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });

function openForm(
    props: Partial<Parameters<typeof DirectDispatchView>[0]> = {},
) {
    return render(
        <DirectDispatchView clients={[]} onClose={vi.fn()} {...props} />,
    );
}

beforeEach(() => {
    discardDrafts('');
    beforeVisit = [];
    vi.spyOn(router, 'on').mockImplementation(((
        name: string,
        listen: (event: unknown) => void,
    ) => {
        if (name === 'before') {
            beforeVisit.push(listen);
        }

        return () => {
            beforeVisit = beforeVisit.filter((item) => item !== listen);
        };
    }) as never);
});

afterEach(() => vi.restoreAllMocks());

describe('unfinished booking', () => {
    it('is still there after the screen was left, with everything typed', () => {
        const first = openForm();
        expect(screen.queryByText(KEPT)).not.toBeInTheDocument();
        type(/^Client/, 'Northwind Corp.');
        type(/Job title/, 'Night lift');
        type(/Custom requirement/, 'Rigging plan');
        fireEvent.click(
            screen.getByRole('button', { name: 'Add requirement' }),
        );
        type(/Custom requirement/, 'half typ');
        first.unmount();

        openForm();

        expect(screen.getByText(KEPT)).toBeInTheDocument();
        expect(screen.getByLabelText(/^Client/)).toHaveValue('Northwind Corp.');
        expect(jobTitle()).toHaveValue('Night lift');
        expect(
            screen.getByRole('checkbox', { name: /Rigging plan/ }),
        ).toBeChecked();
        expect(screen.getByLabelText(/Custom requirement/)).toHaveValue(
            'half typ',
        );
    });

    it('is not offered once every field is empty again', () => {
        const first = openForm();
        type(/Job title/, 'Night lift');
        fireEvent.click(screen.getAllByRole('button', { name: /^More / })[0]);
        fireEvent.click(screen.getAllByRole('button', { name: /^Fewer / })[0]);
        type(/Job title/, '  ');
        first.unmount();

        openForm();

        expect(screen.queryByText(KEPT)).not.toBeInTheDocument();
        expect(jobTitle()).toHaveValue('');
    });

    it('drops the notice when what came back is erased', () => {
        const first = openForm();
        type(/Job title/, 'Night lift');
        first.unmount();
        openForm();
        expect(screen.getByText(KEPT)).toBeInTheDocument();

        type(/Job title/, '');

        expect(screen.queryByText(KEPT)).not.toBeInTheDocument();
    });

    it('does not save the booking on Enter in a count box', () => {
        openForm();
        const count = screen.getAllByRole('spinbutton')[0];

        expect(fireEvent.keyDown(count, { key: 'Enter' })).toBe(false);
        // Other fields keep the usual Enter.
        expect(fireEvent.keyDown(jobTitle(), { key: 'Enter' })).toBe(true);
    });

    it('starts over with an empty form that stays empty', () => {
        const first = openForm();
        type(/Job title/, 'Night lift');
        first.unmount();
        const second = openForm();

        fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

        expect(jobTitle()).toHaveValue('');
        expect(screen.queryByText(KEPT)).not.toBeInTheDocument();
        second.unmount();
        openForm();
        expect(jobTitle()).toHaveValue('');
        expect(screen.queryByText(KEPT)).not.toBeInTheDocument();
    });

    it('counts as unsaved on return, and is gone once its discard is confirmed', () => {
        const onDirtyChange = vi.fn();
        const first = openForm();
        type(/Job title/, 'Night lift');
        first.unmount();
        const second = openForm({ onDirtyChange });
        expect(onDirtyChange).toHaveBeenLastCalledWith(true);

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));
        second.unmount();

        openForm();
        expect(jobTitle()).toHaveValue('');
    });

    it('never asks when a visit stays inside the app', () => {
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
        openForm();
        type(/Job title/, 'Night lift');

        const visits = [
            visit('/?view=sos'),
            visit('/?view=assets'),
            visit('/dispatch-jobs/4'),
            visit('/', { only: ['badges'] }),
            visit('/operations/sos/3/acknowledge', { method: 'post' }),
        ];

        expect(confirm).not.toHaveBeenCalled();
        visits.forEach((event) =>
            expect(event.preventDefault).not.toHaveBeenCalled(),
        );
        expect(jobTitle()).toHaveValue('Night lift');
    });

    it('signs out with the same visit once the draft is discarded', () => {
        const replay = vi.spyOn(router, 'visit').mockImplementation(((
            url: URL,
            options: Partial<Visit>,
        ) => {
            expect(
                visit(url.href, options).preventDefault,
            ).not.toHaveBeenCalled();
        }) as never);
        openForm();
        type(/Job title/, 'Night lift');

        visit('/logout', { method: 'post' });
        expect(replay).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));

        expect(replay).toHaveBeenCalledOnce();
        expect(replay.mock.calls[0][0]).toEqual(
            new URL('/logout', window.location.origin),
        );
        expect(replay.mock.calls[0][1]).toMatchObject({ method: 'post' });
        expect(jobTitle()).toHaveValue('');
    });

    it('still asks before signing out or unloading the page', async () => {
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
        openForm();
        type(/Job title/, 'Night lift');

        expect(
            visit('/logout', { method: 'post' }).preventDefault,
        ).toHaveBeenCalled();
        expect(confirm).not.toHaveBeenCalled();
        const dialog = screen.getByRole('dialog', {
            name: 'Discard direct dispatch draft?',
        });
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Keep editing' }),
        );
        await waitFor(() =>
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
        );
        expect(jobTitle()).toHaveValue('Night lift');

        const unload = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(unload);
        expect(unload.defaultPrevented).toBe(true);
    });
});

describe('saving a booking', () => {
    it('says at the end field that it is before the start, before Save', () => {
        openForm();
        pick('Window start', '12:00');
        expect(
            screen.queryByText('End must be after start'),
        ).not.toBeInTheDocument();

        pick('Window end', '08:00');
        expect(screen.getByText('End must be after start')).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /Window end/ }),
        ).toHaveAttribute('aria-invalid', 'true');

        pick('Window end', '13:00');
        expect(
            screen.queryByText('End must be after start'),
        ).not.toBeInTheDocument();
    });

    function fillValid() {
        type(/^Client/, 'Northwind Corp.');
        type(/Job title/, 'Night lift');
        type(/Site address/, 'Pier 4');
        pick('Window start', '08:00');
        pick('Window end', '12:00');
    }

    function pick(label: string, time: string) {
        fireEvent.click(
            screen.getByRole('button', { name: new RegExp(label) }),
        );
        // A closed picker stays in the page while it fades out.
        const dialog = document.activeElement?.closest(
            '[role="dialog"]',
        ) as HTMLElement;
        const input = within(dialog).getByLabelText('Time');
        fireEvent.change(input, { target: { value: time } });
        fireEvent.blur(input);
        fireEvent.click(within(dialog).getByRole('button', { name: 'Apply' }));
    }

    it('drops the draft once saved, and puts it back when the save is refused', () => {
        const post = vi.spyOn(router, 'post').mockImplementation(() => {});
        const first = openForm();
        fillValid();
        save();
        expect(post).toHaveBeenCalledOnce();
        const options = post.mock.calls[0][2] as unknown as {
            onError: (errors: Record<string, string>) => void;
        };
        first.unmount();

        const second = openForm();
        expect(jobTitle()).toHaveValue('');
        second.unmount();

        act(() => options.onError({ client: 'Unknown client' }));
        openForm();
        expect(jobTitle()).toHaveValue('Night lift');
    });

    it('sends an interrupted booking again under the same id, and the next one under a new id', async () => {
        type Options = Record<string, (errors?: unknown) => void>;
        const post = vi.spyOn(router, 'post').mockImplementation(() => {});
        const sent = (call: number) =>
            (post.mock.calls[call][1] as { command_id: string }).command_id;
        const options = (call: number) =>
            post.mock.calls[call][2] as unknown as Options;
        const first = openForm();
        fillValid();
        save();
        expect(sent(0)).toMatch(/^[0-9a-f-]{36}$/);

        // An SOS visit cancels the save in flight and replaces the screen.
        first.unmount();
        await act(async () => options(0).onCancel());
        const second = openForm();
        save();
        expect(sent(1)).toBe(sent(0));

        await act(async () => options(1).onSuccess());
        second.unmount();
        openForm();
        fillValid();
        save();
        expect(sent(2)).not.toBe(sent(0));
    });

    it('starts over under a new id when the booking was already saved', async () => {
        const post = vi.spyOn(router, 'post').mockImplementation(() => {});
        const sent = (call: number) =>
            (post.mock.calls[call][1] as { command_id: string }).command_id;
        openForm();
        fillValid();
        save();
        const options = post.mock.calls[0][2] as unknown as {
            onError: (errors: Record<string, string>) => void;
            onFinish: () => void;
        };
        await act(async () => {
            options.onError({ command_id: 'Already saved' });
            options.onFinish();
        });

        fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
        fillValid();
        save();

        expect(sent(1)).not.toBe(sent(0));
    });

    it('shows every problem at once and focuses the first one', async () => {
        openForm();
        pick('Window start', '12:00');
        pick('Window end', '08:00');
        save();

        const summary = screen.getByText(
            'There is a problem — fix 4 fields before saving',
        );
        expect(summary).toBeInTheDocument();
        [
            'Choose a client',
            'Enter a job title',
            'Enter the site address',
            'End must be after start',
        ].forEach((message) =>
            expect(screen.getAllByText(message).length).toBeGreaterThan(0),
        );
        await waitFor(() =>
            expect(screen.getByLabelText(/^Client/)).toHaveFocus(),
        );
    });

    it('clears one error when it is corrected and leaves focus and the others alone', async () => {
        openForm();
        save();
        await waitFor(() =>
            expect(screen.getByLabelText(/^Client/)).toHaveFocus(),
        );

        jobTitle().focus();
        type(/Job title/, 'N');
        await act(
            () =>
                new Promise<void>((resolve) => {
                    requestAnimationFrame(() => resolve());
                }),
        );

        expect(screen.queryAllByText('Enter a job title')).toHaveLength(0);
        expect(
            screen.getAllByText('Enter the site address').length,
        ).toBeGreaterThan(0);
        expect(jobTitle()).toHaveFocus();
    });

    it('clears the end error when the start is moved before it', () => {
        openForm();
        pick('Window start', '12:00');
        pick('Window end', '08:00');
        save();
        expect(
            screen.getAllByText('End must be after start').length,
        ).toBeGreaterThan(0);

        pick('Window start', '06:00');

        expect(screen.queryAllByText('End must be after start')).toHaveLength(
            0,
        );
    });
});

describe('new dispatch error box', () => {
    afterEach(() => vi.restoreAllMocks());

    it('keeps its space while fields are fixed, so they do not jump', async () => {
        // A box of 40px and 29px for each problem it lists.
        vi.spyOn(
            HTMLElement.prototype,
            'offsetHeight',
            'get',
        ).mockImplementation(function (this: HTMLElement) {
            // As in a browser, a min-height keeps the box from shrinking.
            return Math.max(
                parseInt(this.style.minHeight || '0', 10),
                40 + 29 * this.querySelectorAll('li').length,
            );
        });
        openForm();
        save();

        const summary = await screen.findByText(/There is a problem/);
        const box = summary.closest<HTMLElement>('[data-error-space]')!;
        const tallest = box.style.minHeight;
        expect(tallest).toBe(`${box.offsetHeight}px`);

        type(/Job title/, 'Girder lift');

        await waitFor(() =>
            expect(box.querySelectorAll('li').length).toBeLessThan(
                (parseInt(tallest, 10) - 40) / 29,
            ),
        );
        expect(box.style.minHeight).toBe(tallest);
    });
});
