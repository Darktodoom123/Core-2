import { render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import {
    LAUNCH_TIMING,
    LaunchScreen,
} from '../components/launch/launch-screen';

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

        expect(view.getByText('ALIBATON')).toBeTruthy();
        await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1), {
            timeout: 1500,
        });
    });
});
