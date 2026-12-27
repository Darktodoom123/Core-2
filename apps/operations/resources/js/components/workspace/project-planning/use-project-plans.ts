import { router } from '@inertiajs/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { discardDrafts, useKeptDraft } from '@/hooks/use-kept-draft';
import type {
    ProjectPhaseViewModel,
    ProjectPlanViewModel,
} from '@/types/workspace';
import type { PlanningEditor, Scale } from './planning-types';
import type { ProjectPlansProps } from './project-plans-props';
import { localValue, updateContext, usePlanningMutation } from './shared';
import { timelinePosition, timelineWindow, validDateKey } from './timeline';

export function useProjectPlans({ planning, assets }: ProjectPlansProps) {
    const initial = new URLSearchParams(
        typeof window === 'undefined' ? '' : window.location.search,
    );
    const [scale, setScale] = useState<Scale>(
        ['week', 'month', 'quarter'].includes(initial.get('scale') ?? '')
            ? (initial.get('scale') as Scale)
            : 'month',
    );
    const [closed, setClosed] = useState(new Set<number>());
    const [phaseId, setPhaseId] = useState(
        Number(initial.get('phase')) || null,
    );
    const [phaseTrigger, setPhaseTrigger] = useState<HTMLElement | null>(null);
    const [editor, keepEditor] = useKeptDraft<PlanningEditor | null>(
        'planning:editor',
        null,
    );
    const keepEditorRef = useRef(keepEditor);
    useEffect(() => {
        keepEditorRef.current = keepEditor;
    });
    /** Opens a form afresh; closing or saving it drops what was typed. */
    const setEditor = useCallback((next: PlanningEditor | null) => {
        discardDrafts('planning:');
        keepEditorRef.current(next);

        if (next === null) {
            discardDrafts('planning:');
        }
    }, []);
    const [planToDelete, setPlanToDelete] =
        useState<ProjectPlanViewModel | null>(null);
    const deleteCommand = usePlanningMutation();

    useEffect(() => {
        if (!planning.can_edit) {
            return;
        }

        const openCreate = () => setEditor({ type: 'project' });

        window.addEventListener('core2:coverage-open-create', openCreate);

        return () =>
            window.removeEventListener(
                'core2:coverage-open-create',
                openCreate,
            );
    }, [planning.can_edit, setEditor]);
    const draggedRef = useRef<{
        x: number;
        plan: number;
        phase: number;
        allocation: number;
    } | null>(null);
    const [search, setSearch] = useState(initial.get('planning_search') ?? '');
    const earliest = planning.projects.flatMap((p) =>
        p.phases.map((phase) => new Date(phase.starts_at).getTime()),
    );
    const fallback = localValue(
        new Date(earliest.length ? Math.min(...earliest) : planning.as_of),
    ).slice(0, 10);
    const [date, setDate] = useState(
        validDateKey(initial.get('timeline_start')) ?? fallback,
    );
    const { start, end, ticks } = timelineWindow(date, scale);
    const [view, setView] = useState<'timeline' | 'table'>('timeline');
    const today = timelinePosition(
        new Date(planning.as_of).getTime(),
        start,
        end,
    );
    const days = (end - start) / 86400000;
    const selectedPlan = planning.projects.find((p) =>
        p.phases.some((phase) => phase.id === phaseId),
    );
    const selectedPhase = selectedPlan?.phases.find(
        (phase) => phase.id === phaseId,
    );
    const editPlan =
        editor && 'plan' in editor
            ? planning.projects.find((p) => p.id === editor.plan)
            : undefined;
    const editPhase =
        editPlan && editor && 'phase' in editor
            ? editPlan.phases.find((p) => p.id === editor.phase)
            : undefined;
    const select = (
        plan: ProjectPlanViewModel,
        phase: ProjectPhaseViewModel,
        trigger?: HTMLElement | null,
    ) => {
        setPhaseTrigger(trigger ?? null);
        setPhaseId(phase.id);
        updateContext({
            project: String(plan.id),
            phase: String(phase.id),
            timeline_start: date,
            scale,
        });
    };
    const changeDate = (value: string) => {
        if (!value) {
            return;
        }

        setDate(value);
        updateContext({ timeline_start: value });
    };
    /** Submits the typed search on page one, or turns the page of the submitted one. */
    const navigate = (page?: number) => {
        const next = new URLSearchParams(window.location.search);

        if (page === undefined) {
            next.set('planning_search', search);
        }

        next.set('planning_page', String(page ?? 1));
        router.get(
            `/?${next}`,
            {},
            {
                preserveState: true,
                preserveScroll: true,
                only: ['projectPlanning'],
            },
        );
    };

    const requestDelete = (plan: ProjectPlanViewModel) => {
        deleteCommand.clearErrors();
        setPlanToDelete(plan);
    };

    return {
        planning,
        assets,
        initial,
        scale,
        setScale,
        closed,
        setClosed,
        phaseId,
        setPhaseId,
        phaseTrigger,
        setPhaseTrigger,
        editor,
        setEditor,
        planToDelete,
        setPlanToDelete,
        requestDelete,
        deleteCommand,
        draggedRef,
        search,
        setSearch,
        earliest,
        fallback,
        date,
        setDate,
        start,
        end,
        ticks,
        view,
        setView,
        today,
        days,
        selectedPlan,
        selectedPhase,
        editPlan,
        editPhase,
        select,
        changeDate,
        navigate,
    };
}

export type ProjectPlansState = ReturnType<typeof useProjectPlans>;
