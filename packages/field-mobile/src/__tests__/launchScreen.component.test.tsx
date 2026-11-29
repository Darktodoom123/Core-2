import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import {
    LAUNCH_TIMING,
    LAUNCH_WAIT,
    LaunchScreen,
} from '../components/launch/launch-screen';

type View = Awaited<ReturnType<typeof render>>;

const artLoads = (view: View) =>
    fireEvent(view.getByTestId('launch-art'), 'load');

/** Runs fake time forward, then one more frame for the hand-off fade. */
const tick = async (ms: number) => {
    await act(async () => {
        jest.advanceTimersByTime(ms);
    });
    await act(async () => {
        jest.advanceTimersByTime(100);
    });
};

const mockReduceMotion = (enabled: boolean) =>
    jest
        .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
        .mockResolvedValue(enabled);

describe('LaunchScreen', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('follows the story beats from the Penpot timing board', () => {
        const total = Object.values(LAUNCH_TIMING).reduce(
            (sum, ms) => sum + ms,
            0,
        );

        expect(LAUNCH_TIMING).toEqual({
            detailHold: 160,
            detailDissolve: 220,
            daylightHold: 180,
            daylightDissolve: 260,
            resolvedHold: 220,
            identityIn: 200,
            identityHold: 420,
            handoff: 200,
        });
        expect(total).toBeLessThan(2000);
    });

    it('plays the sequence, shows the wordmark and hands off to the app', async () => {
        mockReduceMotion(false);
        const onDone = jest.fn();

        const view = await render(<LaunchScreen onDone={onDone} />);
        await artLoads(view);

        expect(view.getByTestId('launch-screen').props.accessibilityLabel).toBe(
            'Starting Alibaton',
        );
        expect(view.getByText('ALIBATON')).toBeTruthy();
        expect(view.getByText('Field operations')).toBeTruthy();
        await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1), {
            timeout: 4000,
        });
    });

    it('shows the final frame without movement when reduce motion is on', async () => {
        mockReduceMotion(true);
        const onDone = jest.fn();

        const view = await render(<LaunchScreen onDone={onDone} />);
        await artLoads(view);

        expect(view.getByText('ALIBATON')).toBeTruthy();
        await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1), {
            timeout: 1500,
        });
    });

    it('waits for the artwork before playing, so the first beat is seen', async () => {
        mockReduceMotion(true);
        jest.useFakeTimers();
        const onDone = jest.fn();

        try {
            const view = await render(<LaunchScreen onDone={onDone} />);
            await act(async () => {
                jest.advanceTimersByTime(LAUNCH_TIMING.identityHold + 100);
            });
            expect(onDone).not.toHaveBeenCalled();

            await artLoads(view);
            await tick(LAUNCH_TIMING.identityHold + 100);
            expect(onDone).toHaveBeenCalledTimes(1);
        } finally {
            jest.useRealTimers();
        }
    });

    it('holds on the wordmark with a spinner until the app is ready', async () => {
        mockReduceMotion(true);
        jest.useFakeTimers();
        const onDone = jest.fn();

        try {
            const view = await render(
                <LaunchScreen isAppReady={false} onDone={onDone} />,
            );
            await artLoads(view);
            await act(async () => {
                jest.advanceTimersByTime(LAUNCH_TIMING.identityHold + 100);
            });

            expect(view.getByTestId('launch-waiting')).toBeTruthy();
            expect(onDone).not.toHaveBeenCalled();

            await view.rerender(<LaunchScreen isAppReady onDone={onDone} />);
            await act(async () => {
                jest.advanceTimersByTime(100);
            });

            expect(onDone).toHaveBeenCalledTimes(1);
        } finally {
            jest.useRealTimers();
        }
    });

    it('never covers the app for longer than the ready limit', async () => {
        mockReduceMotion(true);
        jest.useFakeTimers();
        const onDone = jest.fn();

        try {
            const view = await render(
                <LaunchScreen isAppReady={false} onDone={onDone} />,
            );
            await artLoads(view);
            await act(async () => {
                jest.advanceTimersByTime(LAUNCH_TIMING.identityHold + 100);
            });
            await tick(LAUNCH_WAIT.ready + 100);

            expect(onDone).toHaveBeenCalledTimes(1);
        } finally {
            jest.useRealTimers();
        }
    });
});
