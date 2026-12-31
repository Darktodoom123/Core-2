import { router } from '@inertiajs/react';
import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PauseAiDialog } from '@/components/dashboards/admin/pause-ai-dialog';
import {
    GptRecommendationsSurface,
    RejectGptModal,
} from '@/components/workspace/gpt-workspace-section';
import type {
    GptRecommendationViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

const { inertiaState } = vi.hoisted(() => ({
    inertiaState: {
        role: null as string | null,
        postSpy: vi.fn(),
    },
}));

vi.mock('@inertiajs/react', () => ({
    usePage: () => ({
        props: {
            auth: {
                user: inertiaState.role ? { id: 1, name: 'Admin' } : null,
                role: inertiaState.role,
            },
            flash: {},
            errors: {},
        },
        url: `${window.location.pathname}${window.location.search}${window.location.hash}`,
        component: 'Home',
        version: null,
    }),
    router: {
        visit: vi.fn(),
        get: vi.fn(),
        post: vi.fn(),
        put: vi.fn(),
        patch: vi.fn(),
        delete: vi.fn(),
        reload: vi.fn(),
        replace: vi.fn(({ url }: { url: string }) => {
            window.history.replaceState(window.history.state, '', url);
        }),
    },
    Link: ({
        children,
        href,
        ...props
    }: {
        children: React.ReactNode;
        href?: string;
        [key: string]: unknown;
    }) => React.createElement('a', { href, ...props }, children),
    Head: ({ children }: { children: React.ReactNode }) =>
        React.createElement(React.Fragment, null, children),
    useForm: (initialValues: Record<string, unknown> = {}) => {
        const [data, setDataState] = React.useState(initialValues);
        const [errors, setErrors] = React.useState<Record<string, string>>({});

        return {
            data,
            setData: (
                keyOrFn:
                    | string
                    | ((
                          prev: Record<string, unknown>,
                      ) => Record<string, unknown>)
                    | Record<string, unknown>,
                val?: unknown,
            ) => {
                if (typeof keyOrFn === 'function') {
                    setDataState(keyOrFn);
                } else if (typeof keyOrFn === 'string') {
                    setDataState((prev) => ({ ...prev, [keyOrFn]: val }));
                } else {
                    setDataState(keyOrFn);
                }
            },
            errors,
            setError: (key: string, message: string) =>
                setErrors((p) => ({ ...p, [key]: message })),
            clearErrors: () => setErrors({}),
            reset: () => setDataState(initialValues),
            defaults: () => {},
            isDirty: JSON.stringify(data) !== JSON.stringify(initialValues),
            processing: false,
            recentlySuccessful: false,
            post: (url: string, options?: { onSuccess?: () => void }) => {
                inertiaState.postSpy(url, data);
                options?.onSuccess?.();
            },
            patch: vi.fn(),
            put: vi.fn(),
            delete: vi.fn(),
            get: vi.fn(),
        };
    },
}));

const telemetry = {
    monthly_spend_usd: 0,
    monthly_budget_ceiling_usd: 250,
    total_tokens: 0,
    avg_latency_ms: 0,
    acceptance_rate: null,
    accepted_count: 0,
    rejected_count: 0,
    circuit_breaker_active: false,
};

const recommendation: GptRecommendationViewModel = {
    id: 42,
    subject_type: 'dispatch_job',
    subject_id: 12,
    purpose: 'dispatch_assignment',
    context_hash: 'hash',
    status: 'rejected',
    prompt_summary: null,
    response_summary: 'The proposed crew meets the job requirements.',
    recommendation: {
        reasons: ['The operator holds the required credential.'],
    },
    proposed_personnel: [],
    proposed_assets: [],
    conflicts: [],
    model: 'test-model',
    cost_usd: null,
    usage: null,
    generated_at: '2026-09-20T09:00:00+08:00',
    latency_ms: null,
    purge_at: null,
    expires_at: '2026-09-20T09:15:00+08:00',
    expires_in_seconds: 0,
    is_expired: true,
    is_retryable: false,
    error_message: null,
    retry_url: '/operations/gpt-recommendations/42/retry',
    requested_by: { id: 3, name: 'Dispatcher' },
    decided_by: { id: 4, name: 'Manager' },
    decided_at: '2026-09-20T09:10:00+08:00',
    created_at: '2026-09-20T09:00:00+08:00',
    is_advisory: true,
};

const capabilities = {} as WorkspaceCapabilities;

afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/operations');
});

function response(data: unknown): Response {
    return {
        ok: true,
        json: async () => data,
    } as Response;
}

describe('GPT recommendations surface', () => {
    it('shows a recoverable governance error and reports no decisions honestly', async () => {
        const fetchMock = vi
            .fn()
            .mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce(response(telemetry));
        vi.stubGlobal('fetch', fetchMock);

        render(
            <GptRecommendationsSurface
                recommendations={[]}
                capabilities={capabilities}
            />,
        );

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Governance status could not be loaded.',
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Retry governance status' }),
        );

        expect(await screen.findByText('No decisions')).toBeInTheDocument();
        expect(
            screen.getByRole('button', {
                name: 'Pause AI advice',
            }),
        ).toBeInTheDocument();
        expect(
            screen.queryByText('Crane Load Matching'),
        ).not.toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('puts the pause switch and pending advice first, with cost and history closed', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(telemetry)));

        render(
            <GptRecommendationsSurface
                recommendations={[recommendation]}
                capabilities={capabilities}
            />,
        );

        const status = await screen.findByRole('heading', {
            name: 'AI advice is running',
        });
        const pause = screen.getByRole('button', { name: 'Pause AI advice' });
        const pending = screen.getByRole('heading', {
            name: 'Pending human review (0)',
        });
        const usage = screen.getByText('Usage and cost').closest('details')!;
        const history = screen
            .getByText('Recommendation decision history')
            .closest('details')!;
        const order = [status, pause, pending, usage, history];

        for (let index = 1; index < order.length; index += 1) {
            expect(
                order[index - 1].compareDocumentPosition(order[index]) &
                    Node.DOCUMENT_POSITION_FOLLOWING,
            ).toBeTruthy();
        }

        expect(usage).not.toHaveAttribute('open');
        expect(history).not.toHaveAttribute('open');
        expect(usage).toContainElement(screen.getByText('Monthly spend'));
        expect(
            screen.queryByRole('heading', {
                name: 'AI advice & governance',
            }),
        ).not.toBeInTheDocument();
    });

    it('says once that AI advice is paused and offers to resume it', async () => {
        vi.stubGlobal(
            'fetch',
            vi
                .fn()
                .mockResolvedValue(
                    response({ ...telemetry, circuit_breaker_active: true }),
                ),
        );

        render(
            <GptRecommendationsSurface
                recommendations={[]}
                capabilities={capabilities}
            />,
        );

        expect(
            await screen.findByRole('heading', { name: 'AI advice is paused' }),
        ).toBeInTheDocument();
        expect(screen.getAllByText(/is paused/i)).toHaveLength(1);
        expect(
            screen.getByRole('button', { name: 'Resume AI advice' }),
        ).toBeInTheDocument();
    });

    it('keeps a later history page open after a reload', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(telemetry)));

        render(
            <GptRecommendationsSurface
                recommendations={[recommendation]}
                historyPagination={{
                    current_page: 2,
                    last_page: 3,
                    per_page: 10,
                    total: 25,
                    from: 11,
                    to: 20,
                }}
                capabilities={capabilities}
            />,
        );

        expect(
            screen
                .getByText('Recommendation decision history')
                .closest('details'),
        ).toHaveAttribute('open');
    });

    it('opens the recommendation referenced by a dispatch deep link and closes on Escape', async () => {
        window.history.replaceState(
            {},
            '',
            '/operations?view=gpt-recommendations&selected=42',
        );
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(telemetry)));

        render(
            <GptRecommendationsSurface
                recommendations={[]}
                selectedRecommendation={{
                    ...recommendation,
                    status: 'accepted',
                    is_expired: false,
                }}
                capabilities={capabilities}
            />,
        );

        expect(
            await screen.findByRole('dialog', { name: /Recommendation #42/ }),
        ).toBeInTheDocument();
        expect(
            screen.getByText('The proposed crew meets the job requirements.'),
        ).toBeInTheDocument();
        expect(
            screen.getByText('The operator holds the required credential.'),
        ).toBeInTheDocument();

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(
            screen.queryByRole('dialog', { name: /Recommendation #42/ }),
        ).not.toBeInTheDocument();
    });

    it('requests the next retained history page without resetting the workspace', async () => {
        vi.mocked(router.get).mockReset();
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(telemetry)));

        render(
            <GptRecommendationsSurface
                recommendations={[recommendation]}
                historyPagination={{
                    current_page: 1,
                    last_page: 2,
                    per_page: 25,
                    total: 26,
                    from: 1,
                    to: 25,
                }}
                capabilities={capabilities}
            />,
        );

        await waitFor(() =>
            expect(screen.getByText('No decisions')).toBeInTheDocument(),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Next page' }));

        expect(router.get).toHaveBeenCalledWith(
            expect.stringContaining('gpt_history_page=2'),
            {},
            expect.objectContaining({
                only: [
                    'gptRecommendations',
                    'gptRecommendationHistory_pagination',
                ],
                preserveState: true,
                preserveScroll: true,
            }),
        );
    });

    it('hides Accept & Apply Plan for system administrators and uses Class B confirmation for reject', async () => {
        inertiaState.role = 'system_administrator';
        inertiaState.postSpy.mockReset();
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(telemetry)));

        const pendingRec: GptRecommendationViewModel = {
            ...recommendation,
            status: 'pending_review',
            is_expired: false,
            expires_at: new Date(Date.now() + 900_000).toISOString(),
            expires_in_seconds: 900,
            decided_at: null,
            decided_by: null,
        };

        try {
            render(
                <GptRecommendationsSurface
                    recommendations={[pendingRec]}
                    capabilities={{
                        ...capabilities,
                        decide_gpt_recommendation: true,
                    }}
                />,
            );

            await waitFor(() =>
                expect(
                    screen.getByText('Suggested · advisory only'),
                ).toBeInTheDocument(),
            );
            expect(
                screen.queryByRole('button', { name: /Accept & apply plan/i }),
            ).not.toBeInTheDocument();

            const rejectButton = screen.getByRole('button', {
                name: 'Reject proposal',
            });
            fireEvent.click(rejectButton);

            const dialog = await screen.findByRole('dialog', {
                name: 'Reject proposal',
            });
            const keepButton = within(dialog).getByRole('button', {
                name: 'Keep proposal',
            });
            expect(keepButton).toBeInTheDocument();
            await waitFor(() => expect(keepButton).toHaveFocus());

            fireEvent.change(
                within(dialog).getByLabelText('Rejection reason (optional)'),
                { target: { value: 'Operator reassigned manually' } },
            );
            fireEvent.click(
                within(dialog).getByRole('button', { name: 'Reject proposal' }),
            );

            expect(inertiaState.postSpy).toHaveBeenCalledWith(
                '/operations/gpt-recommendations/42/reject',
                { reason: 'Operator reassigned manually' },
            );
        } finally {
            inertiaState.role = null;
        }
    });

    it('validates a non-empty reason in PauseAiDialog and autofocuses the safe button', async () => {
        const onCancel = vi.fn();
        const onConfirm = vi.fn().mockResolvedValue(true);

        render(
            <PauseAiDialog
                open
                saving={false}
                error={null}
                onCancel={onCancel}
                onConfirm={onConfirm}
            />,
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Pause AI advice?',
        });
        const keepButton = within(dialog).getByRole('button', {
            name: 'Keep running',
        });
        await waitFor(() => expect(keepButton).toHaveFocus());

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Pause AI advice' }),
        );

        expect(
            screen.getByText('Enter a reason before pausing AI advice.'),
        ).toBeInTheDocument();
        expect(onConfirm).not.toHaveBeenCalled();

        const textarea = within(dialog).getByRole('textbox', {
            name: 'Reason for pausing AI advice',
        });
        expect(textarea).toHaveFocus();

        fireEvent.change(textarea, {
            target: { value: 'Spend spike under review' },
        });
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Pause AI advice' }),
        );

        await waitFor(() =>
            expect(onConfirm).toHaveBeenCalledWith('Spend spike under review'),
        );
    });

    it('restores focus to the explicit returnFocusTo trigger when RejectGptModal closes', async () => {
        function Harness() {
            const [open, setOpen] = React.useState(true);
            const [trigger, setTrigger] = React.useState<HTMLElement | null>(
                null,
            );

            return (
                <div>
                    <button ref={setTrigger} type="button">
                        Original trigger
                    </button>
                    <button type="button" autoFocus>
                        Other control
                    </button>
                    {open && trigger && (
                        <RejectGptModal
                            rec={recommendation}
                            onClose={() => setOpen(false)}
                            returnFocusTo={trigger}
                        />
                    )}
                </div>
            );
        }

        render(<Harness />);

        const dialog = await screen.findByRole('dialog', {
            name: 'Reject proposal',
        });
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Keep proposal' }),
        );

        await waitFor(() =>
            expect(
                screen.getByRole('button', { name: 'Original trigger' }),
            ).toHaveFocus(),
        );
    });

    it('announces circuit-breaker errors as alerts and provides 44px coarse targets on dismiss and history filters', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(
                response({ ...telemetry, circuit_breaker_active: true }),
            )
            .mockResolvedValueOnce({
                ok: false,
                json: async () => ({
                    message: 'Could not resume AI advice.',
                }),
            } as Response);
        vi.stubGlobal('fetch', fetchMock);

        render(
            <GptRecommendationsSurface
                recommendations={[recommendation]}
                capabilities={capabilities}
            />,
        );

        const resumeButton = await screen.findByRole('button', {
            name: 'Resume AI advice',
        });
        fireEvent.click(resumeButton);

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('Could not resume AI advice.');
        expect(
            within(alert).getByRole('button', { name: 'Dismiss' }),
        ).toHaveClass('[@media(pointer:coarse)]:min-h-11');

        const allFilter = screen.getByRole('button', { name: /All \(1\)/ });
        expect(allFilter).toHaveClass('[@media(pointer:coarse)]:min-h-11');
    });

    it('never labels accepted or rejected rows older than 15 minutes as Expired in A04 history', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(telemetry)));

        const acceptedOld: GptRecommendationViewModel = {
            ...recommendation,
            id: 51,
            status: 'accepted',
            is_expired: true,
        };
        const rejectedOld: GptRecommendationViewModel = {
            ...recommendation,
            id: 52,
            status: 'rejected',
            is_expired: true,
        };

        render(
            <GptRecommendationsSurface
                recommendations={[acceptedOld, rejectedOld]}
                capabilities={capabilities}
            />,
        );

        await waitFor(() =>
            expect(screen.getByText('No decisions')).toBeInTheDocument(),
        );

        expect(
            screen.queryByRole('button', { name: /^Expired/ }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Accepted (1)' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Rejected (1)' }),
        ).toBeInTheDocument();

        const table = screen.getByRole('table', {
            name: 'AI recommendation decision history',
        });
        expect(within(table).getByText('Accepted')).toBeInTheDocument();
        expect(within(table).getByText('Rejected')).toBeInTheDocument();
        expect(within(table).queryByText('Expired')).not.toBeInTheDocument();
    });

    it('hides summary, reasons, and conflicts in A04 when expired, stale, or rejected and disables Accept at 0:00', async () => {
        vi.useFakeTimers();

        try {
            vi.setSystemTime(new Date('2026-09-23T02:00:00.000Z'));
            vi.stubGlobal(
                'fetch',
                vi.fn().mockResolvedValue(response(telemetry)),
            );

            const expiringPending: GptRecommendationViewModel = {
                ...recommendation,
                id: 60,
                status: 'pending_review',
                is_expired: false,
                is_stale: false,
                expires_at: new Date(Date.now() + 2_000).toISOString(),
                expires_in_seconds: 2,
                response_summary: 'Pending summary text',
                recommendation: {
                    reasons: ['Pending rationale line'],
                    assumptions: ['Pending assumption line'],
                },
                conflicts: [{ reason: 'Pending conflict line' }],
                proposed_personnel: [
                    {
                        user_id: 2,
                        name: 'Sample Operator',
                        assignment_type: 'crane_operator',
                    },
                ],
                decided_at: null,
                decided_by: null,
            };

            render(
                <GptRecommendationsSurface
                    recommendations={[expiringPending]}
                    capabilities={{
                        ...capabilities,
                        decide_gpt_recommendation: true,
                    }}
                />,
            );

            expect(
                screen.getByText('Pending rationale line'),
            ).toBeInTheDocument();
            expect(
                screen.getByText('Pending conflict line'),
            ).toBeInTheDocument();

            await React.act(async () => {
                vi.advanceTimersByTime(3_000);
            });

            expect(
                screen.queryByText('Pending rationale line'),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByText('Pending conflict line'),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByText('Pending summary text'),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByRole('button', { name: /Accept/i }),
            ).not.toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it.each(['expired', 'stale', 'rejected'] as const)(
        'keeps %s proposals out of active review cards and hides their summary, reasons, and conflicts in A04 (F7-4)',
        async (state) => {
            vi.stubGlobal(
                'fetch',
                vi.fn().mockResolvedValue(response(telemetry)),
            );

            render(
                <GptRecommendationsSurface
                    recommendations={[
                        {
                            ...recommendation,
                            id: 65,
                            status: state,
                            is_expired: state === 'expired',
                            is_stale: state === 'stale',
                            response_summary: `Card ${state} summary`,
                            recommendation: {
                                reasons: [`Card ${state} reason`],
                                assumptions: [],
                            },
                            conflicts: [{ reason: `Card ${state} conflict` }],
                            proposed_personnel: [
                                {
                                    user_id: 2,
                                    name: 'Sample Operator',
                                    assignment_type: 'crane_operator',
                                },
                            ],
                        },
                    ]}
                    capabilities={{
                        ...capabilities,
                        decide_gpt_recommendation: true,
                    }}
                />,
            );

            expect(
                await screen.findByText(/No pending AI advisory proposals/i),
            ).toBeInTheDocument();
            expect(
                screen.queryByTestId('gpt-recommendation-card-65'),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByText(`Card ${state} summary`),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByText(`Card ${state} reason`),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByText(`Card ${state} conflict`),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByRole('link', { name: /Review & apply/i }),
            ).not.toBeInTheDocument();
        },
    );

    it.each(['expired', 'stale', 'rejected'] as const)(
        'hides summary, reasons, and conflicts in the A04 details drawer when a row is %s (F7-4)',
        async (state) => {
            window.history.replaceState(
                {},
                '',
                '/operations?view=gpt-recommendations&selected=42',
            );
            vi.stubGlobal(
                'fetch',
                vi.fn().mockResolvedValue(response(telemetry)),
            );

            render(
                <GptRecommendationsSurface
                    recommendations={[]}
                    selectedRecommendation={{
                        ...recommendation,
                        status: state,
                        is_expired: state === 'expired',
                        is_stale: state === 'stale',
                        response_summary: `Hidden ${state} summary`,
                        recommendation: {
                            reasons: [`Hidden ${state} reason`],
                            assumptions: [`Hidden ${state} assumption`],
                        },
                        conflicts: [{ reason: `Hidden ${state} conflict` }],
                    }}
                    capabilities={capabilities}
                />,
            );

            const dialog = await screen.findByRole('dialog', {
                name: /Recommendation #42/,
            });
            expect(
                within(dialog).queryByText(`Hidden ${state} summary`),
            ).not.toBeInTheDocument();
            expect(
                within(dialog).queryByText(`Hidden ${state} reason`),
            ).not.toBeInTheDocument();
            expect(
                within(dialog).queryByText(`Hidden ${state} conflict`),
            ).not.toBeInTheDocument();
        },
    );

    it('hides details in the A04 drawer when a deep-linked selectedRecommendation expires (F7-2)', async () => {
        vi.useFakeTimers();

        try {
            vi.setSystemTime(new Date('2026-09-23T02:00:00.000Z'));
            window.history.replaceState(
                {},
                '',
                '/operations?view=gpt-recommendations&selected=91',
            );
            vi.stubGlobal(
                'fetch',
                vi.fn().mockResolvedValue(response(telemetry)),
            );

            render(
                <GptRecommendationsSurface
                    recommendations={[]}
                    selectedRecommendation={{
                        ...recommendation,
                        id: 91,
                        status: 'pending_review',
                        is_expired: false,
                        is_stale: false,
                        expires_at: new Date(Date.now() + 2_000).toISOString(),
                        expires_in_seconds: 2,
                        response_summary: 'Deep-linked summary',
                        recommendation: {
                            reasons: ['Deep-linked reason'],
                            assumptions: [],
                        },
                        conflicts: [{ reason: 'Deep-linked conflict' }],
                        decided_at: null,
                        decided_by: null,
                    }}
                    capabilities={capabilities}
                />,
            );

            const dialog = screen.getByRole('dialog', {
                name: /Recommendation #91/,
            });
            expect(
                within(dialog).getByText('Deep-linked summary'),
            ).toBeInTheDocument();
            expect(
                within(dialog).getByText('Deep-linked reason'),
            ).toBeInTheDocument();

            await React.act(async () => {
                vi.advanceTimersByTime(3_000);
            });

            expect(
                within(dialog).queryByText('Deep-linked summary'),
            ).not.toBeInTheDocument();
            expect(
                within(dialog).queryByText('Deep-linked reason'),
            ).not.toBeInTheDocument();
            expect(
                within(dialog).queryByText('Deep-linked conflict'),
            ).not.toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it('guards against non-array conflicts and states conflicts are checked on save when not server-verified', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(telemetry)));

        const pendingWithNoConflicts: GptRecommendationViewModel = {
            ...recommendation,
            id: 71,
            status: 'pending_review',
            is_expired: false,
            expires_at: new Date(Date.now() + 900_000).toISOString(),
            expires_in_seconds: 900,
            proposed_personnel: [
                {
                    user_id: 2,
                    name: 'Sample Operator',
                    assignment_type: 'crane_operator',
                },
            ],
            conflicts: [],
            decided_at: null,
            decided_by: null,
        };
        const pendingWithStringConflicts: GptRecommendationViewModel = {
            ...pendingWithNoConflicts,
            id: 72,
            conflicts:
                'Crane needs workshop inspection' as unknown as GptRecommendationViewModel['conflicts'],
        };

        render(
            <GptRecommendationsSurface
                recommendations={[
                    pendingWithNoConflicts,
                    pendingWithStringConflicts,
                ]}
                capabilities={capabilities}
            />,
        );

        await waitFor(() =>
            expect(
                screen.getByText('Crane needs workshop inspection'),
            ).toBeInTheDocument(),
        );
        expect(
            screen.queryByText(
                /No schedule overlaps or credential conflicts were found/i,
            ),
        ).not.toBeInTheDocument();
        expect(
            screen.getByText(/conflicts are checked on save/i),
        ).toBeInTheDocument();
    });

    it('follows Design.md sentence case, purpose formatting without underscores, and soft monthly budget labels', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(telemetry)));

        const blockerHistoryRec: GptRecommendationViewModel = {
            ...recommendation,
            id: 80,
            purpose: 'dispatch_blocker_resolution',
            status: 'accepted',
            is_expired: false,
        };

        render(
            <GptRecommendationsSurface
                recommendations={[blockerHistoryRec]}
                capabilities={capabilities}
            />,
        );

        expect(await screen.findByText('Monthly spend')).toBeInTheDocument();
        expect(
            screen.getByText(/Monthly budget: \$250\.00/),
        ).toBeInTheDocument();
        expect(
            screen.queryByText('Monthly Spend / Cap'),
        ).not.toBeInTheDocument();
        expect(
            screen.getByText('Dispatch blocker resolution'),
        ).toBeInTheDocument();
        expect(
            screen.queryByText(/blocker_resolution/i),
        ).not.toBeInTheDocument();
    });

    it('opens the assignment picker from A04 for resource proposals and shows green verified status only with eligibility_checked_at (D1/F8)', async () => {
        inertiaState.role = 'operations_manager';
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(telemetry)));

        const verifiedPending: GptRecommendationViewModel = {
            ...recommendation,
            id: 81,
            subject_id: 12,
            status: 'pending_review',
            is_expired: false,
            expires_at: new Date(Date.now() + 900_000).toISOString(),
            expires_in_seconds: 900,
            eligibility_checked_at: '2026-09-23T06:05:00.000Z',
            proposed_personnel: [
                {
                    user_id: 2,
                    name: 'Sample Operator',
                    assignment_type: 'crane_operator',
                },
            ],
            conflicts: [],
            decided_at: null,
            decided_by: null,
        };

        try {
            render(
                <GptRecommendationsSurface
                    recommendations={[verifiedPending]}
                    capabilities={{
                        ...capabilities,
                        decide_gpt_recommendation: true,
                    }}
                />,
            );

            const pickerLink = await screen.findByRole('link', {
                name: /Review & apply in picker/i,
            });
            expect(pickerLink).toHaveAttribute(
                'href',
                '/operations/dispatch-jobs/12?advice_id=81&return_to=%2F%3Fview%3Dgpt-recommendations#assignment-summary',
            );
            expect(
                screen.getByText(
                    /Eligible when checked at .+; checked again on save/i,
                ),
            ).toBeInTheDocument();
        } finally {
            inertiaState.role = null;
        }
    });

    it('shows the green verified message only when eligibility_checked_at is present, not from model=rules or conflicts_verified (F8-1)', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(telemetry)));

        const rulesWithoutTimestamp: GptRecommendationViewModel = {
            ...recommendation,
            id: 82,
            subject_id: 13,
            status: 'pending_review',
            is_expired: false,
            expires_at: new Date(Date.now() + 900_000).toISOString(),
            expires_in_seconds: 900,
            model: 'rules',
            eligibility_checked_at: null,
            proposed_personnel: [
                {
                    user_id: 2,
                    name: 'Sample Operator',
                    assignment_type: 'crane_operator',
                },
            ],
            conflicts: [],
            decided_at: null,
            decided_by: null,
        };

        render(
            <GptRecommendationsSurface
                recommendations={[rulesWithoutTimestamp]}
                capabilities={capabilities}
            />,
        );

        await waitFor(() =>
            expect(
                screen.getByText(
                    'Eligibility and schedule conflicts are checked on save.',
                ),
            ).toBeInTheDocument(),
        );
        expect(
            screen.queryByText(/Eligible when checked/i),
        ).not.toBeInTheDocument();
    });

    it('demotes per-card Review & apply links in A04 so multiple pending cards never render multiple gold CTAs (F16-1)', async () => {
        inertiaState.role = 'operations_manager';
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(telemetry)));

        const makePending = (id: number): GptRecommendationViewModel => ({
            ...recommendation,
            id,
            subject_id: id,
            status: 'pending_review',
            is_expired: false,
            expires_at: new Date(Date.now() + 900_000).toISOString(),
            expires_in_seconds: 900,
            proposed_personnel: [
                {
                    user_id: 2,
                    name: 'Sample Operator',
                    assignment_type: 'crane_operator',
                },
            ],
            conflicts: [],
            decided_at: null,
            decided_by: null,
        });

        try {
            render(
                <GptRecommendationsSurface
                    recommendations={[makePending(95), makePending(96)]}
                    capabilities={{
                        ...capabilities,
                        decide_gpt_recommendation: true,
                    }}
                />,
            );

            const links = await screen.findAllByRole('link', {
                name: /Review & apply in picker/i,
            });
            expect(links).toHaveLength(2);
            links.forEach((link) => {
                expect(link.className).not.toContain('bg-brand');
            });
        } finally {
            inertiaState.role = null;
        }
    });
});
