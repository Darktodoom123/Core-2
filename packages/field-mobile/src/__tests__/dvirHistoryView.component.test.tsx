import { render } from '@testing-library/react-native';
import React from 'react';
import { DvirFooterAction } from '../screens/dvir/dvir-footer-action';
import { DvirHistoryView } from '../screens/dvir/dvir-history-view';
import type { DvirInspectionRecord } from '../types/index';

const record = (
    overrides: Partial<DvirInspectionRecord>,
): DvirInspectionRecord => ({
    id: 'DVIR-1',
    type: 'pre_trip',
    assetCode: 'CRN-2504',
    assetName: 'Truck Crane',
    inspectorName: 'Test Inspector',
    hasDefects: false,
    criticalDefectsCount: 0,
    checks: [],
    signatureCaptured: true,
    completedAt: new Date().toISOString(),
    ...overrides,
});

const view = (props: Partial<React.ComponentProps<typeof DvirHistoryView>>) =>
    render(
        <DvirHistoryView
            currentAssetCode="CRN-2504"
            hasRecords={false}
            historyStatus="loaded"
            isHistoryLoading={false}
            olderRecords={[]}
            past7DaysRecords={[]}
            syncError={null}
            todayRecords={[]}
            {...props}
        />,
    );

describe('DVIR inspection history (frames 34, 72)', () => {
    it('frame 72: says nothing is logged once the server answered', async () => {
        const screen = await view({});

        expect(screen.getByText('No inspections yet')).toBeTruthy();
        expect(
            screen.getByText(
                'Nothing logged today or in the past 7 days. Tap Form to start an inspection.',
            ),
        ).toBeTruthy();
        expect(screen.queryByText(/30-day archive/)).toBeNull();
    });

    it('frame 34: groups rows under counted headings with result chips', async () => {
        const screen = await view({
            hasRecords: true,
            todayRecords: [
                record({ id: 'DVIR-A', type: 'post_trip' }),
                record({ id: 'DVIR-B' }),
            ],
            past7DaysRecords: [
                record({
                    id: 'DVIR-C',
                    hasDefects: true,
                    criticalDefectsCount: 1,
                    remarks: 'Hoist rope frayed.',
                }),
            ],
        });

        expect(screen.getByText("Today's shift · 2")).toBeTruthy();
        expect(screen.getByText('Past 7 days · 1')).toBeTruthy();
        expect(screen.getByText('Post-trip check')).toBeTruthy();
        expect(screen.getAllByText('Clean pass')).toHaveLength(2);
        expect(screen.getByText('1 critical')).toBeTruthy();
        expect(screen.getByText('“Hoist rope frayed.”')).toBeTruthy();
        expect(
            screen.getByText(
                'Inspections older than 7 days stay in the 30-day archive.',
            ),
        ).toBeTruthy();
        expect(screen.queryByText('No inspections yet')).toBeNull();
    });

    it('names the unit only on rows for a different unit', async () => {
        const screen = await view({
            hasRecords: true,
            todayRecords: [
                record({ id: 'DVIR-A' }),
                record({
                    id: 'DVIR-B',
                    assetCode: 'CRN-9',
                    assetName: 'Other Crane',
                }),
            ],
        });

        expect(screen.getByText('CRN-9 · Other Crane')).toBeTruthy();
        expect(screen.queryByText('CRN-2504 · Truck Crane')).toBeNull();
    });
});

describe('DVIR saved footer (frame 86)', () => {
    it('says the inspection is on this phone until the server has it', async () => {
        const note =
            'Saved on this phone — sends when online. Home shows Pre-trip due until the server has it.';
        const screen = await render(
            <DvirFooterAction
                handleNextOrSubmit={jest.fn()}
                hasUnselectedMultiAsset={false}
                isSaved
                isUnassigned={false}
                savedNote={note}
            />,
        );

        expect(screen.getByText(note)).toBeTruthy();
        expect(screen.getByText('Saved · Back to home')).toBeTruthy();
    });

    it('drops the note once the server has it', async () => {
        const screen = await render(
            <DvirFooterAction
                handleNextOrSubmit={jest.fn()}
                hasUnselectedMultiAsset={false}
                isSaved
                isUnassigned={false}
                savedNote={null}
            />,
        );

        expect(screen.queryByTestId('dvir-saved-note')).toBeNull();
    });
});
