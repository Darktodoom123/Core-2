import { ProjectPlansBoard } from './project-plans-board';
import { ProjectPlansEditors } from './project-plans-editors';
import { ProjectPlansFooter } from './project-plans-footer';
import { ProjectPlansHeader } from './project-plans-header';
import type { ProjectPlansProps } from './project-plans-props';
import { ProjectPlansToolbar } from './project-plans-toolbar';
import { useProjectPlans } from './use-project-plans';

export type { ProjectPlansProps } from './project-plans-props';

export function ProjectPlans(props: ProjectPlansProps) {
    const state = useProjectPlans(props);

    return (
        <div className="min-h-[calc(100vh-9rem)] bg-surface-subtle/50">
            <ProjectPlansHeader state={state} />
            <div className="p-4 lg:p-7">
                <ProjectPlansToolbar state={state} />
                <ProjectPlansBoard state={state} />
                <ProjectPlansFooter state={state} />
            </div>
            <ProjectPlansEditors state={state} />
        </div>
    );
}
