import { cleanup, render, within } from '@testing-library/react-native/pure';
import '@testing-library/react-native/matchers';
import React from 'react';
import { CommandConflictBanner } from '../components/panels/CommandConflictBanner';
import type { OutboxCommand } from '../types/index';

const conflict = {
    id: 'cmd-1',
    actorId: 1,
    type: 'transition_status',
    jobId: 104,
    payload: { status: 'en_route' },
    payloadHash: 'hash',
    state: 'conflict',
    attempts: 1,
    createdAt: '2026-10-20T06:41:00Z',
    expectedVersion: 3,
    error: {
        message: 'Version conflict',
        retryable: false,
        currentVersion: 4,
        serverSnapshot: {
            reference: 'DSP-2026-0104',
            title: 'Steel truss installation',
            status: { value: 'dispatched', label: 'Dispatched' },
        },
    },
} as unknown as OutboxCommand;

describe('CommandConflictBanner', () => {
    afterEach(async () => {
        await cleanup();
    });

    it('explains the conflict without version numbers or internal action names', async () => {
        const view = await render(
            <CommandConflictBanner
                conflictedCommands={[conflict]}
                onAcceptServerState={jest.fn()}
                onRetryNewVersion={jest.fn()}
            />,
        );

        expect(view.getByText('Dispatch changed this job')).toBeTruthy();
        expect(
            view.getByText('DSP-2026-0104 · Steel truss installation'),
        ).toBeTruthy();
        expect(view.getByText('Your update')).toBeTruthy();
        expect(
            view.getByText('Status change to en route · saved on this phone'),
        ).toBeTruthy();
        expect(view.getByText('Dispatch now shows')).toBeTruthy();
        expect(view.getByText('Their latest version of the job')).toBeTruthy();
        expect(
            within(view.getByTestId('conflict-server-status-cmd-1')).getByText(
                'Dispatched',
            ),
        ).toBeTruthy();
        expect(
            view.getByText(
                "Using dispatch's version drops your saved update. Trying yours again sends it against dispatch's latest version.",
            ),
        ).toBeTruthy();
        expect(view.getByText('Choose one for DSP-2026-0104')).toBeTruthy();
        expect(view.getByText("Use dispatch's version")).toBeTruthy();
        expect(view.getByText('Try mine again')).toBeTruthy();
        expect(
            view.queryByText(
                /v3|v4|Submitted version|transition_status|transition status/,
            ),
        ).toBeNull();
    });
});
