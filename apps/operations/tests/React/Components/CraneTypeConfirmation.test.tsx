import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it } from 'vitest';
import { CraneTickList } from '@/components/personnel/crane-type-confirmation';
import { useCraneTicks } from '@/components/personnel/use-crane-ticks';
import type { CraneAsk } from '@/lib/crane-type';

const LABEL = 'I checked that this person may operate this crane';

const ask = (overrides: Partial<CraneAsk> = {}): CraneAsk => ({
    userId: 12,
    name: 'Ramon Tower',
    craneType: 'mobile_cranes',
    warning: "Ramon Tower's certificate names a tower crane.",
    ...overrides,
});

function Harness({ asks, unitIds }: { asks: CraneAsk[]; unitIds?: number[] }) {
    const ticks = useCraneTicks(asks, { unitIds, action: 'saving' });

    return (
        <>
            <CraneTickList ticks={ticks} />
            <button type="button" onClick={() => ticks.confirm()}>
                Save
            </button>
            <output>{JSON.stringify(ticks.confirmations)}</output>
        </>
    );
}

const box = () => screen.getByRole('checkbox', { name: LABEL });

describe('crane type confirmation', () => {
    it('is a labelled tick described by the warning', () => {
        render(<Harness asks={[ask()]} />);

        expect(box()).not.toBeChecked();
        expect(box()).toHaveAccessibleDescription(
            "Ramon Tower's certificate names a tower crane.",
        );
        fireEvent.click(box());
        expect(screen.getByRole('status', { hidden: true })).toHaveTextContent(
            '[{"user_id":12,"crane_type":"mobile_cranes"}]',
        );
    });

    it('says what is missing and moves focus to the first missing tick', () => {
        render(
            <Harness asks={[ask(), ask({ userId: 13, name: 'Lino Cruz' })]} />,
        );
        fireEvent.click(screen.getAllByRole('checkbox')[0]);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(screen.getByRole('alert')).toHaveTextContent(
            'Tick the crane check for Lino Cruz before saving.',
        );
        expect(screen.getAllByRole('checkbox')[1]).toHaveFocus();
        expect(screen.getAllByRole('checkbox')[1]).toHaveAttribute(
            'aria-invalid',
            'true',
        );
    });

    it('clears the tick when the person or the crane changes', () => {
        const view = render(<Harness asks={[ask()]} unitIds={[5]} />);
        fireEvent.click(box());

        view.rerender(<Harness asks={[ask()]} unitIds={[6]} />);
        expect(box()).not.toBeChecked();

        fireEvent.click(box());
        view.rerender(<Harness asks={[]} unitIds={[6]} />);
        view.rerender(<Harness asks={[ask()]} unitIds={[6]} />);
        expect(box()).not.toBeChecked();
    });

    it('shows who checked instead of a tick', () => {
        render(<Harness asks={[ask({ checkedBy: 'Maria Manager' })]} />);

        expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
        expect(screen.getByText('Checked by Maria Manager')).toBeVisible();
    });
});
