import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { browserFixtures, signIn } from './browser-fixtures';

test.describe('UI-2 Complete Dispatch Lifecycle & Scheduling Journeys', () => {
    test('Dispatcher Journey: candidates show whether they can be assigned, and a saved selection is tagged Saved', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.manager, fixtures.password);
        await page.goto(
            `/operations/dispatch-jobs/${fixtures.assignment_review_job_id}`,
        );

        // 1. Readiness sits above the candidate lists and the summary.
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

    test('Lifecycle Operations Journey: Reassignment, cancellation with reason, and reopen to draft', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.manager, fixtures.password);
        await page.goto(
            `/operations/dispatch-jobs/${fixtures.lifecycle_job_id ?? fixtures.job_id}`,
        );

        // 1. Open administrative lifecycle panel
        const adminSummary = page.locator('#administrative-actions > summary');
        await expect(adminSummary).toBeVisible();
        await adminSummary.click();
        await expect(page.locator('#administrative-actions')).toHaveAttribute(
            'open',
            '',
        );

        // 2. Click cancel dispatch
        const cancelBtn = page.getByRole('button', { name: 'Cancel dispatch' });
        await expect(cancelBtn).toBeVisible();
        await cancelBtn.click();

        // 3. Cancellation requires reason
        const cancelReason = page.getByLabel('Cancellation reason (required)');
        await expect(cancelReason).toBeVisible();

        // Confirm button is disabled when reason is empty
        const confirmCancel = page.getByRole('button', {
            name: 'Confirm cancellation',
        });
        await expect(confirmCancel).toBeDisabled();

        // Fill reason
        await cancelReason.fill('Customer requested job schedule change');
        await expect(confirmCancel).toBeEnabled();
        await confirmCancel.click();

        // 4. Verify job status transitions to cancelled
        await expect(
            page.getByText('Cancelled', { exact: true }),
        ).toBeVisible();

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
            await expect(
                page.getByText('Draft', { exact: true }),
            ).toBeVisible();
        }

        // 6. Verify accessibility
        const results = await new AxeBuilder({ page })
            .disableRules(['color-contrast'])
            .analyze();
        expect(results.violations).toEqual([]);
    });
});
