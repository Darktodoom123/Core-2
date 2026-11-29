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
import { GptRecommendationsSurface } from '@/components/workspace/gpt-workspace-section';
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
                selectedRecommendation={recommendation}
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
                screen.queryByRole('button', { name: 'Accept & Apply Plan' }),
            ).not.toBeInTheDocument();

            const rejectButton = screen.getByRole('button', {
                name: 'Reject Proposal',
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
                within(dialog).getByLabelText('Rejection Reason (Optional)'),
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
});
