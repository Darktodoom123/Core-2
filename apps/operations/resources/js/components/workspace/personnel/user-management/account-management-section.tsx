import { cn } from '@/lib/utils';
import { AccountActionDialogs } from './account-action-dialogs';
import { AccountDetailPanel } from './account-detail-panel';
import { AccountDirectoryPanel } from './account-directory-panel';
import type { AccountManagementSectionProps } from './account-types';
import { CreateAccountModal } from './create-account-modal';
import { useAccountManagement } from './use-account-management';

export function AccountManagementSection(props: AccountManagementSectionProps) {
    // React Compiler cannot compile the try/finally blocks in the account management section, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

    const state = useAccountManagement(props);
    const { selectedAccount } = state;

    return (
        <>
            <div
                className={cn(
                    'grid items-start gap-4',
                    selectedAccount && 'xl:grid-cols-[minmax(0,1fr)_27rem]',
                )}
                data-testid="account-management"
            >
                <AccountDirectoryPanel state={state} />

                <AccountDetailPanel state={state} />
            </div>

            <CreateAccountModal state={state} />

            <AccountActionDialogs state={state} />
        </>
    );
}
