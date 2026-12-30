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

/** A local calendar day, counted from today, as the desk's address takes it. */
function deskDate(daysAhead: number): string {
    const date = new Date();
    date.setDate(date.getDate() + daysAhead);

    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Finds a seeded dispatch on its day and opens its review panel. */
async function openOnDesk(
    page: Page,
    reference: string,
    daysAhead: number,
): Promise<Locator> {
    await page.goto(
        `/?view=dispatch&dispatch_date=${deskDate(daysAhead)}&dispatch_q=${reference}`,
    );
    await page
        .getByRole('region', { name: 'Dispatch list' })
        .getByRole('button', { name: new RegExp(reference) })
        .click();

    return page.getByRole('region', { name: 'Dispatch details' });
}

/** How many different dispatches have a bar on the day board. */
async function scheduledOnBoard(board: Locator): Promise<number> {
    const titles = await board
        .locator('button[title]')
        .evaluateAll((bars) =>
            bars.map((bar) => (bar.getAttribute('title') ?? '').split(':')[0]),
        );

    return new Set(titles).size;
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
        await page.goto('/?view=reports&report=exports');
        await expect(
            page.getByRole('heading', { name: /Reports/i }),
        ).toBeVisible();
        const files = page.getByRole('list', { name: 'Generated files' });
        const restrictedRow = files
            .getByRole('listitem')
            .filter({ hasText: 'XLSX' });
        await expect(
            restrictedRow.getByText('Owner or admin only', { exact: true }),
        ).toBeVisible();
        await expect(
            restrictedRow.getByRole('link', { name: /^Download/ }),
        ).toHaveCount(0);
        expect(
            await files.getByRole('link', { name: /^Download/ }).count(),
        ).toBeGreaterThanOrEqual(2);
        const csvUrl = (await files
            .getByRole('link', { name: /^Download .* csv$/i })
            .first()
            .getAttribute('href')) as string;
        const pdfUrl = (await files
            .getByRole('link', { name: /^Download .* pdf$/i })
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

        const trigger = page.getByRole('button', { name: /^Filter assets/ });
        await expect(trigger).toHaveAccessibleName('Filter assets');
        await trigger.click();

        const filters = page.getByRole('group', { name: 'Fleet filters' });
        await filters.getByRole('button', { name: /Mobile cranes/ }).click();
        await expect(
            page.getByRole('button', {
                name: 'Remove filter: Mobile cranes',
            }),
        ).toBeVisible();

        await trigger.click();
        await page.keyboard.press('Escape');
        await expect(trigger).toBeFocused();
        await expect(filters).toBeHidden();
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
            .getByRole('group', { name: 'Fleet view' })
            .getByRole('button', { name: 'Map', exact: true })
            .click();
        await expect(page).toHaveURL(/asset_view=map/);

        await page
            .getByRole('group', { name: 'Fleet view' })
            .getByRole('button', { name: 'List', exact: true })
            .click();
        await page.getByRole('button', { name: 'Filter assets' }).click();
        await page
            .getByRole('group', { name: 'Fleet filters' })
            .getByRole('button', { name: /Mobile cranes/ })
            .click();
        await expect(
            page.getByRole('button', {
                name: 'Remove filter: Mobile cranes',
            }),
        ).toBeVisible();

        await page
            .getByRole('group', { name: 'Fleet view' })
            .getByRole('button', { name: 'Map', exact: true })
            .click();
        await expect(page).toHaveURL(/asset_category=mobile_cranes/);
        await page
            .getByRole('group', { name: 'Fleet view' })
            .getByRole('button', { name: 'List', exact: true })
            .click();
        await expect(
            page.getByRole('button', { name: 'Remove filter: Mobile cranes' }),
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
            page.getByRole('heading', { name: 'AI advice is running' }),
        ).toBeVisible();
        await page.getByText('Recommendation decision history').click();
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

        // The decision reloads the page, which closes the history again.
        const firstRetry = page.getByRole('button', { name: 'Retry' }).first();
        await expect(async () => {
            if (!(await firstRetry.isVisible())) {
                await page.getByText('Recommendation decision history').click();
            }

            await expect(firstRetry).toBeVisible({ timeout: 3_000 });
        }).toPass({ timeout: 30_000 });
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
        const details = await openOnDesk(page, 'R6-BROWSER-010', 3);

        await expect(
            details.getByText('R6-BROWSER-010', { exact: true }),
        ).toBeVisible();
        await expect(
            details.getByRole('heading', {
                name: 'Independent GPT advisory review lift',
            }),
        ).toBeVisible();
        await expect(details.getByText('Draft', { exact: true })).toBeVisible();

        await details.getByRole('button', { name: 'Review →' }).click();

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
            details.getByRole('button', {
                name: 'Assign crew & equipment',
                exact: true,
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
            await page.goto(
                '/?section=dispatch&dispatch_mode=calendar&dispatch_period=day',
                { waitUntil: 'domcontentloaded' },
            );

            const board = page.getByRole('region', {
                name: /^Daily schedule for /,
            });
            const date = page.getByRole('group', { name: 'Schedule date' });
            const dayWords = date.locator('label');
            const backToToday = date.getByRole('button', {
                name: 'Today',
                exact: true,
            });

            await expect(board).toBeVisible();
            await expect(
                page
                    .getByRole('group', { name: 'Schedule display' })
                    .getByRole('button', { name: 'Day', exact: true }),
            ).toHaveAttribute('aria-pressed', 'true');
            await expect(dayWords).toContainText('Today');
            await expect(
                date.getByRole('button', { name: 'Previous day' }),
            ).toBeVisible();
            await expect(
                date.getByRole('button', { name: 'Next day' }),
            ).toBeVisible();
            await expect(backToToday).toHaveCount(0);
            await expect.poll(() => scheduledOnBoard(board)).toBe(1);

            await date.getByRole('button', { name: 'Next day' }).click();

            await expect(dayWords).not.toContainText('Today');
            await expect
                .poll(async () =>
                    [3, 4].includes(await scheduledOnBoard(board)),
                )
                .toBe(true);
            await expect(
                board.getByText(/Browser Crane Operator|Browser Driver/),
            ).toBeVisible();
            await expect(
                board.getByText('Browser Manager', { exact: true }),
            ).toHaveCount(0);
            await expect(
                board.getByText('Browser Admin', { exact: true }),
            ).toHaveCount(0);

            await backToToday.click();
            await expect(dayWords).toContainText('Today');
            await expect.poll(() => scheduledOnBoard(board)).toBe(1);
        });

        test('schedule board provides week and month planning views', async ({
            page,
        }) => {
            const fixtures = browserFixtures();

            await signIn(page, fixtures.users.dispatcher, fixtures.password);
            await page.goto(
                '/?view=dispatch&dispatch_mode=calendar&dispatch_period=day',
                { waitUntil: 'domcontentloaded' },
            );

            const display = page.getByRole('group', {
                name: 'Schedule display',
            });
            const date = page.getByRole('group', { name: 'Schedule date' });
            const backToToday = date.getByRole('button', {
                name: 'Today',
                exact: true,
            });
            const week = display.getByRole('button', {
                name: 'Week',
                exact: true,
            });

            await week.click();
            await expect(week).toHaveAttribute('aria-pressed', 'true');
            await expect(
                page.getByRole('region', { name: 'Week board' }),
            ).toBeVisible();
            await expect(
                page.getByRole('grid', {
                    name: 'Dispatches by unit and day',
                }),
            ).toBeVisible();
            await expect(backToToday).toHaveCount(0);

            await date.getByRole('button', { name: 'Next week' }).click();
            await date.getByRole('button', { name: 'Next week' }).click();
            await expect(
                date.getByRole('button', { name: 'Previous week' }),
            ).toBeVisible();
            await backToToday.click();
            await expect(backToToday).toHaveCount(0);

            const month = display.getByRole('button', {
                name: 'Month',
                exact: true,
            });
            await month.click();
            await expect(month).toHaveAttribute('aria-pressed', 'true');
            await expect(
                page.getByRole('region', { name: 'Month calendar' }),
            ).toBeVisible();
            await expect(
                page.getByRole('grid', { name: 'Dispatches by day' }),
            ).toBeVisible();

            await date.getByRole('button', { name: 'Next month' }).click();
            await expect(
                date.getByRole('button', { name: 'Previous month' }),
            ).toBeVisible();
            await expect(backToToday).toBeVisible();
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
        const details = await openOnDesk(page, 'R6-BROWSER-001', 1);

        await details
            .getByRole('button', {
                name: 'Assign crew & equipment',
                exact: true,
            })
            .click();
        await expect(page).toHaveURL(/\/operations\/dispatch-jobs\/\d+/);
        const returnTo = new URL(page.url()).searchParams.get('return_to');
        expect(returnTo).toMatch(/^\/\?/);
        expect(returnTo).toContain('view=dispatch');
        expect(returnTo).toContain('dispatch_q=R6-BROWSER-001');
        expect(returnTo).toMatch(/dispatch_job=\d+/);
        await expect(
            page.getByRole('region', { name: 'Readiness checks' }),
        ).toBeVisible();

        // The first step closes the assign view, the second returns to the desk.
        await page.getByRole('link', { name: 'Back to dispatch' }).click();
        await expect(
            page.getByRole('heading', { name: 'Assign crew & equipment' }),
        ).toHaveCount(0);
        await page.getByRole('link', { name: 'Back to dispatch' }).click();
        await expect(page).toHaveURL(/view=dispatch/);
        await expect(page).toHaveURL(/dispatch_q=R6-BROWSER-001/);
        await expect(
            page.getByRole('region', { name: 'Dispatch details' }),
        ).toBeVisible();
    });

    test('operational attention presents a prioritized, filterable action queue', async ({
        page,
    }) => {
        const fixtures = browserFixtures();

        await signIn(page, fixtures.users.dispatcher, fixtures.password);
        const answer = page.waitForResponse(
            (response) =>
                response.url().includes('/operations/dispatch-desk/jobs') &&
                response.url().includes('attention=1'),
        );
        await page.goto('/?view=dispatch&dispatch_attention=1');
        const { jobs, total } = (await (await answer).json()) as {
            jobs: Array<{
                id: number;
                reference: string;
                scheduled_start: string | null;
            }>;
            total: number;
        };

        const filter = page.getByRole('button', { name: /^Needs attention/ });
        const list = page.getByRole('region', { name: 'Dispatch list' });
        const rows = list.locator('button[id^="dispatch-row-"]');
        await expect(filter).toHaveAttribute('aria-pressed', 'true');
        await expect(
            list.getByText('Needs attention · all dates'),
        ).toBeVisible();
        await expect(rows).not.toHaveCount(0);
        // One number, said the same way by the filter and the list.
        await expect(filter).toContainText(`Needs attention ${total}`);
        await expect(
            page.getByRole('status').filter({ hasText: 'across all dates' }),
        ).toContainText(String(total));

        // Soonest first, then by reference.
        const startOf = (value: string | null) =>
            value ? Date.parse(value) : Number.MAX_SAFE_INTEGER;
        const expected = [...jobs]
            .sort(
                (left, right) =>
                    startOf(left.scheduled_start) -
                        startOf(right.scheduled_start) ||
                    left.reference.localeCompare(right.reference),
            )
            .map((job) => `dispatch-row-${job.id}`);
        expect(
            await rows.evaluateAll((buttons) => buttons.map((row) => row.id)),
        ).toEqual(expected);

        const search = page.getByLabel('Search dispatches');
        await search.fill('NOTHING-MATCHES-THIS');
        await expect(
            list.getByText('No dispatches match these filters'),
        ).toBeVisible();
        await search.fill('');
        await expect(rows).not.toHaveCount(0);

        await list
            .getByRole('row')
            .filter({ hasText: /Needs (more )?(crew|equipment)/ })
            .first()
            .getByRole('button')
            .click();
        await page
            .getByRole('region', { name: 'Dispatch details' })
            .getByRole('button', {
                name: 'Assign crew & equipment',
                exact: true,
            })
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
            await page.goto('/?view=dispatch&dispatch_attention=1');

            const row = page
                .getByRole('region', { name: 'Dispatch list' })
                .locator('button[id^="dispatch-row-"]')
                .first();
            await expect(row).toBeVisible();
            await row.click();
            await expect(
                page.getByRole('region', { name: 'Dispatch details' }),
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
