import { fireEvent } from '@testing-library/react-native';
import type { RenderResult } from '@testing-library/react-native';

type Queries = Pick<RenderResult, 'getByTestId' | 'queryByTestId'>;

/** Odometer and optional remarks sit behind "More details" rows. */
async function reveal(view: Queries, inputID: string, rowID: string) {
    if (!view.queryByTestId(inputID)) {
        await fireEvent.press(view.getByTestId(rowID));
    }

    return view.getByTestId(inputID);
}

export const odometerInput = (view: Queries) =>
    reveal(view, 'input-odometer', 'dvir-add-odometer-row');

export const remarksInput = (view: Queries) =>
    reveal(view, 'dvir-remarks-input', 'dvir-add-remarks-row');
