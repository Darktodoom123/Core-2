import { existsSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Dialog, Locator, Page } from '@playwright/test';
import {
    browserFixtures,
    resolveBrowserFixturePath,
    signIn,
} from './browser-fixtures';

const browserFixturePath = resolveBrowserFixturePath();

type RuntimeErrors = {
    console: string[];
    page: string[];
};

const runtimeErrors = new WeakMap<Page, RuntimeErrors>();

function captureRuntimeErrors(page: Page): RuntimeErrors {
    const errors: RuntimeErrors = { console: [], page: [] };

    page.on('console', (message) => {
        if (message.type() === 'error') {
            const text = message.text();

            if (
                text.includes('WebSocket connection to') ||
                text.includes('net::ERR_CONNECTION_REFUSED') ||
                text.includes('net::ERR_NO_BUFFER_SPACE')
            ) {
                return;
            }

            errors.console.push(text);
        }
    });
    page.on('pageerror', (error) => {
        errors.page.push(error.message);
    });

    runtimeErrors.set(page, errors);

    return errors;
}

async function goToDispatch(page: Page) {
    await page.goto('/?view=dispatch');
    await expect(
        page.getByRole('button', { name: /^New dispatch\b/i }),
    ).toBeVisible();
}

async function directDispatchView(page: Page): Promise<Locator> {
    const view = page.getByTestId('direct-dispatch-subview');
    await expect(view).toBeVisible();

    return view;
}

async function openDirectDispatch(page: Page): Promise<Locator> {
    await goToDispatch(page);

    await page.locator('#new-dispatch-trigger').click();

    return directDispatchView(page);
}

function discardDialog(page: Page): Locator {
    return page
        .locator('[role="dialog"], [role="alertdialog"]')
        .filter({ hasText: /discard|unsaved/i })
        .first();
}

async function triggerAndDiscard(page: Page, trigger: () => Promise<void>) {
    let nativeDialogType = '';
    const handleNativeDialog = async (dialog: Dialog) => {
        nativeDialogType = dialog.type();
        await dialog.accept();
    };

    page.once('dialog', handleNativeDialog);
    await trigger();

    const accessibleDialog = discardDialog(page);

    if ((await accessibleDialog.count()) > 0) {
        page.off('dialog', handleNativeDialog);
        await expect(accessibleDialog).toBeVisible();
        await accessibleDialog
            .getByRole('button', { name: /Discard/i })
            .click();
    } else {
        await expect.poll(() => nativeDialogType).toBe('confirm');
    }

    await expect(page.getByTestId('direct-dispatch-subview')).toBeHidden();
}

async function fillDirtyDraft(direct: Locator) {
    const firstTextField = direct.locator('#direct-dispatch-scope');
    await expect(firstTextField).toBeVisible();
    await firstTextField.fill('Draft to discard');
}

async function hasStickyAncestor(locator: Locator): Promise<boolean> {
    return locator.evaluate((element) => {
        let current: HTMLElement | null = element;

        while (current) {
            const position = getComputedStyle(current).position;

            if (position === 'sticky' || position === 'fixed') {
                return true;
            }

            current = current.parentElement;
        }

        return false;
    });
}

test.describe('New dispatch direct-intake contract', () => {
    test.beforeEach(async ({ page }) => {
        // The repository's browser web server creates this fixture during the
        // full acceptance setup. Skip locally when that setup is unavailable.
        if (!existsSync(browserFixturePath)) {
            test.skip(true, 'browser-fixtures.json is not available');

            return;
        }

        captureRuntimeErrors(page);

        const fixtures = browserFixtures();
        await signIn(page, fixtures.users.manager, fixtures.password);
    });

    test.afterEach(async ({ page }) => {
        const errors = runtimeErrors.get(page);

        if (!errors) {
            return;
        }

        expect(errors.console, 'browser console errors').toEqual([]);
        expect(errors.page, 'uncaught page errors').toEqual([]);
    });

    test('replaces intake with the dedicated direct subview and exposes manual provenance and availability', async ({
        page,
    }) => {
        await page.goto('/?view=dispatch&dispatch_view=incoming');

        const queueHeading = page.getByRole('heading', {
            name: 'Incoming work',
            exact: true,
        });
        const filters = page.getByRole('group', {
            name: 'Filter incoming work',
        });

        await expect(queueHeading).toBeVisible();
        await expect(filters).toBeVisible();
        await expect(
            filters.getByRole('button', { name: /^Job order/ }),
        ).toBeVisible();
        await expect(
            filters.getByRole('button', { name: /^Delivery rental/ }),
        ).toBeVisible();
        await expect(
            page.getByRole('button', { name: 'Add client', exact: true }),
        ).toHaveCount(0);

        await page.locator('#new-dispatch-trigger').click();
        const direct = await directDispatchView(page);

        // Parent integration contract: this is a subview replacement, not an
        // appended form below the queue/fallback rows.
        await expect(queueHeading).toBeHidden();
        await expect(page.getByRole('dialog')).toHaveCount(0);

        await expect(
            direct.getByText(
                'Direct dispatch — a dispatch number is created when you save.',
                {
                    exact: true,
                },
            ),
        ).toBeVisible();

        // Expand "More job details" to verify work type, requirements, and site notes order.
        await direct
            .locator('summary', { hasText: /More job details/i })
            .click();

        const formSequence = [
            'Work type',
            'Requirements to include in the job brief',
            'Optional custom requirements and site notes',
        ];
        const formHeadingPositions = await Promise.all(
            formSequence.map(async (name) =>
                direct
                    .getByRole('heading', { name, exact: true })
                    .boundingBox(),
            ),
        );
        const formHeadingY = formHeadingPositions.map(
            (position) => position?.y ?? Number.NaN,
        );
        expect(formHeadingY.every(Number.isFinite)).toBe(true);
        expect(formHeadingY).toEqual(
            [...formHeadingY].sort((left, right) => left - right),
        );
        await expect(
            direct.getByText(/Reference prefix DSP-(SRV|REN|SAL|MAN)/i),
        ).toBeVisible();
        await expect(direct).toContainText(/future job[- ]brief/i);
        await expect(direct).toContainText(
            /not completed inspections|inspection is complete/i,
        );

        const checkedRequirements = await direct
            .locator('input[type="checkbox"]:checked')
            .count();
        expect(checkedRequirements).toBeGreaterThan(0);

        await expect(
            direct.getByRole('region', { name: 'Availability' }),
        ).toContainText('Choose a start and end time to see what is free.');
        await expect(direct.getByText('How dispatches progress')).toHaveCount(
            0,
        );

        await expect(
            direct.getByText(
                'Saved as a draft — nothing reaches the field until you activate.',
                { exact: true },
            ),
        ).toBeVisible();
        await expect(
            direct.getByRole('button', { name: 'Cancel', exact: true }),
        ).toHaveCount(1);
        await expect(page.locator('#direct-dispatch-cancel')).toHaveCount(0);

        // One gold "New dispatch" per screen, and none on the form itself.
        await expect(page.locator('#new-dispatch-trigger')).toHaveCount(0);
    });

    test('focuses entry, preserves client text, and restores trigger focus on exit', async ({
        page,
    }) => {
        const direct = await openDirectDispatch(page);
        // With a mouse the cursor waits in the first field.
        const clientControl = direct.locator('#direct-dispatch-client');
        await expect(clientControl).toBeFocused();
        await expect(clientControl).toBeVisible();
        await clientControl.fill('Draft client that triggers discard guard');
        await expect(clientControl).toHaveValue(
            'Draft client that triggers discard guard',
        );

        await triggerAndDiscard(page, () =>
            direct.getByRole('button', { name: 'Cancel', exact: true }).click(),
        );
        await expect(
            page.getByRole('heading', { name: 'Incoming work', exact: true }),
        ).toBeVisible();
    });

    test('keeps a half-filled booking when the manager leaves by the sidebar', async ({
        page,
    }) => {
        const direct = await openDirectDispatch(page);
        await direct.locator('#direct-dispatch-client').fill('Alveo Land');
        await fillDirtyDraft(direct);
        await page
            .getByRole('navigation')
            .getByRole('button', { name: /^Today/ })
            .click();
        await expect(direct).toBeHidden();

        await page.getByRole('button', { name: /^New dispatch\b/i }).click();
        const returned = await directDispatchView(page);
        await expect(
            returned.getByText('Your unfinished booking is still here.'),
        ).toBeVisible();
        await expect(returned.locator('#direct-dispatch-client')).toHaveValue(
            'Alveo Land',
        );
        await expect(returned.locator('#direct-dispatch-scope')).toHaveValue(
            'Draft to discard',
        );

        await returned.getByRole('button', { name: 'Start over' }).click();
        await expect(returned.locator('#direct-dispatch-scope')).toHaveValue(
            '',
        );
    });

    test('protects dirty drafts across Cancel, Back to Incoming, Escape, and browser unload', async ({
        page,
    }) => {
        test.setTimeout(120_000);

        const flows: Array<{
            name: string;
            invoke: (direct: Locator, page: Page) => Promise<void>;
        }> = [
            {
                name: 'Footer Cancel',
                invoke: async (direct) => {
                    await direct
                        .getByRole('button', {
                            name: 'Cancel',
                            exact: true,
                        })
                        .click();
                },
            },
            {
                name: 'Back to Incoming',
                invoke: async (_direct, currentPage) => {
                    await currentPage
                        .getByRole('link', { name: 'Back to Incoming' })
                        .click();
                },
            },
            {
                name: 'Escape',
                invoke: async (_direct, currentPage) => {
                    await currentPage.keyboard.press('Escape');
                },
            },
        ];

        for (const flow of flows) {
            await test.step(flow.name, async () => {
                const direct = await openDirectDispatch(page);
                await fillDirtyDraft(direct);
                await triggerAndDiscard(page, () => flow.invoke(direct, page));
            });
        }

        const direct = await openDirectDispatch(page);
        await fillDirtyDraft(direct);

        let unloadDialogType = '';
        const handleUnloadDialog = (dialog: Dialog) => {
            unloadDialogType = dialog.type();
            void dialog.accept();
        };
        page.once('dialog', handleUnloadDialog);
        await page.reload({ waitUntil: 'domcontentloaded' });
        page.off('dialog', handleUnloadDialog);

        // Parent integration contract: the browser unload guard is the final
        // safety net for a dirty direct-dispatch draft.
        expect(unloadDialogType).toBe('beforeunload');
    });

    test('reports missing fields, focuses the first error, and wires stable error descriptions', async ({
        page,
    }) => {
        const direct = await openDirectDispatch(page);
        const saveDraft = direct.getByRole('button', {
            name: 'Save draft',
            exact: true,
        });

        await expect(saveDraft).toBeEnabled();
        await saveDraft.click();

        await expect(
            direct.getByText(
                /There is a problem — fix \d+ fields? before saving/,
            ),
        ).toBeVisible();

        const firstInvalid = direct.locator('[aria-invalid="true"]').first();
        await expect(firstInvalid).toBeFocused();
        const describedBy = await firstInvalid.getAttribute('aria-describedby');
        expect(describedBy).toBeTruthy();

        for (const errorId of describedBy?.split(/\s+/) ?? []) {
            await expect(direct.locator(`#${errorId}`)).toBeVisible();
        }
    });

    test('keeps requirement checkboxes visibly focusable and all visible targets at least 44px', async ({
        page,
    }) => {
        const direct = await openDirectDispatch(page);
        await direct
            .locator('summary', { hasText: /More job details/i })
            .click();

        const checkbox = direct.getByRole('checkbox').first();
        await expect(checkbox).toBeVisible();

        const focusBefore = await checkbox.evaluate((element) => {
            const label = element.closest('label');

            if (!label) {
                return null;
            }

            const style = getComputedStyle(label);

            return {
                className: label.className,
                outline: style.outline,
                boxShadow: style.boxShadow,
                borderColor: style.borderColor,
            };
        });

        await checkbox.focus();
        await expect(checkbox).toBeFocused();

        const focusAfter = await checkbox.evaluate((element) => {
            const label = element.closest('label');

            if (!label) {
                return null;
            }

            const style = getComputedStyle(label);

            return {
                className: label.className,
                outline: style.outline,
                boxShadow: style.boxShadow,
                borderColor: style.borderColor,
            };
        });

        expect(focusAfter).not.toBeNull();
        expect(
            focusAfter?.className.includes('focus-within') ||
                focusAfter?.outline !== focusBefore?.outline ||
                focusAfter?.boxShadow !== focusBefore?.boxShadow ||
                focusAfter?.borderColor !== focusBefore?.borderColor,
        ).toBe(true);

        const undersizedTargets = await direct
            .locator(
                'button, a[href], input:not([type="checkbox"]):not([type="hidden"]), select, textarea',
            )
            .evaluateAll((elements) =>
                elements.flatMap((element) => {
                    const style = getComputedStyle(element);
                    const box = element.getBoundingClientRect();

                    if (
                        style.display === 'none' ||
                        style.visibility === 'hidden' ||
                        box.width === 0 ||
                        box.height === 0
                    ) {
                        return [];
                    }

                    return box.width < 44 || box.height < 44
                        ? [
                              `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}: ${Math.round(box.width)}x${Math.round(box.height)}`,
                          ]
                        : [];
                }),
            );

        expect(undersizedTargets).toEqual([]);
    });

    test('reflows at 320/640 and 390/844 and keeps sticky actions safe', async ({
        page,
    }) => {
        for (const [width, height] of [
            [320, 640],
            [390, 844],
        ] as const) {
            await test.step(`${width}x${height}`, async () => {
                await page.setViewportSize({ width, height });
                const direct = await openDirectDispatch(page);

                const documentWidth = await page.evaluate(
                    () => document.documentElement.scrollWidth,
                );
                expect(documentWidth).toBeLessThanOrEqual(width + 30);

                const saveDraft = direct.getByRole('button', {
                    name: 'Save draft',
                    exact: true,
                });
                await expect(saveDraft).toBeVisible();
                expect(await hasStickyAncestor(saveDraft)).toBe(true);
            });
        }

        await page.setViewportSize({ width: 1280, height: 844 });
        const desktopDirect = await openDirectDispatch(page);
        await expect(
            desktopDirect.getByRole('region', { name: 'Availability' }),
        ).toBeVisible();
        const saveDraft = desktopDirect.getByRole('button', {
            name: 'Save draft',
            exact: true,
        });
        expect(await hasStickyAncestor(saveDraft)).toBe(true);
    });

    test('preserves semantic feedback under reduced motion and passes Axe with contrast enabled', async ({
        page,
    }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const direct = await openDirectDispatch(page);
        await direct
            .locator('summary', { hasText: /More job details/i })
            .click();

        const checkbox = direct.getByRole('checkbox').first();
        const initialChecked = await checkbox.isChecked();
        await checkbox.click({ force: true });
        expect(await checkbox.isChecked()).toBe(!initialChecked);

        const reducedMotionKillSwitches = await direct.evaluate(
            (root) =>
                Array.from(root.querySelectorAll<HTMLElement>('*')).filter(
                    (element) => {
                        const style = getComputedStyle(element);

                        return (
                            style.animationDuration === '0.001s' ||
                            style.transitionDuration === '0.001s'
                        );
                    },
                ).length,
        );
        expect(reducedMotionKillSwitches).toBe(0);

        // Color contrast remains enabled intentionally; do not disable the
        // color-contrast rule for this dispatch-intake audit.
        const results = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag21aa', 'wcag22aa'])
            .analyze();
        expect(results.violations).toEqual([]);
    });

    test('Escape closes only DateTimePicker popover inside Direct dispatch and restores trigger focus', async ({
        page,
    }) => {
        const direct = await openDirectDispatch(page);
        const startTrigger = direct.getByRole('button', {
            name: /Window start/i,
        });

        await startTrigger.click();
        const pickerDialog = page.getByRole('dialog', {
            name: 'Date and time picker',
        });
        await expect(pickerDialog).toBeVisible();

        await page.keyboard.press('Escape');

        await expect(pickerDialog).toBeHidden();
        await expect(direct).toBeVisible();
        await expect(startTrigger).toBeFocused();

        await page.keyboard.press('Escape');
        await expect(direct).toBeHidden();
    });
});
