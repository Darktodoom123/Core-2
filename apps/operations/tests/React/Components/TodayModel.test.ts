import { describe, expect, it } from 'vitest';
import { agendaRows } from '@/components/dashboards/today/today-agenda';
import {
    buildAdminDoNow,
    buildManagerDoNow,
    dayHint,
    handledTodayTarget,
    nextFreeCranes,
    operatorIdForHosAsset,
} from '@/components/dashboards/today/today-model';
import type {
    AssetViewModel,
    DispatchJobViewModel,
    FuelRequestViewModel,
    GptRecommendationViewModel,
    HandledTodayItemViewModel,
    SosIncidentViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

// 13 Nov 2026, 14:00 local time.
const now = new Date(2026, 10, 13, 14, 0).getTime();
const at = (day: number, hours: number) =>
    new Date(2026, 10, day, hours, 0).toISOString();

const capabilities = {
    forward_fuel: true,
    approve_fuel: true,
    verify_fuel: false,
} as WorkspaceCapabilities;

function job(
    id: number,
    overrides: Partial<DispatchJobViewModel> = {},
): DispatchJobViewModel {
    return {
        id,
        reference: `DSP-${id}`,
        title: `Lift ${id}`,
        client: 'Arcwell',
        site: 'Pier 4',
        status: { value: 'scheduled', label: 'Scheduled' },
        priority: { value: 'routine', label: 'Routine' },
        scheduled_start: at(13, 15),
        scheduled_end: at(13, 18),
        personnel_assignments: [
            {
                user_id: 7,
                name: 'Alex Reyes',
                response_status: { value: 'accepted', label: 'Accepted' },
            },
        ],
        asset_assignments: [
            { id: 1, operational_asset_id: 5, code: 'CRN-1', name: 'Crane' },
        ],
        ...overrides,
    } as unknown as DispatchJobViewModel;
}

function asset(overrides: Partial<AssetViewModel> = {}): AssetViewModel {
    return {
        id: 5,
        code: 'CRN-1',
        name: 'Crane',
        kind: 'crane',
        status: { value: 'available', label: 'Available' },
        blocking_work_orders_count: 0,
        maintenance_work_orders: [],
        hos: null,
        ...overrides,
    } as unknown as AssetViewModel;
}

const sos = {
    id: 'sos-1',
    category: { value: 'site_accident', label: 'Site accident' },
    status: { value: 'active', label: 'Active' },
    worker: { id: 7, name: 'Alex Reyes', phone: null },
    received_at: at(13, 13),
    acknowledged_by: null,
    dispatch: { id: 1, reference: 'DSP-1', title: 'Lift', site: 'Pier 4' },
    asset: null,
    location: null,
    can_acknowledge: true,
} as unknown as SosIncidentViewModel;

const fuel = {
    id: 20,
    reference: 'FR-20',
    status: { value: 'submitted', label: 'Submitted' },
    quantity_litres: '150',
    fuel_type: 'diesel',
    requester: { id: 3, name: 'Field Operator' },
    asset: { id: 5, code: 'CRN-1', name: 'Crane' },
    submitted_at: at(13, 12),
    logs: [
        {
            id: 1,
            is_anomaly: true,
            anomaly_reason: 'Burn rate above baseline',
            recorded_at: at(12, 10),
        },
    ],
} as unknown as FuelRequestViewModel;

const ai = {
    id: 9,
    subject_type: 'dispatch_job',
    subject_id: 2,
    status: 'pending_review',
    is_expired: false,
    is_stale: false,
    response_summary: 'Use CRN-2 and Alex Reyes',
    prompt_summary: null,
    requested_by: { id: 4, name: 'Mia Cruz' },
    generated_at: at(13, 13),
} as unknown as GptRecommendationViewModel;

function input(overrides: Partial<Parameters<typeof buildManagerDoNow>[0]>) {
    return {
        activeSosIncidents: [],
        assets: [],
        approvals: [],
        fuelRequests: [],
        capabilities,
        todayJobs: [],
        gptRecommendations: [],
        canDecideAi: true,
        availableSections: ['overview', 'dispatch', 'assets', 'fuel'] as const,
        ...overrides,
    } as Parameters<typeof buildManagerDoNow>[0];
}

describe('manager Do now', () => {
    it('ranks SOS, readiness, conflicts, hours, decisions, then anomalies (v3 M01 order)', () => {
        const overlapA = job(3, {
            attention_causes: ['schedule_overlap'],
            personnel_assignments: [
                {
                    user_id: 8,
                    name: 'Ben Cruz',
                    response_status: { value: 'accepted', label: 'Accepted' },
                },
            ] as DispatchJobViewModel['personnel_assignments'],
            asset_assignments: [
                { id: 3, operational_asset_id: 7, code: 'CRN-7', name: 'C7' },
            ] as DispatchJobViewModel['asset_assignments'],
        });
        const overlapB = job(4, {
            attention_causes: ['schedule_overlap'],
            personnel_assignments: [
                {
                    user_id: 8,
                    name: 'Ben Cruz',
                    response_status: { value: 'accepted', label: 'Accepted' },
                },
            ] as DispatchJobViewModel['personnel_assignments'],
            asset_assignments: [
                { id: 2, operational_asset_id: 6, code: 'CRN-2', name: 'C2' },
            ] as DispatchJobViewModel['asset_assignments'],
        });
        const items = buildManagerDoNow(
            input({
                activeSosIncidents: [sos],
                fuelRequests: [fuel],
                gptRecommendations: [ai],
                todayJobs: [
                    job(2, { personnel_assignments: [] }),
                    overlapA,
                    overlapB,
                ],
                assets: [
                    asset({
                        id: 9,
                        code: 'CRN-9',
                        active_operator: { id: 8, name: 'Ben Cruz' },
                        hos: {
                            dole_warning: true,
                            fatigue_status: 'warning',
                            // Eleven hours on shift, but only operating plus driving counts.
                            hours_elapsed: 11.4,
                            limit_counter_minutes: 552,
                            duty_status_label: 'Operating',
                        },
                    } as unknown as Partial<AssetViewModel>),
                ],
            }),
            now,
        );

        expect(items.map((item) => item.icon)).toEqual([
            'sos',
            'readiness',
            'conflict',
            'hours',
            'fuel',
            'anomaly',
        ]);
        expect(items[1].title).toBe('DSP-2 needs crew');
        expect(items[1].when).toMatch(/^starts /);
        // One row per dispatch: its AI suggestion is said on the same row.
        expect(items[1].facts).toMatch(/^AI suggestion waiting for review · /);
        expect(items[2].title).toBe('Ben Cruz is booked twice');
        expect(items[2].facts).toBe('DSP-3 and DSP-4 run at the same time.');
        expect(items[3].title).toBe('Operator past 9 h DOLE-OSHC warning');
        expect(items[3].facts).toBe(
            'Ben Cruz · 9.2 h of 10 h · shift open on CRN-9',
        );
        expect(items[3].action).toEqual({
            kind: 'hos',
            label: 'View hours',
            assetId: 9,
        });
    });

    it('shows a schedule overlap once, not once per dispatch', () => {
        const shared: Partial<DispatchJobViewModel> = {
            attention_causes: ['schedule_overlap'],
            personnel_assignments: [
                {
                    user_id: 8,
                    name: 'Ben Cruz',
                    response_status: { value: 'accepted', label: 'Accepted' },
                },
            ] as DispatchJobViewModel['personnel_assignments'],
        };
        const conflicts = buildManagerDoNow(
            input({ todayJobs: [job(3, shared), job(4, shared)] }),
            now,
        ).filter((item) => item.icon === 'conflict');

        expect(conflicts).toHaveLength(2);
        expect(conflicts.map((item) => item.title)).toEqual([
            'Ben Cruz is booked twice',
            'Unit CRN-1 is booked twice',
        ]);
    });

    it('leaves out AI suggestions the user cannot decide, or that are stale', () => {
        expect(
            buildManagerDoNow(
                input({ gptRecommendations: [ai], canDecideAi: false }),
                now,
            ),
        ).toEqual([]);
        expect(
            buildManagerDoNow(
                input({
                    gptRecommendations: [{ ...ai, is_stale: true }],
                }),
                now,
            ),
        ).toEqual([]);
    });

    it('excludes AI suggestions expired by expires_at clock or stale against today job version', () => {
        expect(
            buildManagerDoNow(
                input({
                    gptRecommendations: [
                        {
                            ...ai,
                            is_expired: false,
                            expires_at: at(13, 13), // 13:00 < now (14:00)
                        },
                    ],
                }),
                now,
            ),
        ).toEqual([]);

        expect(
            buildManagerDoNow(
                input({
                    todayJobs: [job(2, { version: 3 })],
                    gptRecommendations: [
                        {
                            ...ai,
                            is_expired: false,
                            expires_at: at(13, 15),
                            recommendation: { job_version: 2 },
                        },
                    ],
                }),
                now,
            ).filter((item) => item.icon === 'ai'),
        ).toEqual([]);

        expect(
            buildManagerDoNow(
                input({
                    todayJobs: [job(2, { version: 3 })],
                    gptRecommendations: [
                        {
                            ...ai,
                            is_expired: false,
                            expires_at: at(13, 15),
                            recommendation: {},
                        },
                    ],
                }),
                now,
            ).filter((item) => item.icon === 'ai'),
        ).toEqual([]);
    });

    it('names a dispatch that already started yesterday as started', () => {
        const [item] = buildManagerDoNow(
            input({
                todayJobs: [
                    job(5, {
                        asset_assignments: [],
                        scheduled_start: at(12, 23),
                        scheduled_end: at(13, 7),
                    }),
                ],
            }),
            now,
        );

        // Nobody set off: it never "started", and the title says so once.
        expect(item.title).toMatch(
            /^DSP-5 should have started yesterday \d{2}:\d{2} and has no equipment$/,
        );
        expect(item.job?.id).toBe(5);
        expect(item.when).toBeNull();
    });

    it('offers no section action the user cannot open', () => {
        const [item] = buildManagerDoNow(
            input({
                fuelRequests: [{ ...fuel, logs: [] }],
                availableSections: ['overview'],
            }),
            now,
        );

        expect(item.icon).toBe('fuel');
        expect(item.action).toBeNull();
    });
});

const declined = {
    assignment_id: 61,
    user_id: 9,
    name: 'Noel Castillo',
    type: 'crane_operator',
    type_label: 'Crane operator',
    reason: 'Sick today',
    responded_at: at(13, 12),
} as const;

const delay = {
    id: 5,
    context: { value: 'transit', label: 'In transit' },
    reason: 'traffic',
    reason_label: 'Heavy traffic',
    estimated_minutes: 45,
    notes: null,
    reported_at: new Date(2026, 10, 13, 13, 10).toISOString(),
} as const;

describe('crew who declined a job', () => {
    it('names the person, the job and its start, with the reason and a Replace crew action', () => {
        const items = buildManagerDoNow(
            input({
                todayJobs: [
                    job(6, {
                        personnel_assignments: [],
                        declined_assignments: [declined],
                        attention_causes: ['crew_declined', 'crew_missing'],
                    }),
                ],
            }),
            now,
        );

        // One item per job and cause: not "needs crew" as well.
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({
            icon: 'declined',
            title: 'Noel Castillo declined · DSP-6 starts 15:00',
            facts: 'Sick today · Lift 6 · Pier 4',
            action: { kind: 'link', label: 'Replace crew' },
        });
        expect(items[0].action).toMatchObject({
            href: expect.stringMatching(
                /^\/operations\/dispatch-jobs\/6\?.*#replace-crew$/,
            ),
        });
    });

    it('opens the running job itself when the crew is replaced after activation', () => {
        const [item] = buildManagerDoNow(
            input({
                todayJobs: [
                    job(6, {
                        status: { value: 'dispatched', label: 'Dispatched' },
                        declined_assignments: [{ ...declined, reason: null }],
                    }),
                ],
            }),
            now,
        );

        expect(item.facts).toBe('Reason not recorded · Lift 6 · Pier 4');
        expect(item.action).toMatchObject({
            href: expect.stringMatching(/#replace-crew$/),
        });
    });

    it('lists tomorrow too, after a job without crew that starts within the hour', () => {
        const tomorrow = {
            scheduled_start: at(14, 8),
            scheduled_end: at(14, 12),
        };
        const items = buildManagerDoNow(
            input({
                todayJobs: [
                    job(9, {
                        personnel_assignments: [],
                        attention_causes: ['crew_missing'],
                    }),
                ],
                tomorrowJobs: [
                    job(8, {
                        ...tomorrow,
                        personnel_assignments: [],
                        attention_causes: ['crew_missing'],
                    }),
                    job(7, {
                        ...tomorrow,
                        declined_assignments: [declined],
                        attention_causes: ['crew_declined'],
                    }),
                ],
            }),
            now,
        );

        expect(items.map((item) => [item.title, item.when])).toEqual([
            ['DSP-9 needs crew', 'starts 15:00'],
            ['Noel Castillo declined · DSP-7 starts tomorrow 08:00', null],
            ['DSP-8 needs crew', 'starts tomorrow 08:00'],
        ]);
    });
});

describe('the causes the server sends', () => {
    const causes = (
        attention_causes: DispatchJobViewModel['attention_causes'],
        overrides: Partial<Parameters<typeof buildManagerDoNow>[0]> = {},
    ) =>
        buildManagerDoNow(
            input({ todayJobs: [job(2, { attention_causes })], ...overrides }),
            now,
        );

    it.each([
        ['schedule_overlap', 'conflict', 'Booked twice at the same time'],
        ['unit_problem', 'blocked', "Unit CRN-1 can't be dispatched"],
        ['equipment_missing', 'readiness', 'DSP-2 needs more equipment'],
        ['approval_pending', 'approval', 'Approval waiting'],
        ['advice_conflict', 'ai', 'AI suggestion needs a check'],
    ] as const)('lists %s once', (cause, icon, title) => {
        expect(causes([cause])).toMatchObject([{ icon, title }]);
    });

    it('does not repeat AI advice that has its own item', () => {
        expect(
            causes(['advice_conflict'], { gptRecommendations: [ai] }).map(
                (item) => item.title,
            ),
        ).toEqual(['AI suggestion waiting for review']);
    });

    it('names the dispatch on the item of its blocked unit', () => {
        const items = causes(['unit_problem'], {
            assets: [asset({ blocking_work_orders_count: 1 })],
        });

        expect(items).toHaveLength(1);
        expect(items[0].title).toBe('CRN-1 blocked from dispatch');
        expect(items[0].facts).toMatch(/^Booked on DSP-2 · /);
    });

    it('still names a second unit that cannot go out for another reason', () => {
        const items = causes(['unit_problem'], {
            todayJobs: [
                job(2, {
                    attention_causes: ['unit_problem'],
                    asset_assignments: [
                        { operational_asset_id: 5, code: 'CRN-1' },
                        { operational_asset_id: 6, code: 'TRK-2' },
                    ] as DispatchJobViewModel['asset_assignments'],
                }),
            ],
            assets: [
                asset({
                    blocking_work_orders_count: 1,
                    is_dispatchable: false,
                }),
                asset({ id: 6, code: 'TRK-2', is_dispatchable: false }),
            ],
        });

        expect(items.map((item) => item.title)).toEqual(
            expect.arrayContaining([
                'CRN-1 blocked from dispatch',
                "Unit CRN-1, TRK-2 can't be dispatched",
            ]),
        );
    });

    it('opens the coverage record of a project shift to replace its crew', () => {
        const [item] = causes(['crew_declined'], {
            todayJobs: [
                job(2, {
                    attention_causes: ['crew_declined'],
                    project_coverage_url: '/?view=assign&project=9',
                    declined_assignments: [
                        { name: 'Noel Castillo', reason: 'Sick' },
                    ] as DispatchJobViewModel['declined_assignments'],
                }),
            ],
        });

        expect(item.action).toMatchObject({ href: '/?view=assign&project=9' });
    });
});

describe('a job running late', () => {
    const running = {
        status: { value: 'en_route', label: 'En route' },
        latest_delay: delay,
        attention_causes: ['delayed'],
    } as unknown as Partial<DispatchJobViewModel>;

    it('says why, for how long and since when', () => {
        const [item] = buildManagerDoNow(
            input({ todayJobs: [job(9, running)] }),
            now,
        );

        expect(item).toMatchObject({
            icon: 'delayed',
            title: 'DSP-9 is delayed: Heavy traffic',
            facts: 'about 45 min expected · reported 50 min ago · Pier 4',
            action: { kind: 'link', label: 'Open dispatch' },
        });
    });

    it('admits an unrecorded length and ignores a delay once the job has ended', () => {
        const items = buildManagerDoNow(
            input({
                todayJobs: [
                    job(9, {
                        ...running,
                        latest_delay: { ...delay, estimated_minutes: null },
                    }),
                    job(10, {
                        ...running,
                        status: { value: 'completed', label: 'Completed' },
                        attention_causes: [],
                        personnel_assignments: [],
                    }),
                ],
            }),
            now,
        );

        expect(items).toHaveLength(1);
        expect(items[0].facts).toMatch(/^length not recorded · /);
    });

    it('comes after a decline, and after a job about to start without crew', () => {
        const items = buildManagerDoNow(
            input({
                todayJobs: [
                    job(2, {
                        personnel_assignments: [],
                        asset_assignments: [],
                    }),
                    job(9, {
                        ...running,
                        personnel_assignments: [],
                        asset_assignments: [],
                    }),
                    job(6, {
                        personnel_assignments: [],
                        declined_assignments: [declined],
                    }),
                ],
            }),
            now,
        );

        expect(items.map((item) => item.icon)).toEqual([
            'declined',
            'readiness',
            'delayed',
        ]);
    });
});

describe('what a job still needs', () => {
    it('uses the words of the desk and the job page', () => {
        const [item] = buildManagerDoNow(
            input({
                todayJobs: [
                    job(1005, {
                        resource_requirements: {
                            personnel: { driver: 1, crane_operator: 1 },
                            assets: { mobile_crane: 1 },
                        },
                    }),
                ],
            }),
            now,
        );

        expect(item.title).toBe('DSP-1005 needs more crew');
        expect(item.needs).toBe(
            'Needs 1 driver and 1 crane operator · 1 saved',
        );
    });

    it('trusts the server over the saved counts', () => {
        expect(
            buildManagerDoNow(
                input({
                    todayJobs: [
                        job(3, {
                            personnel_assignments: [],
                            attention_causes: [],
                        }),
                    ],
                }),
                now,
            ),
        ).toEqual([]);
    });
});

describe('a blocked unit', () => {
    it('states a critical inspection defect once, without the record text', () => {
        const [item] = buildManagerDoNow(
            input({
                assets: [
                    asset({
                        blocking_work_orders_count: 1,
                        lockout: {
                            critical_defects_count: 1,
                            lockout_reason:
                                'Critical DVIR Defect Flagged (DVIR-000001):\n• [CRITICAL] Hydraulic hoses (Hydraulics): leaking',
                        },
                    } as unknown as Partial<AssetViewModel>),
                ],
            }),
            now,
        );

        expect(item.facts).toBe(
            'Critical defect: Hydraulic hoses (Hydraulics): leaking · 1 blocking work order open',
        );
    });
});

describe('admin Do now', () => {
    it('puts SOS first, view only, then the flagged items', () => {
        const items = buildAdminDoNow(
            [
                {
                    id: 'credentials-missing',
                    tone: 'warning',
                    title: '2 operators without credentials',
                    detail: 'Arlene, Jose',
                    action: {
                        label: 'Add credentials',
                        section: 'users',
                        tab: 'credentials',
                    },
                },
            ],
            [{ ...sos, can_acknowledge: false }],
            now,
        );

        expect(items.map((item) => item.icon)).toEqual(['sos', 'access']);
        expect(items[0].action).toMatchObject({
            kind: 'sos',
            label: 'View incident',
        });
        expect(items[1].action).toEqual({
            kind: 'section',
            label: 'Add credentials',
            section: 'users',
            params: { tab: 'credentials' },
        });
    });
});

describe('dayHint', () => {
    it('words dates around today', () => {
        expect(dayHint(new Date(2026, 10, 13, 8), now)).toBe('');
        expect(dayHint(new Date(2026, 10, 12, 23), now)).toBe('Yesterday ');
        expect(dayHint(new Date(2026, 10, 14, 1), now)).toBe('Tomorrow ');
        expect(dayHint(new Date(2026, 10, 20, 1), now)).not.toBe('');
    });
});

describe('agenda rows', () => {
    it('orders by start and puts now before the first later start', () => {
        const { rows, nowIndex } = agendaRows(
            [
                job(1, {
                    scheduled_start: at(13, 16),
                    scheduled_end: at(13, 18),
                }),
                job(2, {
                    scheduled_start: at(12, 23),
                    scheduled_end: at(13, 7),
                }),
                job(3, {
                    scheduled_start: at(13, 9),
                    scheduled_end: at(13, 15),
                }),
            ],
            now,
        );

        expect(rows.map((row) => row.job.reference)).toEqual([
            'DSP-2',
            'DSP-3',
            'DSP-1',
        ]);
        expect(nowIndex).toBe(2);
    });
});

describe('operatorIdForHosAsset', () => {
    it('prefers hos.operator_id and falls back to active_operator.id', () => {
        expect(operatorIdForHosAsset(null)).toBeNull();
        expect(
            operatorIdForHosAsset(
                asset({
                    active_operator: { id: 8, name: 'Ben Cruz' },
                    hos: {
                        operator_id: 14,
                        dole_warning: true,
                        fatigue_status: 'warning',
                        hours_elapsed: 9.1,
                        duty_status_label: 'Operating',
                    },
                } as unknown as Partial<AssetViewModel>),
            ),
        ).toBe(14);
        expect(
            operatorIdForHosAsset(
                asset({
                    active_operator: { id: 8, name: 'Ben Cruz' },
                } as unknown as Partial<AssetViewModel>),
            ),
        ).toBe(8);
    });
});

describe('handledTodayTarget', () => {
    it('resolves dispatch detail links and respects available sections', () => {
        const dispatchItem: HandledTodayItemViewModel = {
            id: 1,
            action: 'approval.decided',
            label: 'Approval decided',
            subject_type: 'App\\Models\\DispatchJob',
            subject_id: 42,
            summary: 'DSP-42 · Approved',
            occurred_at: '2026-11-19T08:00:00Z',
        };
        expect(handledTodayTarget(dispatchItem, ['overview'])).toEqual({
            kind: 'link',
            href: '/operations/dispatch-jobs/42?return_to=%2F%3Fview%3Doverview',
        });

        const fuelItem: HandledTodayItemViewModel = {
            id: 2,
            action: 'fuel.approved',
            label: 'Fuel request approved',
            subject_type: 'App\\Models\\FuelRequest',
            subject_id: 7,
            summary: 'FR-7',
            occurred_at: '2026-11-19T08:05:00Z',
        };
        expect(handledTodayTarget(fuelItem, ['overview', 'fuel'])).toEqual({
            kind: 'section',
            section: 'fuel',
            params: { fuel_request: '7' },
        });
        expect(handledTodayTarget(fuelItem, ['overview'])).toBeNull();

        const approvalItem: HandledTodayItemViewModel = {
            id: 3,
            action: 'approval.decided',
            label: 'Reassignment approval decided',
            subject_type: 'App\\Modules\\Dispatch\\Models\\ApprovalRequest',
            subject_id: 19,
            summary: 'DSP-19 · Approved',
            occurred_at: '2026-11-19T08:10:00Z',
        };
        expect(
            handledTodayTarget(approvalItem, ['overview', 'approvals']),
        ).toEqual({
            kind: 'section',
            section: 'approvals',
        });
        expect(handledTodayTarget(approvalItem, ['overview'])).toBeNull();
    });

    it('routes actionable Review approval items to the approvals section when permitted', () => {
        const items = buildManagerDoNow(
            input({
                availableSections: ['overview', 'dispatch', 'approvals'],
                approvals: [
                    {
                        id: 501,
                        kind: 'reassignment_override',
                        status: { value: 'pending', label: 'Pending' },
                        subject: {
                            id: 42,
                            reference: 'DSP-42',
                            title: 'Tower lift',
                            site: 'Berth 2',
                            site_notes: null,
                            scheduled_start: at(13, 15),
                            scheduled_end: at(13, 18),
                            priority: { value: 'routine', label: 'Routine' },
                            status: {
                                value: 'dispatched',
                                label: 'Dispatched',
                            },
                            version: 1,
                        },
                        requester: { id: 2, name: 'Dispatcher' },
                        requested_changes: {
                            personnel: [],
                            assets: [],
                            ended_personnel: [],
                            ended_assets: [],
                        },
                        can_decide: true,
                        decision_blocker: null,
                        created_at: at(13, 12),
                    },
                ],
            }),
            now,
        );

        expect(items[0]?.action).toEqual({
            kind: 'section',
            label: 'Review approval',
            section: 'approvals',
        });
    });
});

describe('nextFreeCranes', () => {
    it('names mobile and tower cranes, not only the plain crane kind', () => {
        const cranes = [
            asset({
                id: 1,
                code: 'MOB-1',
                kind: 'mobile_crane',
                is_dispatchable: true,
            }),
            asset({
                id: 2,
                code: 'TWR-1',
                kind: 'tower_crane',
                is_dispatchable: true,
            }),
        ];

        const line = nextFreeCranes(cranes, []);

        expect(line).toContain('MOB-1');
        expect(line).toContain('TWR-1');
    });

    it('never offers a crane the server says cannot be dispatched, or a truck', () => {
        const units = [
            asset({ id: 1, code: 'CRN-9', is_dispatchable: false }),
            asset({
                id: 2,
                code: 'TRK-1',
                kind: 'truck',
                is_dispatchable: true,
            }),
        ];

        expect(nextFreeCranes(units, [])).toBeNull();
    });

    it('names only units of the type the job asks for, matched as the picker does', () => {
        const cranes = (
            [
                [1, 'CRN-1', 'crane'],
                [2, 'MOB-1', 'mobile_crane'],
                [3, 'TWR-1', 'tower_crane'],
            ] as const
        ).map(([id, code, kind]) =>
            asset({ id, code, kind, is_dispatchable: true }),
        );
        const asking = (assets: Record<string, number>) =>
            ({
                resource_requirements: { personnel: {}, assets },
            }) as unknown as DispatchJobViewModel;

        expect(nextFreeCranes(cranes, [], asking({ mobile_crane: 1 }))).toBe(
            'Next free crane: MOB-1 all day',
        );
        // The picker offers a mobile crane where a crane is asked, not the reverse.
        expect(nextFreeCranes(cranes, [], asking({ crane: 1 }))).toBe(
            'Next free crane: CRN-1 all day · MOB-1 all day',
        );
        expect(nextFreeCranes(cranes, [], asking({ truck: 1 }))).toBeNull();
        // A job that names no type keeps the line as before.
        expect(nextFreeCranes(cranes, [], asking({ mobile_crane: 0 }))).toBe(
            'Next free crane: CRN-1 all day · MOB-1 all day',
        );
    });
});

describe('manager Do now: flagged refuels', () => {
    const flagged = (overrides: Parameters<typeof input>[0]) =>
        buildManagerDoNow(input(overrides), now).find(
            (item) => item.icon === 'anomaly',
        );

    it('counts what the server counts, not only the newest requests it sent', () => {
        expect(
            flagged({ fuelRequests: [fuel], flaggedRefuels: 7 })?.title,
        ).toBe('7 flagged refuels to review');
    });

    it('still asks for a review when the flagged refuel is older than the list', () => {
        const item = flagged({ fuelRequests: [], flaggedRefuels: 1 });

        expect(item?.title).toBe('1 flagged refuel to review');
        expect(item?.facts).toContain('Fuel logs');
    });

    it('gives each of two units its own reason, never one for both', () => {
        const other = {
            ...fuel,
            id: 21,
            asset: { id: 6, code: 'TRK-2', name: 'Truck' },
            logs: [
                {
                    id: 2,
                    is_anomaly: true,
                    anomaly_reason: 'Station mismatch',
                    recorded_at: at(13, 10),
                },
            ],
        } as unknown as FuelRequestViewModel;

        expect(flagged({ fuelRequests: [fuel] })?.facts).toBe(
            'CRN-1 · Burn rate above baseline',
        );
        expect(flagged({ fuelRequests: [fuel, other] })?.facts).toBe(
            'TRK-2: Station mismatch · CRN-1: Burn rate above baseline',
        );
        // With more than fit one line, or not all loaded, only the units.
        expect(
            flagged({ fuelRequests: [fuel, other], flaggedRefuels: 7 })?.facts,
        ).toBe('CRN-1, TRK-2');
    });

    it('says nothing when the server counts none', () => {
        expect(
            flagged({ fuelRequests: [], flaggedRefuels: 0 }),
        ).toBeUndefined();
    });
});
