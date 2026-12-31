import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LifecycleControlsPanel } from '@/components/dispatch-detail/lifecycle-controls-panel';
import type { DispatchDetailPageProps } from '@/types/workspace';

const inertiaMocks = vi.hoisted(() => ({
    post: vi.fn(),
    transform: vi.fn(),
    routerPost: vi.fn(),
    reload: vi.fn(),
    serverErrors: {} as Record<string, string>,
}));

vi.mock('@inertiajs/react', () => ({
    usePage: () => ({ props: { auth: { user: { id: 1 } } } }),
    router: {
        post: inertiaMocks.routerPost,
        reload: inertiaMocks.reload,
    },
    useForm: (initialValues: Record<string, unknown>) => {
        const [data, setDataState] = useState(initialValues);
        const [errors, setErrors] = useState<Record<string, string>>({});

        return {
            data,
            errors: { ...errors, ...inertiaMocks.serverErrors },
            processing: false,
            setData: (keyOrFn: unknown, val?: unknown) => {
                if (typeof keyOrFn === 'function') {
                    setDataState((prev) =>
                        (
                            keyOrFn as (
                                p: Record<string, unknown>,
                            ) => Record<string, unknown>
                        )(prev),
                    );
                } else if (typeof keyOrFn === 'string') {
                    setDataState((prev) => ({ ...prev, [keyOrFn]: val }));
                } else {
                    setDataState(keyOrFn as Record<string, unknown>);
                }
            },
            clearErrors: (...keys: string[]) => {
                if (keys.length === 0) {
                    setErrors({});
                } else {
                    setErrors((prev) => {
                        const next = { ...prev };

                        for (const k of keys) {
                            delete next[k];
                        }

                        return next;
                    });
                }
            },
            reset: () => {
                setDataState(initialValues);
                setErrors({});
            },
            post: inertiaMocks.post,
            transform: inertiaMocks.transform,
        };
    },
}));

function makeJob(
    overrides: Partial<DispatchDetailPageProps['job']> = {},
): DispatchDetailPageProps['job'] {
    return {
        id: 42,
        reference: 'DSP-0042',
        client: 'Northwind Logistics',
        title: 'Tower crane erection',
        site: 'Pier 14',
        site_notes: null,
        source: null,
        priority: { value: 'routine', label: 'Routine' },
        status: { value: 'scheduled', label: 'Scheduled' },
        scheduled_start: '2026-11-20T08:00:00Z',
        scheduled_end: '2026-11-20T16:00:00Z',
        requirements: [],
        version: 3,
        updated_at: '2026-11-19T12:00:00Z',
        personnel_assignments: [],
        asset_assignments: [],
        ...overrides,
    };
}

function makeCapabilities(
    overrides: Partial<DispatchDetailPageProps['capabilities']> = {},
): DispatchDetailPageProps['capabilities'] {
    return {
        assign_resources: true,
        reassign_resources: true,
        view_assignment_candidates: true,
        activate: true,
        update_requirements: true,
        cancel: true,
        reopen: false,
        archive: false,
        restore: false,
        request_gpt_assistance: false,
        ...overrides,
    };
}

describe('LifecycleControlsPanel (F07 Cancel dispatch modal)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders explicit Cancel dispatch trigger without buried details and opens F07 modal with safe Keep dispatch focus', async () => {
        render(
            <LifecycleControlsPanel
                job={makeJob()}
                capabilities={makeCapabilities()}
            />,
        );

        const trigger = screen.getByRole('button', {
            name: 'Cancel dispatch…',
        });
        expect(trigger).toBeVisible();
        expect(
            document.querySelector('#administrative-actions'),
        ).not.toBeInTheDocument();

        fireEvent.click(trigger);

        const dialog = screen.getByRole('dialog', {
            name: 'Cancel DSP-0042?',
        });
        expect(dialog).toBeInTheDocument();
        expect(
            within(dialog).getByText(
                'All crew and equipment assignments end now.',
            ),
        ).toBeInTheDocument();
        expect(
            within(dialog).getByRole('button', { name: 'Asset unavailable' }),
        ).toHaveAttribute('aria-pressed', 'false');
        expect(
            within(dialog).getByText(
                /You can reopen a cancelled dispatch as a new Draft later/,
            ),
        ).toBeInTheDocument();

        const keepButton = within(dialog).getByRole('button', {
            name: 'Keep dispatch',
        });
        expect(keepButton).toHaveAttribute('data-autofocus', '');
        expect(document.activeElement).toBe(keepButton);

        fireEvent.click(keepButton);
        await waitFor(() =>
            expect(
                screen.queryByRole('dialog', { name: 'Cancel DSP-0042?' }),
            ).not.toBeInTheDocument(),
        );
        expect(inertiaMocks.post).not.toHaveBeenCalled();
    });

    it('validates required reason on submit and posts cancellation payload when valid', async () => {
        render(
            <LifecycleControlsPanel
                job={makeJob()}
                capabilities={makeCapabilities()}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Cancel dispatch…' }),
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Cancel DSP-0042?',
        });
        const submitButton = within(dialog).getByRole('button', {
            name: 'Cancel dispatch',
        });
        expect(submitButton).toBeEnabled();

        // Empty submit shows the reason error and focuses the first reason
        fireEvent.click(submitButton);
        expect(inertiaMocks.post).not.toHaveBeenCalled();

        const reasons = within(dialog).getByRole('group', { name: /Reason/ });
        expect(reasons).toHaveAttribute('aria-invalid', 'true');
        expect(within(dialog).getByRole('alert')).toBeInTheDocument();
        expect(document.activeElement).toBe(
            within(dialog).getByRole('button', { name: 'Client cancelled' }),
        );

        // Picking a reason clears the error; the note is added to it
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Weather' }),
        );
        expect(reasons).not.toHaveAttribute('aria-invalid', 'true');
        expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
        fireEvent.change(
            within(dialog).getByLabelText('Additional note (optional)'),
            { target: { value: 'Typhoon signal 2' } },
        );

        fireEvent.click(submitButton);

        const [transform] = inertiaMocks.transform.mock.calls.at(-1) as [
            (data: Record<string, unknown>) => Record<string, unknown>,
        ];
        expect(transform({ reason: '', version: 1 })).toMatchObject({
            reason: 'Weather — Typhoon signal 2',
        });

        expect(inertiaMocks.post).toHaveBeenCalledWith(
            '/operations/dispatch-jobs/42/cancel',
            expect.objectContaining({ preserveScroll: true }),
        );

        const [, options] = inertiaMocks.post.mock.calls.at(-1) as [
            string,
            { onSuccess?: () => void },
        ];
        act(() => options.onSuccess?.());

        await waitFor(() =>
            expect(
                screen.queryByRole('dialog', { name: 'Cancel DSP-0042?' }),
            ).not.toBeInTheDocument(),
        );
    });

    it('hides Cancel dispatch trigger when job is completed or cancelled', () => {
        const { rerender } = render(
            <LifecycleControlsPanel
                job={makeJob({
                    status: { value: 'completed', label: 'Completed' },
                })}
                capabilities={makeCapabilities()}
            />,
        );

        expect(
            screen.queryByRole('button', { name: 'Cancel dispatch…' }),
        ).not.toBeInTheDocument();

        rerender(
            <LifecycleControlsPanel
                job={makeJob({
                    status: { value: 'cancelled', label: 'Cancelled' },
                })}
                capabilities={makeCapabilities({ reopen: true })}
            />,
        );

        expect(
            screen.queryByRole('button', { name: 'Cancel dispatch…' }),
        ).not.toBeInTheDocument();
        expect(
            document.querySelector('#administrative-actions'),
        ).toBeInTheDocument();
    });

    it('upgrades in-field cancel to F07c with red accent, crew warning, and typed reference confirmation', () => {
        render(
            <LifecycleControlsPanel
                job={makeJob({
                    status: { value: 'working', label: 'Working' },
                })}
                capabilities={makeCapabilities()}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Cancel dispatch…' }),
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Cancel active dispatch DSP-0042?',
        });
        expect(
            within(dialog).getByText(
                /Crew will be told now on the field app to stand down/,
            ),
        ).toBeInTheDocument();
        expect(
            within(dialog).getByText(/This is audited\./),
        ).toBeInTheDocument();
        expect(
            dialog.className.includes('border-t-danger-solid') ||
                Boolean(
                    dialog.querySelector('[class*="border-t-danger-solid"]'),
                ),
        ).toBe(true);

        const refInput = within(dialog).getByLabelText(
            /Type DSP-0042 to confirm/,
        );
        const submitButton = within(dialog).getByRole('button', {
            name: 'Cancel dispatch',
        });

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Site not ready' }),
        );
        fireEvent.click(submitButton);

        expect(inertiaMocks.post).not.toHaveBeenCalled();
        expect(refInput).toHaveAttribute('aria-invalid', 'true');
        expect(document.activeElement).toBe(refInput);

        fireEvent.change(refInput, { target: { value: 'DSP-0042' } });
        fireEvent.click(submitButton);

        expect(inertiaMocks.post).toHaveBeenCalledWith(
            '/operations/dispatch-jobs/42/cancel',
            expect.objectContaining({ preserveScroll: true }),
        );
    });

    it('exposes FA break-glass Force-abort dispatch inside Administrative actions and submits via Inertia', () => {
        render(
            <LifecycleControlsPanel
                job={makeJob({
                    status: { value: 'working', label: 'Working' },
                })}
                capabilities={makeCapabilities({ emergency_abort: true })}
            />,
        );

        const details = document.querySelector('#administrative-actions');
        expect(details).toBeInTheDocument();

        const summary = details?.querySelector('summary');
        expect(summary).toBeTruthy();
        fireEvent.click(summary!);

        expect(
            within(details as HTMLElement).getByText('Break-glass'),
        ).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Force-abort dispatch…' }),
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Force-abort DSP-0042?',
        });

        fireEvent.change(within(dialog).getByLabelText(/^Reason/), {
            target: { value: 'Severe thunderstorm warning' },
        });
        fireEvent.change(
            within(dialog).getByLabelText(/Type DSP-0042 to confirm/),
            {
                target: { value: 'DSP-0042' },
            },
        );
        expect(
            within(dialog).getByText('This stops active field execution'),
        ).toBeInTheDocument();
        fireEvent.click(
            within(dialog).getByRole('button', {
                name: 'Abort dispatch',
            }),
        );

        expect(inertiaMocks.routerPost).toHaveBeenCalledWith(
            '/operations/admin/dispatch-jobs/42/emergency-abort',
            { reason: 'Severe thunderstorm warning' },
            expect.objectContaining({ preserveScroll: true }),
        );
    });

    it('uses accurate copy for Cancel and Restore and opens Reopen form on reopenRequestKey', () => {
        const { rerender } = render(
            <LifecycleControlsPanel
                job={makeJob({
                    status: { value: 'cancelled', label: 'Cancelled' },
                })}
                capabilities={makeCapabilities({
                    cancel: false,
                    reopen: true,
                    restore: true,
                })}
                reopenRequestKey={0}
            />,
        );

        const details = document.querySelector('#administrative-actions');
        expect(details).toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'Restore archived job' }),
        );
        expect(details).toHaveTextContent(/pre-archive status/i);
        expect(details).not.toHaveTextContent(/as a draft/i);

        rerender(
            <LifecycleControlsPanel
                job={makeJob({
                    status: { value: 'cancelled', label: 'Cancelled' },
                })}
                capabilities={makeCapabilities({
                    cancel: false,
                    reopen: true,
                    restore: false,
                })}
                reopenRequestKey={1}
            />,
        );

        expect(details).toHaveAttribute('open');
        expect(screen.getByLabelText(/Reopen reason/i)).toBeInTheDocument();
    });

    it('moves focus into the opened reason form and back to its button', () => {
        render(
            <LifecycleControlsPanel
                job={makeJob()}
                capabilities={makeCapabilities({ archive: true })}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: /^Archive/ }));
        const reason = document.querySelector('#archive-reason');
        expect(reason).toHaveFocus();
        expect(reason).toHaveAttribute('maxlength', '1000');

        fireEvent.click(
            within(reason!.closest('form')!).getByRole('button', {
                name: 'Dismiss',
            }),
        );
        expect(
            document.querySelector('[data-admin-action="archive"]'),
        ).toHaveFocus();
    });

    it('shows why the server refused a restore', () => {
        inertiaMocks.serverErrors = { reason: 'Give a longer reason.' };

        try {
            render(
                <LifecycleControlsPanel
                    job={makeJob()}
                    capabilities={makeCapabilities({ restore: true })}
                />,
            );
            fireEvent.click(
                screen.getByRole('button', { name: 'Restore archived job' }),
            );

            const reason = document.querySelector('#restore-reason');
            expect(reason).toHaveAttribute('aria-invalid', 'true');
            expect(reason).toHaveAccessibleDescription('Give a longer reason.');
        } finally {
            inertiaMocks.serverErrors = {};
        }
    });

    it('reports a reopen request once it is handled', () => {
        const onReopenRequestHandled = vi.fn();
        render(
            <LifecycleControlsPanel
                job={makeJob({
                    status: { value: 'cancelled', label: 'Cancelled' },
                })}
                capabilities={makeCapabilities({ cancel: false, reopen: true })}
                reopenRequestKey={1}
                onReopenRequestHandled={onReopenRequestHandled}
            />,
        );

        expect(screen.getByLabelText(/Reopen reason/i)).toBeInTheDocument();
        expect(onReopenRequestHandled).toHaveBeenCalledOnce();
    });

    it('opens the cancel dialog from a page request, without its own trigger card', () => {
        const onCancelRequestHandled = vi.fn();
        const panel = (key: number, canCancel = true) => (
            <LifecycleControlsPanel
                job={makeJob()}
                capabilities={makeCapabilities({ cancel: canCancel })}
                cancelRequestKey={key}
                onCancelRequestHandled={onCancelRequestHandled}
                hideCancelCard
            />
        );
        const { rerender, unmount } = render(panel(0));

        expect(
            screen.queryByRole('button', { name: 'Cancel dispatch…' }),
        ).not.toBeInTheDocument();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        rerender(panel(1));
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Keep dispatch' }),
        ).toHaveFocus();
        expect(onCancelRequestHandled).toHaveBeenCalledOnce();
        unmount();

        render(panel(1, false));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
});
