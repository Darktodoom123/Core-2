import { fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { describe, expect, it } from 'vitest';
import {
    FormErrorSummary,
    useFormErrorFocus,
} from '@/components/ui/form-error-summary';
import type { FormErrorItem } from '@/components/ui/form-error-summary';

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

describe('FormErrorSummary', () => {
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
});
