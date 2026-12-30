import {
    Button,
    FormField,
    Input,
    InlineNotice,
    Label,
    Modal,
    Select,
} from '@/components/ui';
import { ROLE_OPTIONS } from './account-helpers';
import type { AccountManagementState } from './use-account-management';

export function CreateAccountModal({
    state,
}: {
    state: AccountManagementState;
}) {
    // React Compiler cannot compile the try/finally blocks in the account management section, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

    const {
        showCreate,
        setShowCreate,
        createFocusReturnTarget,
        createForm,
        createErrors,
        createError,
        createPending,
        createDraftRestored,
        handleCreate,
        updateCreateField,
    } = state;

    return (
        <Modal
            open={showCreate}
            onClose={() => {
                if (!createPending) {
                    setShowCreate(false);
                }
            }}
            title="Create account"
            description="Create a sign-in account for an employee. A temporary password will be shown after creation; no email invitation is sent."
            size="lg"
            returnFocusTo={createFocusReturnTarget}
        >
            <form
                id="create-account-form"
                className="space-y-4"
                onSubmit={(event) => void handleCreate(event)}
            >
                {createDraftRestored && (
                    <p className="text-xs font-medium text-ink-soft">
                        Draft restored
                    </p>
                )}
                {createError && (
                    <InlineNotice
                        tone="warning"
                        title="Account could not be created"
                        role="alert"
                    >
                        {createError}
                    </InlineNotice>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                        label="Full name"
                        required
                        error={createErrors.name}
                    >
                        <Label className="sr-only" htmlFor="new-account-name">
                            Full name
                        </Label>
                        <Input
                            id="new-account-name"
                            value={createForm.name}
                            onChange={(event) =>
                                updateCreateField('name', event.target.value)
                            }
                            autoComplete="name"
                            required
                            aria-invalid={Boolean(createErrors.name)}
                        />
                    </FormField>
                    <FormField
                        label="Username"
                        required
                        description="3–50 ASCII characters."
                        error={createErrors.username}
                    >
                        <Label
                            className="sr-only"
                            htmlFor="new-account-username"
                        >
                            Username
                        </Label>
                        <Input
                            id="new-account-username"
                            value={createForm.username}
                            onChange={(event) =>
                                updateCreateField(
                                    'username',
                                    event.target.value,
                                )
                            }
                            autoComplete="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            required
                            aria-invalid={Boolean(createErrors.username)}
                        />
                    </FormField>
                    <FormField
                        label="Email"
                        required
                        error={createErrors.email}
                    >
                        <Label className="sr-only" htmlFor="new-account-email">
                            Email
                        </Label>
                        <Input
                            id="new-account-email"
                            type="email"
                            value={createForm.email}
                            onChange={(event) =>
                                updateCreateField('email', event.target.value)
                            }
                            autoComplete="email"
                            required
                            aria-invalid={Boolean(createErrors.email)}
                        />
                    </FormField>
                    <FormField
                        label="Phone"
                        description="Optional."
                        error={createErrors.phone}
                    >
                        <Label className="sr-only" htmlFor="new-account-phone">
                            Phone
                        </Label>
                        <Input
                            id="new-account-phone"
                            type="tel"
                            value={createForm.phone}
                            onChange={(event) =>
                                updateCreateField('phone', event.target.value)
                            }
                            autoComplete="tel"
                            aria-invalid={Boolean(createErrors.phone)}
                        />
                    </FormField>
                    <FormField
                        label="Account role"
                        required
                        description="Choose System Administrator, Operations Manager, or Operator."
                        error={createErrors.role}
                        className="sm:col-span-2"
                    >
                        <Label className="sr-only" htmlFor="new-account-role">
                            Account role
                        </Label>
                        <Select
                            id="new-account-role"
                            value={createForm.role}
                            onChange={(event) =>
                                updateCreateField('role', event.target.value)
                            }
                            required
                            aria-invalid={Boolean(createErrors.role)}
                        >
                            <option value="">Choose a role</option>
                            {ROLE_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                    {option.label}
                                </option>
                            ))}
                        </Select>
                    </FormField>
                </div>
                <div className="flex justify-end gap-2 border-t border-line pt-4">
                    <Button
                        variant="secondary"
                        disabled={createPending}
                        onClick={() => setShowCreate(false)}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="primary"
                        type="submit"
                        form="create-account-form"
                        disabled={createPending}
                    >
                        {createPending ? 'Creating account…' : 'Create account'}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
