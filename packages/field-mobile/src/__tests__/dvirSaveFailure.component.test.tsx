import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { Alert } from 'react-native';
import { DvirScreen } from '../screens/DvirScreen';
import { durableAttachmentStorage } from '../services/durableAttachmentStorage';
import type { OutboxCommandState } from '../types/index';
import { remarksInput } from './dvir-more-details';
import { takeWalkaroundPhotos } from './dvir-test-photos';

type ScreenProps = React.ComponentProps<typeof DvirScreen>;

const SAVED = 'Saved · Back to home';
const ON_PHONE = /Saved on this phone/;

/** An outbox holding one inspection, whose sync ends in the given state. */
const outbox = (state: OutboxCommandState = 'queued') => {
    let current: OutboxCommandState = 'queued';
    const listeners = new Set<(commands: unknown[]) => void>();
    const moveTo = (next: OutboxCommandState) => {
        current = next;
        listeners.forEach((listener) =>
            listener([{ id: 'cmd-1', state: current }]),
        );
    };

    return {
        enqueueSubmitDvir: jest.fn().mockResolvedValue({ id: 'cmd-1' }),
        getCommand: jest.fn(() => ({ id: 'cmd-1', state: current })),
        moveTo,
        processQueue: jest.fn(async () => moveTo(state)),
        subscribe: jest.fn((listener: (commands: unknown[]) => void) => {
            listeners.add(listener);

            return () => listeners.delete(listener);
        }),
    };
};

const twoUnits = [501, 502].map((id) => ({
    id,
    operational_asset_id: id,
    asset_code: `CRN-${id}`,
    asset_name: `Crane ${id}`,
    asset_kind: 'mobile_crane',
}));

const callbacks = () => ({
    onDefectLockout: jest.fn(),
    onPreTripPassed: jest.fn(),
    onPreTripPending: jest.fn(),
    onSaveInspectionRecord: jest.fn(),
});

const renderReady = async (props: Partial<ScreenProps>, unsafe = false) => {
    const view = await render(
        <DvirScreen
            assetCode="CRN-501"
            assetKind="crane"
            initialMode="pre_trip"
            inspectorName="BJ Bello"
            {...props}
        />,
    );

    if (unsafe) {
        await fireEvent.press(view.getByTestId('safety-status-unsafe'));
        await fireEvent.changeText(
            await remarksInput(view),
            'Hoist brake slipping under load.',
        );
    }

    await fireEvent.changeText(view.getByTestId('input-engine-hours'), '1855');
    await fireEvent.press(view.getByTestId('dvir-attestation'));

    return view;
};

const submit = (view: Awaited<ReturnType<typeof renderReady>>) =>
    fireEvent.press(view.getByTestId('complete-dvir-button'));

describe('DVIR when the inspection cannot be stored', () => {
    jest.setTimeout(20000);

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it.each([
        ['a clean pre-trip', false],
        ['a pre-trip with a defect', true],
    ])(
        'never calls %s saved when the outbox refuses it',
        async (_n, unsafe) => {
            const commandOutbox = outbox();
            commandOutbox.enqueueSubmitDvir.mockRejectedValueOnce(
                new Error('disk full'),
            );
            const calls = callbacks();
            const view = await renderReady(
                { commandOutbox: commandOutbox as never, ...calls },
                unsafe,
            );

            await submit(view);

            expect(view.queryByText(SAVED)).toBeNull();
            expect(view.queryByText(ON_PHONE)).toBeNull();
            expect(view.getByTestId('dvir-save-error')).toHaveTextContent(
                /was not saved or sent/,
            );
            expect(
                view.queryByTestId('pre-trip-defect-fallback-modal'),
            ).toBeNull();
            expect(view.getByLabelText('Inspection history (0)')).toBeTruthy();

            // Nothing downstream may act on an inspection that does not exist.
            for (const callback of Object.values(calls)) {
                expect(callback).not.toHaveBeenCalled();
            }

            // Everything entered is still there, so submitting again works.
            await submit(view);
            expect(commandOutbox.enqueueSubmitDvir).toHaveBeenCalledTimes(2);
            expect(view.queryByTestId('dvir-save-error')).toBeNull();
            expect(calls.onSaveInspectionRecord).toHaveBeenCalledTimes(1);
            expect(calls.onDefectLockout).toHaveBeenCalledTimes(unsafe ? 1 : 0);
        },
    );

    it('says which step failed when a photo cannot be stored, and sends nothing', async () => {
        const commandOutbox = outbox();
        const view = await renderReady({
            commandOutbox: commandOutbox as never,
        });
        await takeWalkaroundPhotos(view, { base64: undefined });
        jest.spyOn(
            durableAttachmentStorage,
            'saveAttachmentDurably',
        ).mockRejectedValue(new Error('ENOSPC /data/user/0'));

        await submit(view);

        expect(commandOutbox.enqueueSubmitDvir).not.toHaveBeenCalled();
        expect(view.queryByText(SAVED)).toBeNull();
        expect(view.getByTestId('dvir-save-error')).toHaveTextContent(
            /photo could not be saved.*Retake or remove/,
        );
    });

    it('submits once however often the button is pressed while saving', async () => {
        let finish: (value: { id: string }) => void = () => undefined;
        const commandOutbox = outbox();
        commandOutbox.enqueueSubmitDvir.mockReturnValue(
            new Promise((resolve) => {
                finish = resolve;
            }),
        );
        const view = await renderReady({
            commandOutbox: commandOutbox as never,
        });

        await submit(view);
        expect(view.queryByText(SAVED)).toBeNull();
        expect(view.getByText('Saving inspection…')).toBeTruthy();
        await submit(view);
        await act(async () => finish({ id: 'cmd-1' }));

        expect(commandOutbox.enqueueSubmitDvir).toHaveBeenCalledTimes(1);
        expect(view.getByText(SAVED)).toBeTruthy();
    });

    it('does not call a change made while saving part of the saved inspection', async () => {
        let finish: (value: { id: string }) => void = () => undefined;
        const commandOutbox = outbox();
        commandOutbox.enqueueSubmitDvir.mockReturnValue(
            new Promise((resolve) => {
                finish = resolve;
            }),
        );
        const view = await renderReady({
            commandOutbox: commandOutbox as never,
        });

        await submit(view);
        await fireEvent.changeText(
            view.getByTestId('input-engine-hours'),
            '1860',
        );
        await act(async () => finish({ id: 'cmd-1' }));

        expect(view.queryByText(SAVED)).toBeNull();
        expect(view.getByText('Submit inspection')).toBeTruthy();
    });

    it('raises an alert when saving fails after the operator left the screen', async () => {
        const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        let fail: (error: Error) => void = () => undefined;
        const commandOutbox = outbox();
        commandOutbox.enqueueSubmitDvir.mockReturnValue(
            new Promise((_resolve, reject) => {
                fail = reject;
            }),
        );
        const view = await renderReady({
            commandOutbox: commandOutbox as never,
        });

        await submit(view);
        await view.unmount();
        await act(async () => fail(new Error('disk full')));

        expect(alert).toHaveBeenCalledWith(
            'Inspection not saved',
            expect.stringMatching(/CRN-501 was not saved or sent/),
        );
    });

    it('keeps the unit fixed while saving, and names it if the form moved on', async () => {
        const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
        let fail: (error: Error) => void = () => undefined;
        const commandOutbox = outbox();
        commandOutbox.enqueueSubmitDvir.mockReturnValue(
            new Promise((_resolve, reject) => {
                fail = reject;
            }),
        );
        const props = {
            assetAssignments: twoUnits,
            commandOutbox: commandOutbox as never,
        };
        const view = await renderReady({ ...props, selectedAssetId: 501 });

        await submit(view);
        expect(view.getByTestId('dvir-select-asset-502')).toBeDisabled();

        // The app can still move the screen to another unit by itself.
        await view.rerender(
            <DvirScreen
                {...props}
                assetKind="crane"
                inspectorName="BJ Bello"
                selectedAssetId={502}
            />,
        );
        await act(async () => fail(new Error('disk full')));

        expect(view.queryByTestId('dvir-save-error')).toBeNull();
        expect(alert).toHaveBeenCalledWith(
            'Inspection not saved',
            expect.stringContaining('CRN-501'),
        );
    });
});

describe('DVIR once it is stored on the phone', () => {
    it('follows a refusal and a retry that happen in a later sync', async () => {
        const commandOutbox = outbox();
        const view = await renderReady({
            commandOutbox: commandOutbox as never,
        });

        await submit(view);
        expect(view.getByTestId('dvir-saved-note')).toHaveTextContent(ON_PHONE);

        await act(async () => commandOutbox.moveTo('failed'));
        expect(view.getByTestId('dvir-saved-note')).toHaveTextContent(
            /has not confirmed/,
        );

        await act(async () => commandOutbox.moveTo('queued'));
        expect(view.getByTestId('dvir-saved-note')).toHaveTextContent(ON_PHONE);

        await act(async () => commandOutbox.moveTo('completed'));
        expect(view.queryByTestId('dvir-saved-note')).toBeNull();
    });

    it('stays saved after a look at the history, so it is not sent twice', async () => {
        const commandOutbox = outbox();
        const view = await renderReady({
            commandOutbox: commandOutbox as never,
        });

        await submit(view);
        await fireEvent.press(view.getByTestId('tab-history'));
        await fireEvent.press(view.getByTestId('tab-history'));

        expect(view.getByText(SAVED)).toBeTruthy();
        await submit(view);
        expect(commandOutbox.enqueueSubmitDvir).toHaveBeenCalledTimes(1);
    });

    it('keeps the saved note while it waits to send', async () => {
        const view = await renderReady({
            apiClient: { fetchDvirInspections: jest.fn() } as never,
            commandOutbox: outbox('queued') as never,
        });

        await submit(view);

        expect(view.getByText(SAVED)).toBeTruthy();
        expect(view.getByTestId('dvir-saved-note')).toHaveTextContent(ON_PHONE);
    });

    it.each(['failed', 'conflict', 'unresolved', 'expired'] as const)(
        'does not promise to send an inspection the server left %s',
        async (state) => {
            const onPreTripPassed = jest.fn();
            const view = await renderReady({
                apiClient: { fetchDvirInspections: jest.fn() } as never,
                commandOutbox: outbox(state) as never,
                onPreTripPassed,
            });

            await submit(view);

            expect(view.queryByText(/sends when online/)).toBeNull();
            expect(view.getByTestId('dvir-saved-note')).toHaveTextContent(
                /has not confirmed/,
            );
            expect(onPreTripPassed).not.toHaveBeenCalled();

            await fireEvent.press(view.getByTestId('tab-history'));
            expect(view.queryByText(/sends when online/)).toBeNull();
            expect(
                view.getByText('Not confirmed — needs attention'),
            ).toBeTruthy();
        },
    );

    it('names the only unit when assignments load after the screen opens', async () => {
        const commandOutbox = outbox();
        const view = await renderReady({
            assetAssignments: [],
            commandOutbox: commandOutbox as never,
        });
        await view.rerender(
            <DvirScreen
                assetAssignments={[twoUnits[0]] as never}
                assetCode="CRN-501"
                assetKind="crane"
                commandOutbox={commandOutbox as never}
                initialMode="pre_trip"
                inspectorName="BJ Bello"
            />,
        );
        await fireEvent.changeText(
            view.getByTestId('input-engine-hours'),
            '1855',
        );
        await fireEvent.press(view.getByTestId('dvir-attestation'));
        await submit(view);

        expect(commandOutbox.enqueueSubmitDvir).toHaveBeenCalledWith(
            expect.objectContaining({ operational_asset_id: 501 }),
        );
    });

    it('does not carry "Replacement requested" over to another unit', async () => {
        const props = {
            assetAssignments: twoUnits as never,
            canRequestReplacement: true,
            commandOutbox: outbox() as never,
            onRequestReplacement: jest.fn(),
        };
        const view = await renderReady(
            { ...props, selectedAssetId: 501 },
            true,
        );
        await submit(view);
        await fireEvent.press(
            view.getByTestId('fallback-request-replacement-btn'),
        );
        await fireEvent.changeText(
            view.getByTestId('replacement-request-note'),
            'Hoist brake slipping',
        );
        await fireEvent.press(view.getByTestId('replacement-request-send'));
        expect(view.getByTestId('replacement-requested-notice')).toBeTruthy();

        await view.rerender(
            <DvirScreen
                {...props}
                assetCode="CRN-501"
                assetKind="crane"
                initialMode="pre_trip"
                inspectorName="BJ Bello"
                selectedAssetId={502}
            />,
        );

        expect(view.queryByTestId('replacement-requested-notice')).toBeNull();
    });
});
