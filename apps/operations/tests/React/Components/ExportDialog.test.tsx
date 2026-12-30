import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
    ExportDialog,
    ExportQueuedBanner,
} from '@/components/ui/export-dialog';

function ExportHarness({
    requireDateRange = true,
    rateLimitSeconds = 0,
    onSubmit = vi.fn(),
}: {
    requireDateRange?: boolean;
    rateLimitSeconds?: number;
    onSubmit?: () => void;
}) {
    const [format, setFormat] = useState<'csv' | 'pdf'>('csv');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');

    return (
        <ExportDialog
            open
            onClose={vi.fn()}
            title="Export completion records"
            selectedFormat={format}
            onFormatChange={setFormat}
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            requireDateRange={requireDateRange}
            prefilledFilters={['Status: Completed']}
            summaryTitle="Export scope"
            summaryItems={['Matching completion records']}
            rateLimitSeconds={rateLimitSeconds}
            onSubmit={onSubmit}
        />
    );
}

describe('ExportDialog & ExportQueuedBanner', () => {
    it('renders F32 fields, filter chips, 7-day note, and validates required date range with X5 summary', () => {
        const onSubmit = vi.fn();

        render(<ExportHarness onSubmit={onSubmit} />);

        expect(
            screen.getByRole('dialog', { name: 'Export completion records' }),
        ).toBeInTheDocument();
        expect(screen.getByText('Status: Completed')).toBeInTheDocument();
        expect(screen.getByText('Export scope')).not.toHaveClass(
            'uppercase',
            'tracking-wide',
        );
        expect(
            screen.getByText(
                'Download within 24 hours. Files are deleted after 7 days.',
            ),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Queue export' }));

        const summary = screen.getByRole('alert', {
            name: 'Fix 2 problems before continuing',
        });
        expect(summary).toHaveFocus();
        expect(onSubmit).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText(/^From/), {
            target: { value: '2026-11-01' },
        });
        fireEvent.change(screen.getByLabelText(/^To/), {
            target: { value: '2026-11-10' },
        });
        fireEvent.click(screen.getByRole('radio', { name: 'PDF' }));
        fireEvent.click(screen.getByRole('button', { name: 'Queue export' }));

        expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    it('locks submission with countdown when rate-limited (429)', () => {
        const onSubmit = vi.fn();

        render(<ExportHarness rateLimitSeconds={12} onSubmit={onSubmit} />);

        const waitBtn = screen.getByRole('button', { name: 'Wait 12 s' });
        expect(waitBtn).toHaveAttribute('aria-disabled', 'true');
        expect(
            screen.getByText(/Wait 12 s before starting another export/i),
        ).toBeInTheDocument();

        fireEvent.click(waitBtn);
        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('renders X4 ExportQueuedBanner linking to Recent exports', () => {
        const onDismiss = vi.fn();

        render(
            <ExportQueuedBanner
                recentExportsHref="/?view=reports"
                onDismiss={onDismiss}
            />,
        );

        const banner = screen.getByRole('status');
        expect(banner).toHaveTextContent('Export queued');
        expect(banner).toHaveTextContent(
            'It appears in Notifications and Recent exports.',
        );
        expect(
            screen.getByRole('link', { name: 'Recent exports' }),
        ).toHaveAttribute('href', '/?view=reports');

        fireEvent.click(
            screen.getByRole('button', { name: 'Dismiss export notice' }),
        );
        expect(onDismiss).toHaveBeenCalledTimes(1);
    });
});
