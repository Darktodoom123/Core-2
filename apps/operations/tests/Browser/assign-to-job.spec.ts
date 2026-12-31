import { expect, test } from '@playwright/test';
import { signIn } from './browser-fixtures';

// The address is tidied on arrival; doing that too early once cancelled the lists.
test('assigning a person from the roster opens a job with them ticked and both lists loaded', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await signIn(page);
    await page.goto('/?view=assign');
    const operators = page.getByRole('region', { name: 'Operators' });
    await operators
        .getByRole('button', { name: /Alex Reyes/ })
        .click({ timeout: 20_000 });
    await operators.getByRole('button', { name: 'Assign to a job' }).click();
    await page
        .getByRole('dialog')
        .locator('a, button:enabled')
        .filter({ hasText: /R6-|DSP-/ })
        .first()
        .click({ timeout: 20_000 });

    await expect(page).toHaveURL(/dispatch-jobs\/\d+\?assign=1/);
    await expect(
        page
            .getByRole('group', { name: 'Person you chose' })
            .getByRole('checkbox', { name: /Alex Reyes/ }),
    ).toBeChecked({ timeout: 20_000 });
    await expect(
        page.getByRole('checkbox', { name: /CRN-01/ }).first(),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page).not.toHaveURL(/personnel=/);

    // A page left alone still asks for new SOS incidents.
    await page.waitForRequest(
        (request) =>
            request.headers()['x-inertia-partial-data'] === 'sos_strip',
        { timeout: 25_000 },
    );
    await expect(
        page.getByRole('checkbox', { name: /Alex Reyes/ }).first(),
    ).toBeChecked();
});
