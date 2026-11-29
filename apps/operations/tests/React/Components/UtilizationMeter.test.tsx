import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UtilizationMeter } from '@/components/ui/utilization-meter';

describe('UtilizationMeter', () => {
    it('renders accessible role=meter with non-gold fill and X10 caption', () => {
        render(
            <UtilizationMeter
                percent={62.5}
                utilizedMinutes={300}
                scheduledMinutes={480}
                periodLabel="2026-09-21 to 2026-09-27"
            />,
        );

        const meter = screen.getByRole('meter', {
            name: 'Weekly asset utilization',
        });
        expect(meter).toHaveAttribute('aria-valuemin', '0');
        expect(meter).toHaveAttribute('aria-valuemax', '100');
        expect(meter).toHaveAttribute('aria-valuenow', '62.5');
        expect(meter).toHaveAttribute('aria-valuetext', '62.5%');

        const fill = meter.firstElementChild as HTMLElement;
        expect(fill.className).toContain('bg-info');
        expect(fill.className).not.toContain('bg-brand');
        expect(fill).toHaveStyle({ width: '62.5%' });

        expect(
            screen.getByText(
                'in-use minutes of scheduled minutes, this week Mon–Sun Manila',
            ),
        ).toBeInTheDocument();
        expect(
            screen.getByText(
                /5h 00m in use of 8h 00m assigned · 2026-09-21 to 2026-09-27/,
            ),
        ).toBeInTheDocument();
    });

    it('renders Capped at 100% badge and clamps bar width at 100', () => {
        render(
            <UtilizationMeter
                percent={100}
                utilizedMinutes={600}
                scheduledMinutes={480}
                capped
                cappedExplanation="Recorded use is longer than assigned time, so it is shown as 100%."
            />,
        );

        expect(screen.getByText('Capped at 100%')).toBeInTheDocument();
        const meter = screen.getByRole('meter');
        expect(meter).toHaveAttribute('aria-valuenow', '100');
        expect(meter).toHaveAttribute(
            'aria-valuetext',
            '100% (Capped at 100%)',
        );
        expect(
            screen.getByText(
                'Recorded use is longer than assigned time, so it is shown as 100%.',
            ),
        ).toBeInTheDocument();
    });

    it('renders No scheduled time without a meter when percent is null', () => {
        render(
            <UtilizationMeter
                percent={null}
                utilizedMinutes={0}
                scheduledMinutes={0}
                emptyExplanation="This asset has no assigned time in the week so far."
            />,
        );

        expect(screen.getByText('No scheduled time')).toBeInTheDocument();
        expect(screen.queryByRole('meter')).toBeNull();
        expect(
            screen.getByText(
                'This asset has no assigned time in the week so far.',
            ),
        ).toBeInTheDocument();
    });
});
