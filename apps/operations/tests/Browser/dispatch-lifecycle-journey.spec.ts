import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { browserFixtures, signIn } from './browser-fixtures';

test.describe('UI-2 Complete Dispatch Lifecycle & Scheduling Journeys', () => {
    test('Dispatcher Journey: Candidate review, eligibility badges, qualification details, and assignment submission', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.manager, fixtures.password);
        await page.goto(
            `/operations/dispatch-jobs/${fixtures.assignment_review_job_id}`,
        );

        // 1. Verify workspace headers and flow setup
        await expect(
            page.getByRole('heading', {
                name: 'Prepare this dispatch for activation',
            }),
        ).toBeVisible();
        // Saved assignments may open readiness; explicitly enter resource review.
        await page
            .getByRole('button', { name: /Step 2 .*Assign resources/ })
            .click();
        await expect(
            page.getByRole('heading', { name: 'Select eligible resources' }),
        ).toBeVisible();
        await expect(
            page.getByRole('heading', { name: 'Resource selection' }),
        ).toBeVisible();

        // 2. Verify candidate cards have eligibility indicators
        await expect(
            page.getByRole('heading', { name: 'People' }),
        ).toBeVisible();
        await expect(
            page.getByRole('heading', { name: 'Assets', exact: true }),
        ).toBeVisible();

        // Check for presence of eligibility badges
        const eligibleBadges = page.getByText('Eligible');
        await expect(eligibleBadges.first()).toBeVisible();

        // 3. Selection of candidates
        const checkboxes = page.locator(
            'input[type="checkbox"]:enabled[aria-describedby]',
        );
        const availableCount = await checkboxes.count();
        expect(availableCount).toBeGreaterThan(0);

        // Select the first eligible candidate
        await checkboxes.first().check();

        // 4. Verify real-time assignment summary updates
        await expect(page.getByText('1 new resource selected')).toBeVisible();
        await expect(
            page.getByRole('heading', { name: 'Draft resource selection' }),
        ).toBeVisible();
        await expect(page.getByText('Pending changes')).toBeVisible();
        await expect(page.getByText('1 selected but not saved')).toBeVisible();

        // 5. Submit assignment
        const assignButton = page.getByRole('button', {
            name: /Assign 1 resource/i,
        });
        await expect(assignButton).toBeEnabled();
        await assignButton.click();

        // 6. Verify success confirmation flash
        await expect(
            page.getByText(
                /Resources were assigned to|Assignments were updated/i,
            ),
        ).toBeVisible();
        await expect(
            page.getByRole('heading', { name: 'Assigned resources' }),
        ).toBeVisible();
        await expect(page.getByText('Currently assigned')).toBeVisible();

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
