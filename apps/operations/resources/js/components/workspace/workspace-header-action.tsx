import type { LucideIcon } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { Button } from '@/components/ui';
import type { Readiness } from '@/lib/section-readiness';
import { cn } from '@/lib/utils';

/** The longest label a phone has room for beside the section title. */
const PHONE_LABEL_LENGTH = 12;

export interface WorkspacePrimaryAction {
    id?: string;
    label: string;
    icon?: LucideIcon;
    variant?: 'primary' | 'secondary';
    ariaExpanded?: boolean;
    ariaControls?: string;
    onClick: () => void;
    /** Given when the button acts on a section that loads after the header. */
    readiness?: Readiness;
}

const ALWAYS_READY: Readiness = {
    subscribe: () => () => undefined,
    isReady: () => true,
};

/** The page's one main button, in the header. */
export function WorkspaceHeaderAction({
    action,
    isQuiet,
    isBesideBackLink,
}: {
    action: WorkspacePrimaryAction;
    /** An open detail panel owns the gold action. */
    isQuiet: boolean;
    isBesideBackLink: boolean;
}) {
    const { icon: Icon, label, readiness = ALWAYS_READY } = action;
    const isReady = useSyncExternalStore(
        readiness.subscribe,
        readiness.isReady,
        readiness.isReady,
    );
    const isShownOnPhone =
        !isBesideBackLink && label.length <= PHONE_LABEL_LENGTH;

    return (
        <Button
            id={action.id}
            variant={action.variant ?? (isQuiet ? 'secondary' : 'primary')}
            size="lg"
            onClick={action.onClick}
            locked={!isReady}
            aria-expanded={action.ariaExpanded}
            aria-controls={action.ariaControls}
            title={isReady ? label : `${label}: still loading`}
            className={cn(
                'min-w-11 gap-2 px-4',
                isShownOnPhone && 'max-sm:px-2.5',
            )}
        >
            {Icon && (
                <Icon
                    className={cn(
                        'h-4 w-4',
                        isShownOnPhone && 'max-sm:min-[385px]:hidden',
                    )}
                    aria-hidden="true"
                />
            )}
            <span
                className={cn(
                    'sr-only sm:not-sr-only',
                    isShownOnPhone && 'min-[385px]:not-sr-only',
                )}
            >
                {label}
            </span>
            {!isReady && <span className="sr-only">, still loading</span>}
        </Button>
    );
}
