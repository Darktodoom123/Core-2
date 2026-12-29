import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { browserFetch, browserFixtures, signIn } from './browser-fixtures';

async function requestFreshDispatchRecommendation(
    page: Page,
    jobId: number,
): Promise<Locator> {
    await page.goto(`/operations/dispatch-jobs/${jobId}`, {
        waitUntil: 'domcontentloaded',
    });
    const requestButton = page
        .getByRole('region', { name: 'AI suggestion' })
        .getByRole('button', {
            name: /^(Request now|Refresh suggestions)$/,
        });
    await expect(requestButton).toBeVisible();

    const responsePromise = page.waitForResponse(
        (response) =>
            /^\/operations\/gpt-recommendations(?:\/\d+\/retry)?$/.test(
                new URL(response.url()).pathname,
            ) && response.request().method() === 'POST',
    );
    await requestButton.click();
    const response = await responsePromise;
    expect(response.status()).toBeLessThan(400);
    await response.finished();

    await page.goto('/?view=gpt-recommendations');
    const recommendation = page
        .locator('[data-testid^="gpt-recommendation-card-"]')
        .filter({ hasText: `Dispatch #${jobId}` })
        .first();
    await expect(recommendation).toBeVisible();
    await expect(
        recommendation.getByRole('button', { name: 'Reject proposal' }),
    ).toBeVisible();

    return recommendation;
}

function recommendationIdFromCard(cardTestId: string | null): number {
    const match = cardTestId?.match(/^gpt-recommendation-card-(\d+)$/);
    expect(match).toBeTruthy();

    return Number(match?.[1]);
}

test.describe('R6 deterministic authenticated acceptance', () => {
    test('dispatchers receive only their allowed workspace modules', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.dispatcher, fixtures.password);
        await expect(
            page.getByRole('button', { name: 'Reports' }),
        ).toBeVisible();
        await expect(
            page.getByRole('button', { name: 'AI advice' }),
        ).toHaveCount(0);
        await expect(
            page.getByRole('navigation', {
                name: 'Available operations modules',
            }),
        ).toBeVisible();
    });

    test('authorized CSV and PDF exports plus attachment download stay private', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.manager, fixtures.password);
        await page.goto('/?view=reports');
        await expect(
            page.getByRole('heading', { name: /Reports/i }),
        ).toBeVisible();
        await page.getByRole('button', { name: /Export records/i }).click();
        const exportDialog = page.getByRole('dialog', {
            name: 'Export records',
        });
        await expect(exportDialog).toBeVisible();
        const restrictedExportRow = exportDialog
            .getByRole('row')
            .filter({ hasText: 'XLSX' });
        await expect(
            restrictedExportRow.getByText('Owner or system admin only', {
                exact: true,
            }),
        ).toBeVisible();
        await expect(
            restrictedExportRow.getByRole('link', { name: 'Download' }),
        ).toHaveCount(0);
        await expect(
            page.getByRole('link', { name: 'Download' }).first(),
        ).toBeVisible();
        expect(
            await page.getByRole('link', { name: 'Download' }).count(),
        ).toBeGreaterThanOrEqual(2);
        const csvUrl = (await page
            .locator('tbody tr')
            .filter({ hasText: 'csv' })
            .getByRole('link', { name: 'Download' })
            .first()
            .getAttribute('href')) as string;
        const pdfUrl = (await page
            .locator('tbody tr')
            .filter({ hasText: 'pdf' })
            .getByRole('link', { name: 'Download' })
            .first()
            .getAttribute('href')) as string;

        const csv = await browserFetch(page, csvUrl);
        const pdf = await browserFetch(page, pdfUrl);
        const attachment = await browserFetch(
            page,
            `/operations/attachments/${fixtures.attachment_id}/download`,
        );
        expect(csv.status).toBe(200);
        expect(csv.contentType).toContain('text/csv');
        expect(pdf.status).toBe(200);
        expect(pdf.contentType).toContain('application/pdf');
        expect(attachment.status).toBe(200);
        expect(attachment.disposition).toContain('r6-report.txt');
    });

    test('fleet asset filter supports category selection and keyboard close', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.dispatcher, fixtures.password);
        await page.goto('/?view=assets');

        const trigger = page.getByRole('button', {
            name: /Filter assets:/,
        });
        await expect(trigger).toBeVisible();
        await expect(trigger).toHaveAttribute(
            'aria-label',
            'Filter assets: All assets',
        );
        await trigger.click();

        const menu = page.getByRole('menu', {
            name: 'Fleet asset category and state filters',
        });
        const mobileCranes = menu.getByRole('menuitemradio', {
            name: /Mobile cranes/,
        });
        await mobileCranes.click();

        await expect(
            page.getByRole('button', { name: 'Filter assets: Mobile cranes' }),
        ).toBeVisible();

        const updatedTrigger = page.getByRole('button', {
            name: 'Filter assets: Mobile cranes',
        });
        await updatedTrigger.click();
        await expect(menu).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(updatedTrigger).toBeFocused();
        await expect(menu).toBeHidden();
    });

    test('today readiness opens fleet map and fleet filters persist between map and list', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.dispatcher, fixtures.password);
        const readiness = page.getByRole('region', {
            name: 'Readiness',
            exact: true,
        });
        await expect(readiness).toBeVisible();

        await readiness
            .getByRole('button', { name: 'Fleet →', exact: true })
            .click();
        await expect(page).toHaveURL(/view=assets/);
        await page
            .getByRole('button', { name: 'Show map', exact: true })
            .click();
        await expect(page).toHaveURL(/asset_view=map/);

        await page
            .getByRole('button', { name: 'Show list', exact: true })
            .click();
        const trigger = page.getByRole('button', {
            name: 'Filter assets: All assets',
        });
        await trigger.click();
        const menu = page.getByRole('menu', {
            name: 'Fleet asset category and state filters',
        });
        await menu
            .getByRole('menuitemradio', { name: /Mobile cranes/ })
            .click();
        await expect(
            page.getByRole('button', { name: 'Filter assets: Mobile cranes' }),
        ).toBeVisible();

        await page
            .getByRole('button', { name: 'Show map', exact: true })
            .click();
        await expect(page).toHaveURL(/asset_category=mobile_cranes/);
        await page
            .getByRole('button', { name: 'Show list', exact: true })
            .click();
        await expect(
            page.getByRole('button', { name: 'Filter assets: Mobile cranes' }),
        ).toBeVisible();
    });

    test('manager decision queue precedes readiness at desktop and mobile', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.manager, fixtures.password);

        const decisionsHero = page
            .locator('#today-hero-title')
            .locator('xpath=ancestor::section[1]');
        const readiness = page.getByRole('region', {
            name: 'Readiness',
            exact: true,
        });
        await expect(decisionsHero).toBeVisible();
        await expect(readiness).toBeVisible();

        const queueBox = await decisionsHero.boundingBox();
        const readinessBox = await readiness.boundingBox();

        if (!queueBox || !readinessBox) {
            throw new Error('Could not measure the manager Today sections.');
        }

        expect(queueBox.x).toBeLessThan(readinessBox.x);

        await page.setViewportSize({ width: 390, height: 844 });
        const mobileQueueBox = await decisionsHero.boundingBox();
        const mobileReadinessBox = await readiness.boundingBox();

        if (!mobileQueueBox || !mobileReadinessBox) {
            throw new Error(
                'Could not measure the mobile manager Today sections.',
            );
        }

        expect(mobileQueueBox.y).toBeLessThan(mobileReadinessBox.y);
    });

    test('dispatcher overview and schedule fit mobile without horizontal overflow', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await page.setViewportSize({ width: 390, height: 844 });
        await signIn(page, fixtures.users.dispatcher, fixtures.password);
        await expect(
            page.getByRole('heading', { level: 1, name: 'Today' }),
        ).toBeVisible();
        expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(390);

        await page.goto('/?view=dispatch');
        await expect(
            page.getByRole('heading', { name: 'Dispatch desk', exact: true }),
        ).toBeVisible();
        expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(390);
    });

    test('dispatcher schedule shows active work alongside upcoming scheduled work', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.dispatcher, fixtures.password);
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        const tomorrowDate = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;

        await page.goto('/?view=dispatch');
        const views = page.getByRole('navigation', {
            name: 'Dispatch work views',
        });
        await views.getByRole('button', { name: /^In progress/ }).click();
        await expect(
            page
                .getByRole('region', { name: 'Dispatch list' })
                .getByText('R6-BROWSER-002'),
        ).toBeVisible();

        await views.getByRole('button', { name: /^Schedule/ }).click();
        await page.getByLabel('Selected schedule date').fill(tomorrowDate);
        const list = page.getByRole('region', { name: 'Dispatch list' });
        await expect(list.getByText('R6-BROWSER-002')).toBeVisible();
        await expect(list.getByText('R6-BROWSER-001')).toBeVisible();
    });

    test('GPT failure, stale, accept, reject, and retry are visible and keyboard safe', async ({
        page,
    }) => {
        test.setTimeout(240_000);
        const fixtures = browserFixtures();

        await signIn(
            page,
            fixtures.users.admin ?? fixtures.users.dispatcher,
            fixtures.password,
        );
        await page.goto('/?view=gpt-recommendations');
        await expect(
            page.getByRole('heading', {
                name: 'AI advice & governance',
            }),
        ).toBeVisible();
        await expect(
            page.getByText('GPT generation failed. Please retry.'),
        ).toBeVisible();
        await expect(
            page.getByText('Stale', { exact: true }).first(),
        ).toBeVisible();

        const stalePendingCard = page.getByTestId(
            `gpt-recommendation-card-${fixtures.recommendations.pending_stale}`,
        );
        await expect(stalePendingCard).toBeVisible();
        await expect(
            stalePendingCard.getByRole('button', {
                name: 'Accept & Apply Plan',
            }),
        ).toHaveCount(0);

        const freshRejectCard = await requestFreshDispatchRecommendation(
            page,
            fixtures.gpt_job_id,
        );
        await expect(
            freshRejectCard.getByRole('button', {
                name: 'Accept & Apply Plan',
            }),
        ).toHaveCount(0);
        const freshRejectId = recommendationIdFromCard(
            await freshRejectCard.getAttribute('data-testid'),
        );

        const rejectResponse = page.waitForResponse(
            (response) =>
                new URL(response.url()).pathname ===
                    `/operations/gpt-recommendations/${freshRejectId}/reject` &&
                response.request().method() === 'POST',
        );
        await freshRejectCard
            .getByRole('button', { name: 'Reject proposal' })
            .click();
        const rejectDialog = page.getByRole('dialog', {
            name: 'Reject proposal',
        });
        await expect(rejectDialog).toBeVisible();
        await expect(
            rejectDialog.getByRole('button', { name: 'Keep proposal' }),
        ).toBeFocused();
        await rejectDialog
            .getByRole('textbox')
            .fill('Fixture rejection for browser evidence');
        await rejectDialog
            .getByRole('button', { name: 'Reject proposal' })
            .click();
        await (await rejectResponse).finished();

        await expect(
            page.getByRole('button', { name: 'Retry' }).first(),
        ).toBeVisible();
        const retryResponse = page.waitForResponse(
            (response) =>
                response.url().includes('/gpt-recommendations/') &&
                response.url().endsWith('/retry') &&
                response.request().method() === 'POST',
        );
        await page
            .locator('tr')
            .filter({
                hasText: `#${fixtures.recommendations.failed}`,
            })
            .getByRole('button', { name: 'Retry' })
            .first()
            .click();
        await (await retryResponse).finished();
        await expect(
            page.getByText('Recommendation decision history'),
        ).toBeVisible();
        const retriedRecommendation = page
            .locator('[data-testid^="gpt-recommendation-card-"]')
            .filter({ hasText: `Dispatch #${fixtures.gpt_job_id}` })
            .first();
        await expect(retriedRecommendation).toBeVisible();
    });

    test('selected dispatch details show only its embedded GPT advisory', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.dispatcher, fixtures.password);
        await page.goto('/?view=dispatch&dispatch_workspace=classic');
        await page.getByRole('button', { name: /R6-BROWSER-010/ }).click();

        await expect(
            page.getByText('Dispatch job', { exact: true }),
        ).toBeVisible();
        await expect(
            page.getByRole('heading', {
                name: 'Independent GPT advisory review lift',
            }),
        ).toBeVisible();
        await expect(
            page.getByText('Source', { exact: true }).first(),
        ).toBeVisible();
        await expect(page.getByText('Priority', { exact: true })).toBeVisible();
        await expect(page.getByText(/Version \d+/)).toBeVisible();

        await expect(
            page.getByRole('heading', { name: 'AI suggestion' }),
        ).toBeVisible();
        await expect(
            page.getByRole('heading', { name: 'Suggested resources' }),
        ).toBeVisible();
        await expect(
            page.getByRole('heading', { name: 'Suggested crew' }),
        ).toBeVisible();
        await expect(
            page.getByRole('checkbox', {
                name: 'Select Browser Crane Operator',
            }),
        ).toBeChecked();
        await expect(
            page.getByRole('checkbox', {
                name: 'Select CRN-01 · 50T Mobile Crane',
            }),
        ).toBeChecked();
        await expect(
            page.getByRole('button', {
                name: 'Review & apply 1 crew & 1 asset',
            }),
        ).toBeVisible();
        await expect(
            page.getByRole('link', { name: 'View full advisory' }),
        ).toHaveCount(0);
        await expect(
            page.getByRole('link', {
                name: /Assign resources|Manage assignments/,
            }),
        ).toHaveCount(1);
    });

    test.describe('schedule board', () => {
        test.use({ timezoneId: 'UTC' });

        test('schedule board identifies the selected day and filters navigation', async ({
            page,
        }) => {
            const fixtures = browserFixtures();

            await signIn(page, fixtures.users.dispatcher, fixtures.password);
            await page.goto('/?section=dispatch&dispatch_workspace=classic', {
                waitUntil: 'domcontentloaded',
            });
            await page.getByRole('button', { name: 'Schedule board' }).click();

            const board = page.getByRole('region', {
                name: 'Schedule board section',
            });
            const dateHeading = board.getByRole('heading', { level: 2 });

            await expect(board.getByText('Day view')).toBeVisible();
            await expect(dateHeading).toContainText('Today');
            await expect(
                board.getByRole('button', { name: 'Show previous day' }),
            ).toBeVisible();
            await expect(
                board.getByRole('button', { name: 'Show next day' }),
            ).toBeVisible();
            await expect(
                board.getByRole('button', { name: 'Show today' }),
            ).toBeVisible();
            await expect(
                board.getByText('1 scheduled job', { exact: true }),
            ).toBeVisible();

            await board.getByRole('button', { name: 'Show next day' }).click();

            await expect(dateHeading).not.toContainText('Today');
            await expect(
                board.getByText(/^[34] scheduled jobs$/),
            ).toBeVisible();

            await board
                .getByRole('button', { name: 'personnel', exact: true })
                .click();
            await expect(
                board.getByText(/Browser Crane Operator|Browser Driver/),
            ).toBeVisible();
            await expect(
                board.getByText('Browser Dispatcher', { exact: true }),
            ).toHaveCount(0);
            await expect(
                board.getByText('Browser Admin', { exact: true }),
            ).toHaveCount(0);

            await board.getByRole('button', { name: 'Show today' }).click();
            await expect(dateHeading).toContainText('Today');
            await expect(
                board.getByText('1 scheduled job', { exact: true }),
            ).toBeVisible();
        });

        test('schedule board provides week and month planning views', async ({
            page,
        }) => {
            const fixtures = browserFixtures();

            await signIn(page, fixtures.users.dispatcher, fixtures.password);
            await page.goto('/?view=dispatch&dispatch_workspace=classic', {
                waitUntil: 'domcontentloaded',
            });
            await page.getByRole('button', { name: 'Schedule board' }).click();

            const board = page.getByRole('region', {
                name: 'Schedule board section',
            });

            await board
                .getByRole('button', { name: 'week', exact: true })
                .click();
            await expect(board.getByText('Week view')).toBeVisible();
            await expect(
                board.getByRole('button', { name: 'Show current week' }),
            ).toBeVisible();
            await expect(
                board.getByRole('grid', { name: 'Weekly resource schedule' }),
            ).toBeVisible();

            await board.getByRole('button', { name: 'Show next week' }).click();
            await expect(
                board.getByRole('button', { name: 'Show previous week' }),
            ).toBeVisible();

            await board
                .getByRole('button', { name: 'month', exact: true })
                .click();
            await expect(board.getByText('Month view')).toBeVisible();
            await expect(
                board.getByRole('button', { name: 'Show current month' }),
            ).toBeVisible();
            await expect(
                board.getByRole('grid', { name: /dispatch schedule/ }),
            ).toBeVisible();

            await board
                .getByRole('button', { name: 'Show next month' })
                .click();
            await expect(
                board.getByRole('button', { name: 'Show previous month' }),
            ).toBeVisible();
        });
    });

    test('responsive navigation and skip-link focus remain accessible', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await page.setViewportSize({ width: 320, height: 844 });
        await signIn(page, fixtures.users.dispatcher, fixtures.password);
        const documentWidth = await page.evaluate(
            () => document.documentElement.scrollWidth,
        );
        expect(documentWidth).toBeLessThanOrEqual(320);

        await page.setViewportSize({ width: 390, height: 844 });
        const openNavigation = page.getByRole('button', {
            name: 'Open navigation',
        });
        await expect(openNavigation).toBeVisible();
        await openNavigation.click();
        await expect(
            page
                .locator('#workspace-navigation')
                .getByRole('button', { name: 'Close navigation' }),
        ).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('#workspace-navigation')).not.toHaveAttribute(
            'aria-modal',
            'true',
        );
        await expect(openNavigation).toBeFocused();

        await openNavigation.click();
        await page.getByRole('button', { name: 'Reports' }).click();
        await expect(
            page.getByRole('heading', {
                level: 1,
                name: /Reports/i,
            }),
        ).toBeVisible();

        const skipLink = page.getByRole('link', { name: 'Skip to workspace' });
        await skipLink.focus();
        await expect(skipLink).toBeVisible();
        const results = await new AxeBuilder({ page })
            .disableRules(['color-contrast', 'heading-order'])
            .analyze();
        expect(results.violations).toEqual([]);
    });

    test('dispatch detail skip link targets the focusable main content', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await page.setViewportSize({ width: 390, height: 844 });
        await signIn(page, fixtures.users.dispatcher, fixtures.password);
        await page.goto(`/operations/dispatch-jobs/${fixtures.job_id}`);

        const main = page.locator('#workspace-content');
        await expect(main).toBeVisible();

        const skipLink = page.getByRole('link', {
            name: 'Skip to workspace',
        });
        await skipLink.focus();
        await expect(skipLink).toBeVisible();
        await skipLink.click();
        await expect(main).toBeFocused();
    });

    test('assignment workspace shows readiness and keeps one primary action on phone', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await page.setViewportSize({ width: 390, height: 844 });
        await signIn(page, fixtures.users.dispatcher, fixtures.password);
        await page.goto(
            `/operations/dispatch-jobs/${fixtures.job_id}#assignment-summary`,
        );

        await expect(page.locator('#assignment-summary')).toBeAttached();

        // Below 1024px the fixed bar holds the only primary action; the
        // summary card's own button is hidden at this width.
        const bar = page.locator('#mobile-assignment-action-bar');
        await expect(bar).toBeVisible();
        await expect(bar.locator('.ui-btn-primary')).toHaveCount(1);
        await expect(bar.getByRole('button')).toHaveCount(2);
        await expect(bar.locator('.ui-btn-primary')).toHaveText(
            /Save assignment|Activate dispatch/,
        );
        await expect(
            page
                .getByRole('region', { name: 'Assignment summary' })
                .getByRole('button', {
                    name: /Save assignment|Activate dispatch/,
                }),
        ).toBeHidden();

        // The checklist opens inside the bar; no second copy is on the page.
        const readiness = page.getByRole('region', {
            name: 'Readiness checks',
        });
        await expect(readiness).toHaveCount(0);
        await bar.getByRole('button', { name: /Show checklist/ }).click();
        await expect(readiness).toBeVisible();
        await expect(readiness.getByRole('listitem')).toHaveCount(3);
        await bar.getByRole('button', { name: /Hide checklist/ }).click();
        await expect(readiness).toHaveCount(0);

        const lastControl = page.locator('#dispatch-details > summary');
        await expect(lastControl).toBeVisible();
        await page.evaluate(() =>
            window.scrollTo(0, document.body.scrollHeight),
        );
        const mobileBottomSafety = await page.evaluate(() => {
            const actionBar = document.querySelector(
                '#mobile-assignment-action-bar',
            );
            const lastControl = document.querySelector(
                '#dispatch-details > summary',
            );

            if (!actionBar || !lastControl) {
                return null;
            }

            return {
                actionBarTop: actionBar.getBoundingClientRect().top,
                lastControlBottom: lastControl.getBoundingClientRect().bottom,
            };
        });
        expect(mobileBottomSafety).not.toBeNull();
        expect(mobileBottomSafety?.lastControlBottom).toBeLessThanOrEqual(
            mobileBottomSafety?.actionBarTop ?? 0,
        );

        await page.goto(new URL(page.url()).pathname);
        await page
            .getByRole('button', { name: 'More dispatch actions' })
            .click();
        await page.getByRole('menuitem', { name: 'Cancel dispatch…' }).click();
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
        await cancelDialog
            .getByRole('button', { name: 'Cancel dispatch' })
            .click();
        await expect(cancelDialog.getByRole('alert')).toBeVisible();
        await cancelDialog
            .getByRole('button', { name: 'Keep dispatch' })
            .click();
        await expect(cancelDialog).toBeHidden();

        const results = await new AxeBuilder({ page }).analyze();
        expect(results.violations).toEqual([]);
    });

    test('dispatch candidate filters expose driver, vehicle, and tower crane paths', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.dispatcher, fixtures.password);
        await page.goto(
            `/operations/dispatch-jobs/${fixtures.job_id}#crew-candidates`,
        );

        await expect(
            page
                .getByRole('button', { name: 'Check licensed drivers' })
                .first(),
        ).toBeVisible();
        await page
            .getByRole('button', { name: 'Check licensed drivers' })
            .first()
            .click();
        await expect(page.getByLabel('Filter personnel type')).toHaveValue(
            'driver',
        );
        // A category with candidates is its own group; an empty one is named
        // in a single sentence.
        const category = (label: string) =>
            page
                .getByRole('group', { name: label })
                .or(
                    page.getByText(
                        `No ${label.toLowerCase()} are available for this window.`,
                    ),
                );
        await expect(category('Drivers')).toBeVisible();

        const assetFilter = page.getByLabel('Filter asset type');
        await assetFilter.selectOption('vehicle');
        await expect(category('Vehicles')).toBeVisible();
        await assetFilter.selectOption('tower_crane');
        await expect(category('Tower cranes')).toBeVisible();
        await expect(
            page.getByText(/Show eligible only \(.*on this page\)/).first(),
        ).toBeVisible();
    });

    test('dispatch details hand off to assignment setup with a return path', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.dispatcher, fixtures.password);
        await page.goto('/?view=dispatch&dispatch_workspace=classic');
        await page.getByRole('button', { name: /R6-BROWSER-001/ }).click();

        const assignResources = page
            .getByRole('link', { name: /Assign resources|Manage assignments/ })
            .first();
        await expect(assignResources).toBeVisible();
        await expect(assignResources).toHaveAttribute(
            'href',
            /return_to=%2F%3Fdispatch_workspace%3Dclassic%26view%3Ddispatch/,
        );
        await assignResources.click();
        await expect(
            page.getByRole('region', { name: 'Readiness checks' }),
        ).toBeVisible();

        await page.getByRole('link', { name: 'Back to dispatch' }).click();
        await expect(page).toHaveURL(/dispatch_workspace=classic/);
        await expect(page).toHaveURL(/view=dispatch/);
    });

    test('operational attention presents a prioritized, filterable action queue', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.dispatcher, fixtures.password);
        await page.goto('/?view=dispatch&dispatch_workspace=classic');
        await page
            .getByRole('button', { name: /Operational attention/ })
            .click();

        await expect(
            page.getByRole('heading', {
                name: 'Operational attention',
            }),
        ).toBeVisible();
        await expect(
            page.getByRole('tablist', {
                name: 'Operational attention filters',
            }),
        ).toBeVisible();
        await expect(
            page.getByRole('tab', { name: /All attention/ }),
        ).toHaveAttribute('aria-selected', 'true');
        await expect(
            page.getByRole('heading', { name: /items? to review/ }),
        ).toBeVisible();
        await expect(
            page.locator('[data-conflict-row="true"]'),
        ).not.toHaveCount(0);

        const attentionOrder = await page
            .locator('[data-conflict-row="true"]')
            .evaluateAll((rows) =>
                rows.map((row) => ({
                    severity: row.getAttribute('data-attention-severity') ?? '',
                    scheduledAt:
                        row.getAttribute('data-attention-scheduled-at') ?? '',
                    priority: row.getAttribute('data-attention-priority') ?? '',
                    id: row.getAttribute('data-attention-id') ?? '',
                })),
            );
        const severityRank = { danger: 0, warning: 1, info: 2 } as const;
        const priorityRank = { emergency: 0, priority: 1, routine: 2 } as const;
        const expectedOrder = [...attentionOrder].sort((left, right) => {
            const severityDifference =
                severityRank[left.severity as keyof typeof severityRank] -
                severityRank[right.severity as keyof typeof severityRank];

            if (severityDifference !== 0) {
                return severityDifference;
            }

            const leftSchedule = left.scheduledAt
                ? Date.parse(left.scheduledAt)
                : Number.MAX_SAFE_INTEGER;
            const rightSchedule = right.scheduledAt
                ? Date.parse(right.scheduledAt)
                : Number.MAX_SAFE_INTEGER;
            const normalizedLeftSchedule = Number.isNaN(leftSchedule)
                ? Number.MAX_SAFE_INTEGER
                : leftSchedule;
            const normalizedRightSchedule = Number.isNaN(rightSchedule)
                ? Number.MAX_SAFE_INTEGER
                : rightSchedule;

            if (normalizedLeftSchedule !== normalizedRightSchedule) {
                return normalizedLeftSchedule - normalizedRightSchedule;
            }

            const priorityDifference =
                (priorityRank[left.priority as keyof typeof priorityRank] ??
                    3) -
                (priorityRank[right.priority as keyof typeof priorityRank] ??
                    3);

            return priorityDifference !== 0
                ? priorityDifference
                : left.id.localeCompare(right.id);
        });
        expect(attentionOrder).toEqual(expectedOrder);

        const allTab = page.getByRole('tab', { name: /All attention/ });
        await allTab.focus();
        await page.keyboard.press('ArrowRight');
        await expect(page.getByRole('tab', { name: /Overlaps/ })).toBeFocused();
        await expect(
            page.getByText('Overlaps checks are clear', { exact: true }),
        ).toBeVisible();
        await expect(
            page.getByLabel('Operational attention status'),
        ).toContainText('operational attention');

        const unassignedTab = page.getByRole('tab', { name: /Unassigned/ });
        await unassignedTab.click();
        await expect(unassignedTab).toHaveAttribute('aria-selected', 'true');
        await expect(
            page.getByRole('link', { name: /Assign resources for/ }).first(),
        ).toBeVisible();
        await page
            .getByRole('link', { name: /Assign resources for/ })
            .first()
            .click();
        await expect(page).toHaveURL(/\/operations\/dispatch-jobs\/\d+/);
        await expect(
            page.getByRole('region', { name: 'Readiness checks' }),
        ).toBeVisible();
    });

    test('operational attention remains usable at mobile and desktop widths', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.dispatcher, fixtures.password);

        for (const width of [390, 1280]) {
            await page.setViewportSize({ width, height: 844 });
            await page.goto('/?view=dispatch&dispatch_workspace=classic');
            await page
                .getByRole('button', { name: /Operational attention/ })
                .click();

            await expect(
                page.locator('[data-conflict-row="true"]').first(),
            ).toBeVisible();
            const hasHorizontalOverflow = await page.evaluate(
                () => document.documentElement.scrollWidth > window.innerWidth,
            );
            expect(hasHorizontalOverflow).toBe(false);
        }

        const results = await new AxeBuilder({ page }).analyze();
        expect(results.violations).toEqual([]);
    });

    test('assignment workspace stays usable across mobile, tablet, and desktop widths', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.dispatcher, fixtures.password);

        for (const width of [320, 390, 768, 1280]) {
            await page.setViewportSize({ width, height: 844 });
            await page.goto(
                `/operations/dispatch-jobs/${fixtures.job_id}#assignment-summary`,
            );
            // The same address again only moves to the anchor, so start afresh.
            await page.reload();

            await expect(page.locator('#assignment-summary')).toBeAttached();

            const documentWidth = await page.evaluate(
                () => document.documentElement.scrollWidth,
            );
            expect(documentWidth).toBeLessThanOrEqual(width + 10);

            // Below 1024px the action moves to the fixed bar.
            if (width < 1024) {
                await expect(
                    page.locator('#mobile-assignment-action-bar'),
                ).toBeVisible();
                await page
                    .getByRole('button', { name: /Show checklist/ })
                    .click();
                await expect(
                    page.getByRole('region', { name: 'Readiness checks' }),
                ).toBeVisible();
            } else {
                await expect(
                    page.getByRole('region', { name: 'Readiness checks' }),
                ).toBeVisible();
                await expect(
                    page.locator('#mobile-assignment-action-bar'),
                ).toBeHidden();
                await expect(
                    page
                        .getByRole('region', { name: 'Assignment summary' })
                        .getByRole('button', {
                            name: /Save assignment|Activate dispatch/,
                        }),
                ).toBeVisible();
            }
        }

        const results = await new AxeBuilder({ page }).analyze();
        expect(results.violations).toEqual([]);
    });

    test('saved draft assignments go straight to activation with no approval step', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await page.setViewportSize({ width: 390, height: 844 });
        await signIn(page, fixtures.users.dispatcher, fixtures.password);
        await page.goto(
            `/operations/dispatch-jobs/${fixtures.activation_job_id}#assignment-summary`,
        );

        const summary = page.getByRole('region', {
            name: 'Assignment summary',
        });
        await expect(
            summary.locator('[data-assignment-state="saved"]'),
        ).toHaveCount(2);

        const actionBar = page.locator('#mobile-assignment-action-bar');
        await expect(actionBar).toContainText('Saved');
        await expect(
            actionBar.getByRole('button', { name: 'Activate dispatch' }),
        ).toBeVisible();
        await expect(page.locator('main').getByText(/approval/i)).toHaveCount(
            0,
        );
    });
});
