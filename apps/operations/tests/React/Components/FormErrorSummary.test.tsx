import { fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    FormErrorSummary,
    useFormErrorFocus,
} from '@/components/ui/form-error-summary';
import type { FormErrorItem } from '@/components/ui/form-error-summary';
import { useDraftAutosave } from '@/lib/use-draft-autosave';

function ValidationHarness({ errors }: { errors: FormErrorItem[] }) {
    const [attempt, setAttempt] = useState(0);
    const summaryRef = useRef<HTMLDivElement>(null);

    useFormErrorFocus(errors, summaryRef, attempt);

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                setAttempt((n) => n + 1);
            }}
        >
            <FormErrorSummary errors={errors} summaryRef={summaryRef} />
            <label htmlFor="field-a">Field A</label>
            <input id="field-a" type="text" />
            <label htmlFor="field-b">Field B</label>
            <input id="field-b" type="text" />
            <button type="submit">Save</button>
        </form>
    );
}

function DraftHarness({
    storageKey,
    onRestoreSpy,
}: {
    storageKey: string;
    onRestoreSpy?: (draft: Record<string, unknown>) => void;
}) {
    const [formState, setFormState] = useState({
        notes: '',
        password: 'secret-value',
    });

    const { restored, clearDraft } = useDraftAutosave(storageKey, formState, {
        isDirty: formState.notes !== '',
        excludeKeys: ['password'],
        onRestore: (draft) => {
            onRestoreSpy?.(draft);
            setFormState((prev) => ({
                ...prev,
                notes: typeof draft.notes === 'string' ? draft.notes : '',
            }));
        },
    });

    return (
        <div>
            {restored && <p>Draft restored</p>}
            <input
                aria-label="Notes"
                value={formState.notes}
                onChange={(e) =>
                    setFormState((prev) => ({ ...prev, notes: e.target.value }))
                }
            />
            <button type="button" onClick={clearDraft}>
                Clear draft
            </button>
        </div>
    );
}

describe('FormErrorSummary & useDraftAutosave', () => {
    afterEach(() => {
        window.sessionStorage.clear();
    });

    it('renders nothing for 0 or 1 error and focuses the single field directly', () => {
        const single: FormErrorItem[] = [
            { fieldId: 'field-a', label: 'Field A', message: 'Required' },
        ];
        render(<ValidationHarness errors={single} />);

        expect(screen.queryByRole('alert')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        expect(screen.getByLabelText('Field A')).toHaveFocus();
    });

    it('shows focused summary and anchor links when 2 or more errors exist', () => {
        const multiple: FormErrorItem[] = [
            { fieldId: 'field-a', label: 'Field A', message: 'Missing name' },
            { fieldId: 'field-b', label: 'Field B', message: 'Invalid date' },
        ];
        render(<ValidationHarness errors={multiple} />);

        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        const summary = screen.getByRole('alert');
        expect(summary).toHaveTextContent('Fix 2 problems before continuing');
        expect(summary).toHaveFocus();

        fireEvent.click(
            screen.getByRole('link', { name: 'Field B: Invalid date' }),
        );
        expect(screen.getByLabelText('Field B')).toHaveFocus();
    });

    it('persists non-excluded drafts to sessionStorage, restores on remount, and clears safely', () => {
        const restoreSpy = vi.fn();
        const { unmount } = render(<DraftHarness storageKey="dispatch-form" />);

        fireEvent.change(screen.getByLabelText('Notes'), {
            target: { value: 'Gate 3 clearance' },
        });

        const stored = JSON.parse(
            window.sessionStorage.getItem('core2.draft.dispatch-form') ?? '{}',
        ) as Record<string, unknown>;
        expect(stored.notes).toBe('Gate 3 clearance');
        expect(stored.password).toBeUndefined();

        unmount();

        render(
            <DraftHarness
                storageKey="dispatch-form"
                onRestoreSpy={restoreSpy}
            />,
        );

        expect(screen.getByText('Draft restored')).toBeInTheDocument();
        expect(screen.getByLabelText('Notes')).toHaveValue('Gate 3 clearance');
        expect(restoreSpy).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: 'Clear draft' }));
        expect(
            window.sessionStorage.getItem('core2.draft.dispatch-form'),
        ).toBeNull();
        expect(screen.queryByText('Draft restored')).toBeNull();
    });
});
