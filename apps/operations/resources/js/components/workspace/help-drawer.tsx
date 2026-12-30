import { X } from 'lucide-react';
import { useId } from 'react';
import { Drawer } from '@/components/ui/drawer';
import type { WorkspaceSection } from '@/types/workspace';

/** "On this page" text per section (v3 board H01 defines Today's). */
const PAGE_HELP: Partial<Record<WorkspaceSection | 'account', string>> = {
    overview:
        'The card at the top is the next decision that needs you. Do its gold action, or Skip to see the next one. Everything else waiting is listed under Also waiting.',
    dispatch:
        'Each row is one dispatch. Select a row to see its crew, equipment and blockers in the panel. A dispatch can be activated only when every blocker is cleared.',
    assign: 'Pick an eligible operator and asset for each slot. Locked rows say why they cannot be assigned. Hours are shown for planning; operating and driving stop automatically at the 10 h DOLE-OSHC shift limit.',
    assets: 'All, Vehicles and Cranes & equipment list the same fleet. Select an asset to see its permits, inspections and work orders.',
    fuel: 'Review each fuel request, then approve or reject it with a reason. Approved requests still need Release fuel; released requests move to the fuel log once the refuel is recorded.',
    reports:
        'Each tab is one report for the selected week. Export… creates a file you can download from Exports.',
    sos: 'The active incident is at the top. Acknowledge it first, then follow the steps in What to do now.',
    archive:
        'Archived dispatches are completed or cancelled records moved out of the active desk. Select a row to inspect details or restore it with a reason.',
    users: 'Accounts, credentials and SOS contacts are managed here. Changes are recorded in the audit trail.',
    'gpt-recommendations':
        'Review AI advice telemetry, pending suggestions and 90-day history, or pause AI advice. Suggestions are never applied automatically.',
    audit: 'Inspect recorded system activity, compare before and after changes, filter by request ID or queue audit exports.',
    notifications:
        'Filter safety, dispatch, fuel and system alerts by category. Active SOS emergencies remain pinned in the red bar at the top.',
    account: 'Your profile, password, two-step sign-in and trusted devices.',
};

/** What happens to a dispatch, from draft to the field. */
const DISPATCH_STEPS: ReadonlyArray<[string, string]> = [
    [
        'Save a draft',
        'A draft can be saved incomplete. Nothing reaches the field yet.',
    ],
    [
        'Assign crew and equipment',
        'Licences, permits and double bookings are checked as you pick.',
    ],
    [
        'Activate',
        'Everything is checked again, then the crew is notified on their phones.',
    ],
    [
        'Crew accepts',
        'If someone declines, the job is marked Crew declined so you can replace them.',
    ],
];

const FALLBACK_PAGE_HELP =
    'Use the sidebar or Ctrl K to open an authorized workspace screen. Ask a System Administrator if you need access to this page.';

const SHORTCUTS: ReadonlyArray<[string, string]> = [
    ['Ctrl K', 'Search or jump to any screen'],
    ['Alt S', 'Go to the active SOS'],
    ['Esc', 'Close a panel or dialog'],
    ['Tab', 'Move between actions'],
];

interface HelpDrawerProps {
    open: boolean;
    onClose: () => void;
    pageTitle: string;
    section: WorkspaceSection | 'account' | null;
    returnFocusTo?: HTMLElement | null;
}

export function HelpDrawer({
    open,
    onClose,
    pageTitle,
    section,
    returnFocusTo,
}: HelpDrawerProps) {
    const headingId = useId();
    const pageHelp = (section && PAGE_HELP[section]) ?? FALLBACK_PAGE_HELP;

    return (
        <Drawer
            open={open}
            onClose={onClose}
            aria-labelledby={headingId}
            returnFocusTo={returnFocusTo}
            className="max-md:w-full"
        >
            <div className="flex items-start justify-between border-b border-line px-6 pt-6 pb-[18px]">
                <div>
                    <h2
                        id={headingId}
                        className="text-[22px] leading-[27px] font-bold text-ink"
                    >
                        Help
                    </h2>
                    <p className="mt-[7px] text-sm leading-[17px] text-ink-soft">
                        {pageTitle}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close help"
                    className="-mt-1 -mr-3 flex h-9 w-9 items-center justify-center rounded-lg text-ink-soft hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 max-md:min-w-11 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
                >
                    <X className="h-[18px] w-[18px]" aria-hidden="true" />
                </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 pt-5 pb-6">
                {pageHelp && (
                    <section className="mb-7">
                        <h3 className="text-xs font-bold text-ink-soft">
                            On this page
                        </h3>
                        <p className="mt-[9px] text-sm leading-[17px] text-ink">
                            {pageHelp}
                        </p>
                    </section>
                )}

                {section === 'dispatch' && (
                    <section className="mb-7">
                        <h3 className="text-xs font-bold text-ink-soft">
                            How dispatches progress
                        </h3>
                        <ol className="mt-[9px] list-decimal space-y-2.5 pl-5 text-sm leading-5 text-ink">
                            {DISPATCH_STEPS.map(([title, detail]) => (
                                <li key={title}>
                                    <span className="font-semibold">
                                        {title}
                                    </span>
                                    <span className="block text-ink-soft">
                                        {detail}
                                    </span>
                                </li>
                            ))}
                        </ol>
                    </section>
                )}

                <section>
                    <h3 className="text-xs font-bold text-ink-soft">
                        Keyboard
                    </h3>
                    <dl className="mt-[11px] space-y-2.5">
                        {SHORTCUTS.map(([keys, description]) => (
                            <div
                                key={keys}
                                className="flex h-[26px] items-center gap-4"
                            >
                                <dt className="flex w-16 shrink-0">
                                    <kbd className="inline-flex h-[26px] w-16 items-center rounded-lg border border-line-strong bg-surface-subtle px-2.5 font-sans text-xs font-semibold text-ink">
                                        {keys}
                                    </kbd>
                                </dt>
                                <dd className="text-sm leading-[17px] text-ink">
                                    {description}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </section>

                <section className="mt-7">
                    <h3 className="text-xs font-bold text-ink-soft">
                        In an emergency
                    </h3>
                    <p className="mt-[9px] text-sm leading-[17px] text-ink">
                        The red bar at the top always shows the active SOS. Open
                        SOS takes you to it from any screen, even while a dialog
                        is open.
                    </p>
                </section>

                <section className="mt-[37px]">
                    <h3 className="text-xs font-bold text-ink-soft">
                        Need more help?
                    </h3>
                    <p className="mt-[9px] text-sm leading-[17px] text-ink">
                        Ask your System Administrator. They manage accounts,
                        credentials and SOS contacts.
                    </p>
                </section>
            </div>
        </Drawer>
    );
}
