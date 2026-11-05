import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { TapNoticeBanner } from '../components/home/tap-notice-banner';
import type { FieldApiClient } from '../services/apiClient';
import { tapNoticeCopy } from '../services/notification-tap-notice';
import type { TapNotice } from '../services/notification-tap-notice';

const cancelled: TapNotice = {
    kind: 'cancelled',
    jobId: 107,
    reference: 'DSP-2026-0107',
    title: 'Steel truss installation',
};

describe('Notification tap notices (frames 94, 95, 97)', () => {
    it('words each case the way the design does', () => {
        expect(tapNoticeCopy(cancelled)).toEqual({
            title: 'Job cancelled',
            body: "Dispatch cancelled DSP-2026-0107 · Steel truss installation. It's no longer on your schedule.",
        });
        expect(
            tapNoticeCopy({ kind: 'offline', jobId: 1, reference: 'X' }),
        ).toEqual({
            title: "Can't open this job right now",
            body: "You're offline, so this job's latest details couldn't be checked.",
        });
        expect(
            tapNoticeCopy({
                kind: 'reassigned',
                jobId: 99,
                reference: 'DSP-2026-0099',
            }),
        ).toEqual({
            title: "You're no longer on this job",
            body: 'Dispatch reassigned DSP-2026-0099. Your current jobs are in Dispatch.',
        });
    });

    it('frame 94: View record opens the cancelled job record; OK dismisses', async () => {
        const fetchJobHistoryDetail = jest.fn().mockResolvedValue({
            job: { id: 107, reference: 'DSP-2026-0107', title: 'Steel truss' },
            timeline: [],
            delays: [],
            report: null,
        });
        const onDismiss = jest.fn();
        const view = await render(
            <TapNoticeBanner
                apiClient={
                    { fetchJobHistoryDetail } as unknown as FieldApiClient
                }
                notice={cancelled}
                onDismiss={onDismiss}
                onOpenDispatch={jest.fn()}
            />,
        );

        await fireEvent.press(view.getByText('View record'));
        await waitFor(() =>
            expect(fetchJobHistoryDetail).toHaveBeenCalledWith(107),
        );
        expect(view.getByTestId('job-history-detail')).toBeTruthy();

        await fireEvent.press(view.getByText('OK'));
        expect(onDismiss).toHaveBeenCalled();
    });

    it('frame 95: offline offers Open Dispatch and Try again', async () => {
        const onRetry = jest.fn();
        const onOpenDispatch = jest.fn();
        const view = await render(
            <TapNoticeBanner
                notice={{
                    kind: 'offline',
                    jobId: 1,
                    reference: 'DSP-1',
                    onRetry,
                }}
                onDismiss={jest.fn()}
                onOpenDispatch={onOpenDispatch}
            />,
        );

        await fireEvent.press(view.getByText('Try again'));
        expect(onRetry).toHaveBeenCalled();
        await fireEvent.press(view.getByText('Open Dispatch'));
        expect(onOpenDispatch).toHaveBeenCalled();
    });

    it('frame 97: reassigned offers OK and Open Dispatch', async () => {
        const view = await render(
            <TapNoticeBanner
                notice={{ kind: 'reassigned', jobId: 99, reference: 'DSP-99' }}
                onDismiss={jest.fn()}
                onOpenDispatch={jest.fn()}
            />,
        );

        expect(view.getByText('OK')).toBeTruthy();
        expect(view.getByText('Open Dispatch')).toBeTruthy();
        expect(view.queryByText('View record')).toBeNull();
    });
});
