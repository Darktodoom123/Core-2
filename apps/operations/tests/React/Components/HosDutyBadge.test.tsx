import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { HosDutyBadge } from '@/components/workspace/fleet/hos-duty-badge';
import type { AssetViewModel } from '@/types/workspace';

it('shows the hours the 10 h limit counts, not the length of the shift', () => {
    render(
        <HosDutyBadge
            hos={
                {
                    duty_status: 'operating',
                    duty_status_label: 'Operating',
                    hours_elapsed: 10.2,
                    limit_counter_minutes: 583,
                    dole_warning: true,
                    fatigue_status: 'warning',
                } as NonNullable<AssetViewModel['hos']>
            }
        />,
    );

    expect(screen.getByText('9.7 hrs')).toBeInTheDocument();
    expect(screen.queryByText('10.2 hrs')).not.toBeInTheDocument();
});
