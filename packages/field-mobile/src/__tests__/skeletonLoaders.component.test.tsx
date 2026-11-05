import { render } from '@testing-library/react-native';
import React from 'react';
import { SkeletonList } from '../components/common/skeleton-list';
import { AssignmentSummaryCard } from '../components/home/assignment-summary-card';
import { DispatchOrdersScreen } from '../screens/DispatchOrdersScreen';

describe('Skeleton loaders (frames 98-103)', () => {
    it('draws placeholder rows and names what is loading', async () => {
        const view = await render(
            <SkeletonList label="Loading fuel requests" rows={4} testID="sk" />,
        );

        expect(view.getAllByTestId('sk-row')).toHaveLength(4);
        expect(view.getByLabelText('Loading fuel requests')).toBeTruthy();
    });

    it('frame 98: Dispatch shows rows while loading, not "nothing here"', async () => {
        const view = await render(<DispatchOrdersScreen isLoading jobs={[]} />);

        expect(view.getByTestId('dispatch-loading')).toBeTruthy();
        expect(view.queryByTestId('dispatch-intake-empty')).toBeNull();
    });

    it('frame 103: Home assignments show a skeleton while loading', async () => {
        const view = await render(
            <AssignmentSummaryCard
                isLoading
                jobs={[]}
                onOpenJob={jest.fn()}
                onViewOrders={jest.fn()}
            />,
        );

        expect(view.getByTestId('assignments-loading')).toBeTruthy();
        expect(view.queryByText('Loading assignments…')).toBeNull();
    });
});
