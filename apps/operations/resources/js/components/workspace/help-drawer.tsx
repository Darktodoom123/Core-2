import { X } from 'lucide-react';
import { useId } from 'react';
import { Drawer } from '@/components/ui/drawer';
import type { WorkspaceSection } from '@/types/workspace';

/** "On this page" text per section. A new section cannot ship without one. */
const PAGE_HELP: Record<WorkspaceSection | 'account', string> = {
    overview:
        'What needs you is at the top, most urgent first. Use the button on an item to act on it. On a manager’s Today, Skip shows the next decision and Also waiting lists the rest.',
    dispatch:
        'Each row is one dispatch. Select a row to see its crew, equipment and blockers. A dispatch can be activated only when every blocker is cleared.',
    assign: 'Operators shows who can work on the chosen day and why someone is blocked. Coverage plans holds project shifts, and Fleet availability shows free units. Operating and driving stop automatically at the 10 h DOLE-OSHC shift limit.',
    assets: 'All, Vehicles and Cranes & equipment show the same fleet as a list, a map or history. Select a unit to see where it is, its permits, inspections and work orders. A locked unit shows the steps back to service.',
    tracking:
        'The map shows the last position reported by crews and units. Positions are hidden while live tracking is offline, and are deleted after 30 days.',
    approvals:
        'Dispatch changes waiting for a decision. Read what changes, give a reason, then approve or reject. You can withdraw a request you made while it is still pending.',
    fuel: 'A request goes Submitted, Forwarded, Approved, Released, then Logged. Approve & release does the review in one step when your role allows all of it; otherwise someone else presses Release fuel. Rejecting needs a reason. Flagged refuels wait under Review flagged refuels.',
    reports:
        'Pick a period once: this or last week, this or last month, or your own dates. Overview sums up every report for it. Export report creates a file that waits under Generated files.',
    sos: 'The active incident is at the top. Acknowledge it first, then follow the steps in What to do now.',
    archive:
        'Dispatches taken off the active list. Open one to see why it was archived, or to restore it with a reason.',
    users: 'Add a person with Create account on the Accounts tab. Personnel credentials lists licences and certificates, problems first. SOS contacts sets who is called. Changes are recorded in the audit trail.',
    'gpt-recommendations':
        'Pause AI advice stops new requests until someone resumes it. Suggestions waiting for a decision come first; usage, cost and past decisions open below. Nothing is applied until an Operations Manager accepts it.',
    audit: 'Newest first. To see who changed a dispatch, search its reference, then narrow by person or date. A request ID can be searched too. Details shows what was there before and after.',
    notifications:
        'Filter safety, dispatch, fuel and system notices by category. Open goes to the record a notice is about. An active SOS stays in the red bar at the top.',
    account:
        'Profile holds your details, Security your password and two-step sign-in, and Sign-in Activity the browsers and phones signed in to your account.',
};

/** One job's own page, which shares the Dispatch section with the list. */
const JOB_HELP =
    'The top of the page says what to do next. Assign crew & equipment picks who and what work the job. Readiness lists what is still missing or blocked, and Activate dispatch checks it all again before the crew is notified. Timeline & audit lists what was recorded, oldest first. To cancel, open More dispatch actions (⋯) and choose Cancel dispatch….';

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
    page?: 'job';
    returnFocusTo?: HTMLElement | null;
}

export function HelpDrawer({
    open,
    onClose,
    pageTitle,
    section,
    page,
    returnFocusTo,
}: HelpDrawerProps) {
    const headingId = useId();
    const pageHelp =
        page === 'job'
            ? JOB_HELP
            : ((section && PAGE_HELP[section]) ?? FALLBACK_PAGE_HELP);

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
