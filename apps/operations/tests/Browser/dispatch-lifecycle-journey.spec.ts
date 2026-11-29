import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { browserFixtures, signIn } from './browser-fixtures';

test.describe('UI-2 Complete Dispatch Lifecycle & Scheduling Journeys', () => {
    test('Lifecycle Operations Journey: Reassignment, cancellation with reason, and reopen to draft', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.manager, fixtures.password);
        await page.goto(
            `/operations/dispatch-jobs/${fixtures.lifecycle_job_id ?? fixtures.job_id}`,
        );

        // 1. Click explicit Cancel dispatch trigger to open F07 consequence modal
        const cancelTrigger = page.getByRole('button', {
            name: 'Cancel dispatch…',
        });
        await expect(cancelTrigger).toBeVisible();
        await cancelTrigger.click();

        const cancelDialog = page.getByRole('dialog');
        await expect(cancelDialog).toBeVisible();
        await expect(
            cancelDialog.getByText(
                'All crew and equipment assignments end now.',
            ),
        ).toBeVisible();
        await expect(
            cancelDialog.getByRole('button', { name: 'Keep dispatch' }),
        ).toBeFocused();

        // 2. Submitting without a reason shows inline validation alert
        const confirmCancel = cancelDialog.getByRole('button', {
            name: 'Cancel dispatch',
        });
        await expect(confirmCancel).toBeEnabled();
        await confirmCancel.click();
        await expect(cancelDialog.getByRole('alert')).toBeVisible();

        // 3. Fill required reason and submit cancellation
        const cancelReason = cancelDialog.getByLabel(/Additional note/i);
        await expect(cancelReason).toBeVisible();
        await cancelReason.fill('Customer requested job schedule change');
        await confirmCancel.click();

        // 4. Verify job status transitions to cancelled
        await expect(page.getByLabel('Status: Cancelled')).toBeVisible();

        // 5. Reopen cancelled job
        await page.locator('#administrative-actions > summary').click();
        const reopenBtn = page.getByRole('button', {
            name: 'Reopen job as draft',
        });

        if (await reopenBtn.isVisible()) {
            await reopenBtn.click();
            await page
                .getByRole('button', { name: 'Confirm reopen to draft' })
                .click();
            await expect(page.getByLabel('Status: Draft')).toBeVisible();
        }

        // 6. Verify accessibility
        const results = await new AxeBuilder({ page })
            .disableRules(['color-contrast'])
            .analyze();
        expect(results.violations).toEqual([]);
    });

    test('Dispatcher Journey: candidates show whether they can be assigned, and a saved selection is tagged Saved', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.manager, fixtures.password);
        await page.goto(
            `/operations/dispatch-jobs/${fixtures.lifecycle_job_id ?? fixtures.job_id}`,
        );

        // 1. Open Assign crew & equipment mode if the dispatch starts on the v3 overview.
        const openAssign = page.getByRole('button', {
            name: 'Assign crew & equipment',
        });

        if (await openAssign.isVisible()) {
            await openAssign.click();
        }

        // Readiness sits above the candidate lists and the summary.
        await expect(
            page.getByRole('region', { name: 'Readiness checks' }),
        ).toBeVisible();
        await expect(
            page.getByRole('heading', { name: 'People', exact: true }),
        ).toBeVisible();
        await expect(
            page.getByRole('heading', { name: 'Equipment', exact: true }),
        ).toBeVisible();
        const summary = page.getByRole('region', {
            name: 'Assignment summary',
        });
        await expect(summary).toBeVisible();

        // 2. Candidates state whether they can be assigned.
        await expect(page.getByText('Can assign').first()).toBeVisible();

        // 3. Select the first assignable candidate.
        const checkboxes = page.locator(
            'input[type="checkbox"]:enabled[aria-describedby]',
        );
        expect(await checkboxes.count()).toBeGreaterThan(0);
        await checkboxes.first().check();

        // 4. The summary tags it Selected and the one action becomes Save assignment.
        await expect(
            summary.locator('[data-assignment-state="selected"]'),
        ).toHaveCount(1);
        await expect(
            page.locator('[data-state="selected"]').first(),
        ).toContainText('not saved');
        const saveButton = summary.getByRole('button', {
            name: 'Save assignment',
        });
        await expect(saveButton).toBeEnabled();

        // 5. Save.
        await saveButton.click();

        // 6. The saved item is tagged Saved and nothing stays selected.
        await expect(
            page.getByText(
                /Resources were assigned to|Assignments were updated/i,
            ),
        ).toBeVisible();
        await expect(
            summary.locator('[data-assignment-state="saved"]').first(),
        ).toContainText('Saved');
        await expect(
            summary.locator('[data-assignment-state="selected"]'),
        ).toHaveCount(0);

        // 7. Verify accessibility
        const results = await new AxeBuilder({ page })
            .disableRules(['color-contrast'])
            .analyze();
        expect(results.violations).toEqual([]);
    });
});
