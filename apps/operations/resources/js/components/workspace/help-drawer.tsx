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
    assign: 'Pick an eligible operator and asset for each slot. Locked rows say why they cannot be assigned. Hours are shown for planning; the field app enforces the 10 h cap.',
    assets: 'All, Vehicles and Cranes & equipment list the same fleet. Select an asset to see its permits, inspections and work orders.',
    fuel: 'Review each fuel request, then approve or reject it with a reason. Verified requests move to the fuel log.',
    reports:
        'Each tab is one report for the selected week. Export… creates a file you can download from Exports.',
    sos: 'The active incident is at the top. Acknowledge it first, then follow the steps in What to do now.',
    users: 'Accounts, credentials and SOS contacts are managed here. Changes are recorded in the audit trail.',
    account: 'Your profile, password, two-step sign-in and trusted devices.',
};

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
    const pageHelp = (section && PAGE_HELP[section]) ?? null;

    return (
        <Drawer
            open={open}
            onClose={onClose}
            aria-labelledby={headingId}
            returnFocusTo={returnFocusTo}
        >
            <div className="flex items-start justify-between border-b border-[#e6ecf2] px-6 pt-6 pb-[18px]">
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
                    className="-mt-1 -mr-3 flex h-9 w-9 items-center justify-center rounded-lg text-ink-soft hover:bg-surface-subtle hover:text-ink"
                >
                    <X className="h-[18px] w-[18px]" aria-hidden="true" />
                </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 pt-5 pb-6">
                {pageHelp && (
                    <section className="mb-[53px]">
                        <h3 className="text-xs font-bold text-ink-soft">
                            On this page
                        </h3>
                        <p className="mt-[9px] text-sm leading-[17px] text-ink">
                            {pageHelp}
                        </p>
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
                                    <kbd className="inline-flex h-[26px] w-16 items-center rounded-lg border border-[#cbd5e1] bg-[#f1f5f9] px-2.5 font-sans text-xs font-semibold text-ink">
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
