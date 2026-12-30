import { router } from '@inertiajs/react';
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DispatchGptAdvisory } from '@/components/workspace/dispatch-gpt-advisory';
import { keepPageOnFailure } from '@/lib/background-check';
import type {
    DispatchJobViewModel,
    GptRecommendationViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

function capabilities(
    overrides: Partial<WorkspaceCapabilities> = {},
): WorkspaceCapabilities {
    return {
        create_dispatch: false,
        convert_service_request: false,
        create_rental_dispatch: false,
        view_tracking: false,
        forward_fuel: false,
        approve_fuel: false,
        verify_fuel: false,
        decide_approval: false,
        update_asset_status: false,
        safety_lockdown_asset: false,
        inspect_asset: false,
        maintain_asset: false,
        request_gpt_assistance: true,
        view_gpt_governance: true,
        proactive_gpt_assistance: false,
        decide_gpt_recommendation: true,
        retry_gpt_recommendation: true,
        attachment_policy: {
            owner_type: 'job_report',
            max_bytes: 1,
            max_count: 1,
            accepted_mime_types: [],
        },
        view_asset_reports: false,
        export_reports: false,
        manage_notifications: false,
        view_archive: false,
        restore_dispatch: false,
        view_sos: false,
        respond_sos: false,
        ...overrides,
    };
}

function job(id: number): DispatchJobViewModel {
    return {
        id,
        reference: `DSP-${id}`,
        client: 'Northwind Logistics',
        title: 'Crane delivery',
        site: 'Makati yard',
        site_notes: null,
        source: null,
        priority: { value: 'routine', label: 'Routine' },
        status: { value: 'scheduled', label: 'Scheduled' },
        scheduled_start: '2026-09-05T09:00:00+08:00',
        scheduled_end: '2026-09-05T11:00:00+08:00',
        requirements: ['Operator credential'],
        version: 1,
        updated_at: '2026-09-05T08:00:00+08:00',
        personnel_assignments: [],
        asset_assignments: [],
    };
}

function recommendation(
    overrides: Partial<GptRecommendationViewModel> = {},
): GptRecommendationViewModel {
    return {
        id: 1,
        subject_type: 'dispatch_job',
        subject_id: 10,
        purpose: 'dispatch_assignment',
        context_hash: 'context',
        status: 'pending_review',
        prompt_summary: null,
        response_summary: null,
        recommendation: { job_version: 1 },
        proposed_personnel: [
            {
                user_id: 2,
                name: 'Suggested operator',
                assignment_type: 'crane_operator',
            },
        ],
        proposed_assets: [],
        conflicts: [],
        model: 'test',
        cost_usd: null,
        usage: null,
        generated_at: null,
        latency_ms: null,
        purge_at: null,
        expires_at: null,
        is_expired: false,
        is_retryable: false,
        error_message: null,
        retry_url: '/operations/gpt-recommendations/1/retry',
        requested_by: { id: 1, name: 'Manager' },
        decided_by: null,
        decided_at: null,
        created_at: null,
        is_advisory: true,
        ...overrides,
    };
}

beforeEach(() => {
    vi.mocked(router.post).mockReset();
    vi.mocked(router.reload).mockReset();
});

describe('dispatch GPT advisory', () => {
    it.each([
        'dispatched',
        'accepted',
        'en_route',
        'arrived',
        'working',
    ] as const)(
        'offers no default suggestion once the dispatch is %s',
        (status) => {
            const { container } = render(
                <DispatchGptAdvisory
                    job={{
                        ...job(10),
                        status: { value: status, label: status },
                    }}
                    capabilities={capabilities()}
                    recommendations={[recommendation()]}
                />,
            );

            expect(container).toBeEmptyDOMElement();
        },
    );

    it('requires a fresh suggestion when a legacy recommendation has no job version', () => {
        render(
            <DispatchGptAdvisory
                job={job(10)}
                capabilities={capabilities()}
                recommendations={[recommendation({ recommendation: {} })]}
            />,
        );

        expect(screen.getByText('Refresh before applying')).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /Review & apply/i }),
        ).not.toBeInTheDocument();
    });

    it('blocks review of a suggestion from an older job version', () => {
        render(
            <DispatchGptAdvisory
                job={{ ...job(10), version: 2 }}
                capabilities={capabilities()}
                recommendations={[
                    recommendation({ recommendation: { job_version: 1 } }),
                ]}
            />,
        );

        expect(screen.getByText('Refresh before applying')).toBeInTheDocument();
        expect(
            screen.queryByRole('button', {
                name: /Review details|Confirm & Apply/i,
            }),
        ).not.toBeInTheDocument();
    });

    it('opens a vetted blocker option in the assignment workflow without a direct apply action', () => {
        render(
            <DispatchGptAdvisory
                job={job(10)}
                capabilities={capabilities({
                    blocker_resolution_enabled: true,
                })}
                recommendations={[
                    recommendation({
                        purpose: 'dispatch_blocker_resolution',
                        recommendation: {
                            summary: 'Review an eligible operator.',
                            blocker: {
                                code: 'missing_personnel',
                                assignment_type: 'crane_operator',
                                reasons: [
                                    'No active personnel assignment is recorded.',
                                ],
                            },
                        },
                        blocker_options: [
                            {
                                id: 1,
                                candidate_id: 2,
                                candidate_name: 'Suggested operator',
                                resource_kind: 'personnel',
                                assignment_type: 'crane_operator',
                                explanation:
                                    'Credential and schedule checks passed.',
                            },
                        ],
                    }),
                ]}
            />,
        );

        expect(
            screen.getByText('AI-ranked resource options'),
        ).toBeInTheDocument();
        expect(screen.getByText('Suggested operator')).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /apply/i }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('link', {
                name: /review suggested operator for crane operator/i,
            }),
        ).toHaveAttribute(
            'href',
            expect.stringContaining('advice_id=1&option_id=1'),
        );
    });

    it('identifies a single-option eligibility result as rule based', () => {
        render(
            <DispatchGptAdvisory
                job={job(10)}
                capabilities={capabilities({
                    blocker_resolution_enabled: true,
                })}
                recommendations={[
                    recommendation({
                        model: 'rules',
                        purpose: 'dispatch_blocker_resolution',
                        recommendation: {
                            summary: 'Review this eligible resource.',
                        },
                        blocker_options: [],
                    }),
                ]}
            />,
        );

        expect(
            screen.getByText(/no AI model was used for this result/i),
        ).toBeInTheDocument();
    });

    it('shows comparable blocker facts and freshness without a manager-only history dead end', () => {
        render(
            <DispatchGptAdvisory
                job={job(10)}
                capabilities={capabilities({
                    blocker_resolution_enabled: true,
                    view_gpt_governance: false,
                })}
                recommendations={[
                    recommendation({
                        purpose: 'dispatch_blocker_resolution',
                        generated_at: '2026-09-05T08:00:00+08:00',
                        expires_at: '2099-09-05T08:15:00+08:00',
                        recommendation: {
                            job_version: 1,
                            summary: 'Review eligible crew.',
                            blocker: {
                                code: 'missing_personnel',
                                resource_kind: 'personnel',
                                action: 'assign',
                                assignment_type: 'crane_operator',
                            },
                        },
                        blocker_options: [
                            {
                                id: 1,
                                candidate_id: 2,
                                candidate_name: 'Sam Cruz',
                                resource_kind: 'personnel',
                                assignment_type: 'crane_operator',
                                explanation:
                                    'Recorded availability is available.',
                                evidence: {
                                    availability: 'available',
                                    credential: 'valid',
                                    schedule_conflicts: 0,
                                },
                            },
                        ],
                    }),
                ]}
            />,
        );

        expect(
            screen.queryByRole('link', { name: 'Advice history' }),
        ).not.toBeInTheDocument();
        expect(screen.getByText('Find a crane operator')).toBeInTheDocument();
        expect(screen.getByText(/checked /i)).toBeInTheDocument();
        expect(screen.getByText(/valid until /i)).toBeInTheDocument();
        expect(screen.getByText('No overlap found')).toBeInTheDocument();
        expect(
            screen.getByRole('link', {
                name: 'Review Sam Cruz for crane operator',
            }),
        ).toHaveClass('min-h-11', 'text-brand-link');
        expect(
            screen.getByRole('link', {
                name: 'Review Sam Cruz for crane operator',
            }),
        ).toHaveAttribute(
            'href',
            expect.stringMatching(/#assignment-summary$/),
        );
    });

    it('sends project shifts to Fill coverage without requesting AI', () => {
        render(
            <DispatchGptAdvisory
                job={{
                    ...job(10),
                    project_coverage_url:
                        '/?view=dispatch&dispatch_tab=project-plans&project=3',
                }}
                capabilities={capabilities({
                    blocker_resolution_enabled: true,
                    edit_project_plan: true,
                })}
                recommendations={[]}
            />,
        );
        expect(
            screen.getByRole('link', { name: 'Fill coverage' }),
        ).toHaveAttribute(
            'href',
            '/?view=assign&project=3&assign_tab=coverage',
        );
        expect(screen.getByRole('link', { name: 'Fill coverage' })).toHaveClass(
            'min-h-11',
        );
        expect(
            screen.queryByRole('button', { name: 'Check blockers' }),
        ).not.toBeInTheDocument();
        expect(router.post).not.toHaveBeenCalled();
    });

    it('shows project coverage guidance without an edit link for viewers', () => {
        render(
            <DispatchGptAdvisory
                job={{
                    ...job(10),
                    project_coverage_url: '/?view=dispatch&project=3',
                }}
                capabilities={capabilities({
                    blocker_resolution_enabled: true,
                })}
                recommendations={[]}
            />,
        );

        expect(
            screen.getByText('Ask a project planner to fill coverage.'),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('link', { name: 'Fill coverage' }),
        ).not.toBeInTheDocument();
    });

    it('refreshes blocker advice through the same purpose', () => {
        render(
            <DispatchGptAdvisory
                job={job(10)}
                capabilities={capabilities({
                    blocker_resolution_enabled: true,
                })}
                recommendations={[
                    recommendation({
                        purpose: 'dispatch_blocker_resolution',
                        status: 'stale',
                        blocker_options: [],
                    }),
                ]}
            />,
        );
        fireEvent.click(screen.getByRole('button', { name: 'Refresh advice' }));
        expect(router.post).toHaveBeenCalledWith(
            '/operations/gpt-recommendations',
            expect.objectContaining({
                purpose: 'dispatch_blocker_resolution',
                refresh: true,
            }),
            expect.anything(),
        );
    });

    it('offers a status check when queued blocker advice takes longer than polling', () => {
        vi.useFakeTimers();

        try {
            render(
                <DispatchGptAdvisory
                    job={job(10)}
                    capabilities={capabilities({
                        blocker_resolution_enabled: true,
                    })}
                    recommendations={[
                        recommendation({
                            id: 8,
                            purpose: 'dispatch_blocker_resolution',
                            status: 'processing',
                        }),
                    ]}
                />,
            );

            act(() => vi.advanceTimersByTime(3500 * 18));
            expect(router.reload).toHaveBeenCalledTimes(17);
            expect(
                screen.getByText(/Automatic status checks paused\./),
            ).toBeInTheDocument();

            fireEvent.click(
                screen.getByRole('button', { name: 'Check status' }),
            );
            expect(router.reload).toHaveBeenCalledTimes(18);
            expect(router.post).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('shows only the latest dispatch assignment recommendation for the selected job', () => {
        render(
            <DispatchGptAdvisory
                job={job(10)}
                capabilities={capabilities()}
                recommendations={[
                    recommendation({
                        id: 3,
                        proposed_personnel: [
                            {
                                user_id: 3,
                                name: 'Selected job operator',
                                assignment_type: 'crane_operator',
                            },
                        ],
                    }),
                    recommendation({
                        id: 99,
                        subject_type: 'maintenance_work_order',
                        proposed_personnel: [
                            {
                                user_id: 9,
                                name: 'Wrong subject operator',
                                assignment_type: 'technician',
                            },
                        ],
                    }),
                    recommendation({
                        id: 100,
                        purpose: 'operations_review',
                        proposed_personnel: [
                            {
                                user_id: 10,
                                name: 'Wrong purpose operator',
                                assignment_type: 'driver',
                            },
                        ],
                    }),
                    recommendation({
                        id: 101,
                        subject_id: 11,
                        proposed_personnel: [
                            {
                                user_id: 11,
                                name: 'Other job operator',
                                assignment_type: 'driver',
                            },
                        ],
                    }),
                ]}
            />,
        );

        expect(
            screen.getByRole('heading', { name: 'AI suggestion' }),
        ).toBeInTheDocument();
        expect(screen.getByText('Selected job operator')).toBeInTheDocument();
        expect(
            screen.queryByText('Wrong subject operator'),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByText('Wrong purpose operator'),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByText('Other job operator'),
        ).not.toBeInTheDocument();
    });

    it('posts the bounded request payload and respects request capability', () => {
        vi.mocked(router.post).mockImplementationOnce(
            (_url, _data, options) => {
                options?.onSuccess?.({} as never);
                options?.onFinish?.({} as never);
            },
        );
        const { unmount } = render(
            <DispatchGptAdvisory
                job={job(10)}
                capabilities={capabilities()}
                recommendations={[]}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Request now' }));

        expect(router.post).toHaveBeenCalledWith(
            '/operations/gpt-recommendations',
            {
                subject_type: 'dispatch_job',
                subject_id: 10,
                purpose: 'dispatch_assignment',
            },
            expect.objectContaining({
                errorBag: 'dispatchAdvisory10',
                only: ['gptRecommendations', 'errors', 'flash'],
                preserveScroll: true,
            }),
        );

        unmount();
        render(
            <DispatchGptAdvisory
                job={job(10)}
                capabilities={capabilities({
                    request_gpt_assistance: false,
                    decide_gpt_recommendation: false,
                    retry_gpt_recommendation: false,
                })}
                recommendations={[]}
            />,
        );

        expect(
            screen.queryByRole('button', { name: 'Request now' }),
        ).not.toBeInTheDocument();
    });

    it('clears an open review when the selected job changes', async () => {
        const firstRecommendation = recommendation({
            id: 1,
            subject_id: 10,
            proposed_personnel: [],
            proposed_assets: [],
        });
        const secondRecommendation = recommendation({
            id: 2,
            subject_id: 11,
            proposed_personnel: [
                {
                    user_id: 3,
                    name: 'Second job operator',
                    assignment_type: 'crane_operator',
                },
            ],
        });
        const { rerender } = render(
            <DispatchGptAdvisory
                key={10}
                job={job(10)}
                capabilities={capabilities()}
                recommendations={[firstRecommendation, secondRecommendation]}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Review advisory' }),
        );
        expect(screen.getByRole('dialog')).toBeInTheDocument();

        rerender(
            <DispatchGptAdvisory
                key={11}
                job={job(11)}
                capabilities={capabilities()}
                recommendations={[firstRecommendation, secondRecommendation]}
            />,
        );

        await waitFor(() =>
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
        );
        expect(screen.getByText('Second job operator')).toBeInTheDocument();
    });

    it('traps modal focus, closes on Escape, and restores the review trigger', async () => {
        render(
            <DispatchGptAdvisory
                job={job(10)}
                capabilities={capabilities()}
                recommendations={[
                    recommendation({
                        id: 1,
                        subject_id: 10,
                        proposed_personnel: [],
                        proposed_assets: [],
                    }),
                ]}
            />,
        );

        const trigger = screen.getByRole('button', {
            name: 'Review advisory',
        });
        trigger.focus();
        fireEvent.click(trigger);

        const dialog = screen.getByRole('dialog');
        const confirm = screen.getByRole('button', {
            name: 'Acknowledge advisory',
        });
        await waitFor(() =>
            expect(
                screen.getByRole('button', { name: 'Close dialog' }),
            ).toHaveFocus(),
        );
        expect(document.body.style.overflow).toBe('hidden');

        confirm.focus();
        fireEvent.keyDown(window, { key: 'Tab' });
        expect(
            screen.getByRole('button', { name: 'Close dialog' }),
        ).toHaveFocus();
        expect(dialog).toBeInTheDocument();

        fireEvent.keyDown(window, { key: 'Escape' });
        await waitFor(() =>
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
        );
        await waitFor(() => expect(trigger).toHaveFocus());
        expect(document.body.style.overflow).toBe('');
    });

    it('polls for status updates while suggestion is pending', () => {
        vi.useFakeTimers();

        try {
            const pendingRec = recommendation({
                id: 1,
                status: 'draft',
            });

            render(
                <DispatchGptAdvisory
                    job={job(10)}
                    capabilities={capabilities()}
                    recommendations={[pendingRec]}
                />,
            );

            expect(router.reload).not.toHaveBeenCalled();

            act(() => {
                vi.advanceTimersByTime(3500);
            });

            expect(router.reload).toHaveBeenCalledWith({
                only: ['gptRecommendations'],
                ...keepPageOnFailure,
            });
            expect(router.reload).toHaveBeenCalledTimes(1);

            act(() => {
                vi.advanceTimersByTime(3500);
            });

            expect(router.reload).toHaveBeenCalledTimes(2);
        } finally {
            vi.useRealTimers();
        }
    });

    it('stops automatic polling after 15 checks and provides a manual refresh', () => {
        vi.useFakeTimers();

        try {
            render(
                <DispatchGptAdvisory
                    job={job(10)}
                    capabilities={capabilities()}
                    recommendations={[
                        recommendation({ id: 7, status: 'draft' }),
                    ]}
                />,
            );

            act(() => {
                vi.advanceTimersByTime(3500 * 16);
            });

            expect(router.reload).toHaveBeenCalledTimes(15);
            expect(
                screen.getByText(/Automatic status checks paused\./),
            ).toBeInTheDocument();
            fireEvent.click(
                screen.getByRole('button', { name: 'Check status' }),
            );
            expect(router.reload).toHaveBeenCalledTimes(16);
        } finally {
            vi.useRealTimers();
        }
    });

    it('does not poll when recommendation is in ready or terminal state', () => {
        vi.useFakeTimers();

        try {
            const readyRec = recommendation({
                id: 1,
                status: 'pending_review',
            });

            render(
                <DispatchGptAdvisory
                    job={job(10)}
                    capabilities={capabilities()}
                    recommendations={[readyRec]}
                />,
            );

            act(() => {
                vi.advanceTimersByTime(7000);
            });

            expect(router.reload).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('opens the normal picker for a clean recommendation without calling /accept directly', () => {
        vi.mocked(router.visit).mockReset();

        const cleanRec = recommendation({
            id: 1,
            proposed_personnel: [
                {
                    user_id: 2,
                    name: 'Suggested operator',
                    assignment_type: 'crane_operator',
                },
            ],
            proposed_assets: [],
            conflicts: [],
        });

        render(
            <DispatchGptAdvisory
                job={job(10)}
                capabilities={capabilities()}
                recommendations={[cleanRec]}
            />,
        );

        const reviewButton = screen.getByRole('button', {
            name: 'Review & apply 1 crew',
        });
        fireEvent.click(reviewButton);

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(router.post).not.toHaveBeenCalled();
        expect(router.visit).toHaveBeenCalledWith(
            expect.stringMatching(
                /^\/operations\/dispatch-jobs\/10\?advice_id=1&advice_personnel%5B%5D=2.*#assignment-summary$/,
            ),
        );
    });

    it('passes modular card selections into the picker URL without posting to /accept', () => {
        vi.mocked(router.visit).mockReset();

        const multiRec = recommendation({
            id: 1,
            proposed_personnel: [
                {
                    user_id: 2,
                    name: 'Lead Operator',
                    assignment_type: 'crane_operator',
                },
                {
                    user_id: 3,
                    name: 'Support Driver',
                    assignment_type: 'driver',
                },
            ],
            proposed_assets: [
                {
                    operational_asset_id: 4,
                    name: '220T Mobile Crane',
                    asset_code: 'CR-220',
                    assignment_type: 'crane',
                },
                {
                    operational_asset_id: 5,
                    name: 'Prime Mover',
                    asset_code: 'PM-01',
                    assignment_type: 'prime_mover',
                },
            ],
            conflicts: [],
        });

        render(
            <DispatchGptAdvisory
                job={job(10)}
                capabilities={capabilities()}
                recommendations={[multiRec]}
            />,
        );

        expect(
            screen.getByRole('button', {
                name: 'Review & apply 2 crew & 2 assets',
            }),
        ).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('checkbox', { name: 'Select Support Driver' }),
        );
        fireEvent.click(
            screen.getByRole('checkbox', {
                name: 'Select PM-01 · Prime Mover',
            }),
        );

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Review & apply 1 crew & 1 asset',
            }),
        );

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(router.post).not.toHaveBeenCalled();

        const visitedUrl = String(vi.mocked(router.visit).mock.calls[0]?.[0]);
        const parsed = new URL(visitedUrl, 'http://localhost');
        expect(parsed.searchParams.get('advice_id')).toBe('1');
        expect(parsed.searchParams.getAll('advice_personnel[]')).toEqual(['2']);
        expect(parsed.searchParams.getAll('advice_assets[]')).toEqual(['4']);
        expect(parsed.searchParams.getAll('advice_none[]')).toEqual([]);
        expect(parsed.hash).toBe('#assignment-summary');
    });

    it('opens the normal assignment picker when recommendation has conflicts', () => {
        vi.mocked(router.visit).mockReset();

        const conflictedRec = recommendation({
            id: 1,
            proposed_personnel: [
                {
                    user_id: 2,
                    name: 'Overbooked Operator',
                    assignment_type: 'crane_operator',
                },
            ],
            proposed_assets: [],
            conflicts: [
                {
                    reason: 'Operator shift limit exceeded on this date',
                },
            ],
        });

        render(
            <DispatchGptAdvisory
                job={job(10)}
                capabilities={capabilities()}
                recommendations={[conflictedRec]}
            />,
        );

        expect(
            screen.queryByRole('button', { name: /Apply 1 crew/ }),
        ).not.toBeInTheDocument();

        const reviewConflictsButton = screen.getByRole('button', {
            name: 'Review suggested assignments',
        });
        expect(reviewConflictsButton).toBeInTheDocument();
        expect(
            screen.getByText('Operator shift limit exceeded on this date'),
        ).toBeInTheDocument();

        fireEvent.click(reviewConflictsButton);

        expect(router.post).not.toHaveBeenCalled();
        expect(router.visit).toHaveBeenCalledWith(
            expect.stringMatching(
                /^\/operations\/dispatch-jobs\/10\?advice_id=1&advice_personnel%5B%5D=2.*#assignment-summary$/,
            ),
        );
    });

    it('routes partial AI suggestions into the normal assignment picker instead of saving inline', () => {
        vi.mocked(router.visit).mockReset();

        render(
            <DispatchGptAdvisory
                job={{
                    ...job(10),
                    resource_requirements: {
                        personnel: { crane_operator: 1 },
                        assets: { crane: 1 },
                    },
                }}
                capabilities={capabilities()}
                recommendations={[
                    recommendation({
                        proposed_assets: [],
                        conflicts: [{ reason: 'No eligible crane was found.' }],
                    }),
                ]}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Review suggested assignments',
            }),
        );

        expect(router.post).not.toHaveBeenCalled();
        expect(router.visit).toHaveBeenCalledWith(
            expect.stringMatching(
                /^\/operations\/dispatch-jobs\/10\?advice_id=1&advice_personnel%5B%5D=2.*#assignment-summary$/,
            ),
        );
    });

    it('shows Check status instead of Retry check after 25s when pending recommendation is not retryable', () => {
        vi.useFakeTimers();

        try {
            const { rerender } = render(
                <DispatchGptAdvisory
                    job={job(10)}
                    capabilities={capabilities({
                        retry_gpt_recommendation: true,
                    })}
                    recommendations={[
                        recommendation({
                            id: 55,
                            status: 'processing',
                            is_retryable: false,
                        }),
                    ]}
                />,
            );

            act(() => {
                vi.advanceTimersByTime(26_000);
            });

            expect(
                screen.getByText('Taking longer than expected'),
            ).toBeInTheDocument();
            expect(
                screen.queryByRole('button', { name: 'Retry check' }),
            ).not.toBeInTheDocument();

            fireEvent.click(
                screen.getByRole('button', { name: 'Check status' }),
            );
            expect(router.reload).toHaveBeenCalledWith({
                only: ['gptRecommendations'],
                ...keepPageOnFailure,
            });

            rerender(
                <DispatchGptAdvisory
                    job={job(10)}
                    capabilities={capabilities({
                        retry_gpt_recommendation: true,
                    })}
                    recommendations={[
                        recommendation({
                            id: 55,
                            status: 'processing',
                            is_retryable: true,
                        }),
                    ]}
                />,
            );

            expect(
                screen.getByRole('button', { name: 'Retry check' }),
            ).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it('shows Retry check in DispatchBlockerAdvisory when a stuck pending recommendation is retryable', () => {
        render(
            <DispatchGptAdvisory
                job={job(10)}
                capabilities={capabilities({
                    blocker_resolution_enabled: true,
                    retry_gpt_recommendation: true,
                })}
                recommendations={[
                    recommendation({
                        id: 77,
                        purpose: 'dispatch_blocker_resolution',
                        status: 'processing',
                        is_retryable: true,
                        retry_url: '/operations/gpt-recommendations/77/retry',
                    }),
                ]}
            />,
        );

        const retryButton = screen.getByRole('button', { name: 'Retry check' });
        expect(retryButton).toHaveClass('min-h-11');
        fireEvent.click(retryButton);

        expect(router.post).toHaveBeenCalledWith(
            '/operations/gpt-recommendations/77/retry',
            {},
            expect.objectContaining({
                preserveScroll: true,
                only: ['gptRecommendations', 'errors', 'flash'],
            }),
        );
    });

    it('opens the normal assignment picker prefilled with selected suggestion resources instead of an inline save modal (D1)', () => {
        vi.mocked(router.visit).mockReset();

        const multiRec = recommendation({
            id: 42,
            proposed_personnel: [
                {
                    user_id: 2,
                    name: 'Lead Operator',
                    assignment_type: 'crane_operator',
                },
                {
                    user_id: 3,
                    name: 'Support Driver',
                    assignment_type: 'driver',
                },
            ],
            proposed_assets: [
                {
                    operational_asset_id: 4,
                    name: '220T Mobile Crane',
                    asset_code: 'CR-220',
                    assignment_type: 'crane',
                },
            ],
            conflicts: [],
        });

        render(
            <DispatchGptAdvisory
                job={job(10)}
                capabilities={capabilities()}
                recommendations={[multiRec]}
            />,
        );

        fireEvent.click(
            screen.getByRole('checkbox', { name: 'Select Support Driver' }),
        );
        fireEvent.click(
            screen.getByRole('checkbox', {
                name: 'Select CR-220 · 220T Mobile Crane',
            }),
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Review & apply 1 crew' }),
        );

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(router.post).not.toHaveBeenCalled();
        expect(router.visit).toHaveBeenCalledTimes(1);

        const visitedUrl = String(vi.mocked(router.visit).mock.calls[0]?.[0]);
        const parsed = new URL(visitedUrl, 'http://localhost');
        expect(parsed.pathname).toBe('/operations/dispatch-jobs/10');
        expect(parsed.hash).toBe('#assignment-summary');
        expect(parsed.searchParams.get('advice_id')).toBe('42');
        expect(parsed.searchParams.get('option_id')).toBeNull();
        expect(parsed.searchParams.getAll('advice_personnel[]')).toEqual(['2']);
        expect(parsed.searchParams.getAll('advice_assets[]')).toEqual([]);
        expect(parsed.searchParams.getAll('advice_none[]')).toEqual(['assets']);
    });

    it('sends expected_version only when acknowledging an advisory with no proposed resources (D1)', () => {
        const emptyRec = recommendation({
            id: 43,
            recommendation: { job_version: 5 },
            proposed_personnel: [],
            proposed_assets: [],
            conflicts: [],
        });

        render(
            <DispatchGptAdvisory
                job={{ ...job(10), version: 5 }}
                capabilities={capabilities()}
                recommendations={[emptyRec]}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Review advisory' }),
        );

        const dialog = screen.getByRole('dialog');
        fireEvent.click(
            within(dialog).getByRole('button', {
                name: /Acknowledge advisory|Confirm/i,
            }),
        );

        expect(router.post).toHaveBeenCalledWith(
            '/operations/gpt-recommendations/43/accept',
            { expected_version: 5 },
            expect.objectContaining({ onSuccess: expect.any(Function) }),
        );
    });
});
