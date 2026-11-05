import { fireEvent, render, within } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';
import { OutboxStatusSheet } from '../components/sheets/OutboxStatusSheet';
import { lightThemeColors as theme } from '../theme/tokens';
import type { OutboxCommand } from '../types/index';

const base = {
    actorId: 1,
    payloadHash: 'hash',
    createdAt: '2026-10-20T06:41:00Z',
    updatedAt: '2026-10-20T06:42:00Z',
    attempts: 1,
};

const conflict = {
    ...base,
    id: 'cmd-conflict',
    type: 'transition_status',
    jobId: 104,
    payload: { job_id: 104, status: 'en_route' },
    state: 'conflict',
    expectedVersion: 4,
    error: {
        code: 'VERSION_CONFLICT',
        message: 'Version conflict',
        retryable: false,
        currentVersion: 5,
        serverSnapshot: {
            reference: 'DSP-2026-0104',
            status: { value: 'dispatched', label: 'Dispatched' },
        },
    },
} as unknown as OutboxCommand;

const waiting = {
    ...base,
    id: 'cmd-waiting',
    type: 'submit_job_report',
    jobId: 5,
    payload: { work_summary: 'Done' },
    attempts: 0,
    state: 'queued',
} as OutboxCommand;

const flat = (node: { props: { style?: unknown } }) => {
    const raw = node.props.style;

    return StyleSheet.flatten(
        (typeof raw === 'function' ? raw({ pressed: false }) : raw) as never,
    ) as Record<string, unknown>;
};

const renderSheet = (commands: OutboxCommand[], isOnline: boolean | null) =>
    render(
        <OutboxStatusSheet
            commands={commands}
            isOnline={isOnline}
            onAcceptServerState={jest.fn()}
            onClose={jest.fn()}
            onDiscardCommand={jest.fn()}
            onRetryCommand={jest.fn()}
            onRetryNewVersion={jest.fn()}
            onSyncNow={jest.fn()}
            userName="BJ Bello"
            userRole="Crane operator"
            visible
        />,
    );

describe('Saved actions, UX v2 (frames 12, 43, 44, 73, 88)', () => {
    it('frame 12: sentence-case sections, counts on the tabs and plain conflict choices', async () => {
        const view = await renderSheet([conflict, waiting], true);

        expect(view.getByText('BJ Bello · Crane operator')).toBeTruthy();
        expect(
            view.getByText('1 saved action needs conflict review.'),
        ).toBeTruthy();
        expect(view.getByTestId('outbox-filter-all')).toHaveTextContent(
            'All 2',
        );
        expect(view.getByText('Needs attention')).toBeTruthy();
        expect(view.getByText('Waiting and sending')).toBeTruthy();

        const item = within(view.getByTestId('outbox-item-cmd-conflict'));
        expect(
            item.getByText(
                'Central dispatch updated this job (DSP-2026-0104 — Dispatched). Review it before you go on.',
            ),
        ).toBeTruthy();
        expect(item.getByText(/^Created .* · 1 attempt$/)).toBeTruthy();
        expect(item.getByText('Try mine again (v5)')).toBeTruthy();
        expect(item.getByText("Use dispatch's version")).toBeTruthy();
        // The attention tone sits on the row's icon, not a coloured border.
        expect(
            flat(view.getByTestId('outbox-item-icon-cmd-conflict'))
                .backgroundColor,
        ).toBe(theme.warningOrangeLight);

        // The one main action is pinned under the list.
        const bar = within(view.getByTestId('outbox-action-bar'));
        expect(bar.getByTestId('sheet-sync-now-btn')).toBeTruthy();
        expect(flat(view.getByTestId('sheet-sync-now-btn')).minHeight).toBe(56);
    });

    it('frame 43: offline, it says nothing has reached the office yet', async () => {
        const view = await renderSheet([waiting], false);

        expect(
            view.getByText('Offline — actions stay on this phone'),
        ).toBeTruthy();
        expect(
            view.getByText('1 action saved on this phone. Reconnect to send.'),
        ).toBeTruthy();
        expect(
            view.getByText('Saved on this phone — sends when online'),
        ).toBeTruthy();
        expect(
            view.getByText(
                'Nothing here has reached the office yet. It sends on its own once the phone has signal.',
            ),
        ).toBeTruthy();
    });

    it('frame 44: asks before discarding, in plain words', async () => {
        const view = await renderSheet([conflict], true);

        await fireEvent.press(view.getByTestId('outbox-discard-cmd-conflict'));

        expect(view.getByText('Discard this saved action?')).toBeTruthy();
        expect(
            view.getByText(
                /and the data saved with it are deleted from this phone\. This cannot be undone\.$/,
            ),
        ).toBeTruthy();
        expect(view.getByText('Keep action')).toBeTruthy();
    });

    it('frame 73: with nothing saved, says sync is automatic', async () => {
        const view = await renderSheet([], true);

        expect(
            view.getByText(
                'Actions sync automatically when there is a connection.',
            ),
        ).toBeTruthy();
        expect(view.getByText('Nothing waiting to send')).toBeTruthy();
    });
});
