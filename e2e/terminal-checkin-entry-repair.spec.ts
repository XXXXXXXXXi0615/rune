import { expect, test, type Page } from '@playwright/test';

/**
 * Terminal check-in entry repair — limited Life OS reopen.
 *
 * Root cause: the canonical entry exists and the dialog works, but the only
 * action lived below the tabs/legacy block, outside the first viewport. The
 * additive top entry calls the same `onOpenCheckin` and the same owner.
 */

const seed = (page: Page) => page.addInitScript(() => {
  if (sessionStorage.getItem('__checkin_entry_seeded')) return;
  sessionStorage.setItem('__checkin_entry_seeded', '1');
  localStorage.clear();
  localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false } }, version: 0 }));
  sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  sessionStorage.setItem('lunartide_session', 'true');
});

async function openTerminal(page: Page) {
  await page.goto('/tidewatch');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('life-os-today')).toBeVisible();
  await page.evaluate(() => document.querySelector<HTMLElement>('.app-main')?.scrollTo(0, 0));
}

for (const viewport of [{ width: 320, height: 720 }, { width: 390, height: 844 }, { width: 430, height: 932 }]) {
  test(`${viewport.width}px: the check-in entry is visible, canonical and duplicate-safe`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seed(page);
    await openTerminal(page);

    const inline = page.getByTestId('life-os-checkin-inline');
    await expect(inline).toBeVisible();
    await expect(inline).toBeInViewport();
    expect((await inline.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByTestId('life-os-checkin-entry')).toHaveAttribute('data-state', 'pending');
    await expect(inline).toContainText('簽到／報備');

    expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state?.records || []).length)).toBe(0);

    await inline.click();
    const dialog = page.getByRole('dialog', { name: '簽到', exact: true });
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('report-action').click();
    await expect(dialog.getByTestId('report-today-result')).toBeVisible();
    await dialog.getByRole('button', { name: '關閉簽到浮窗', exact: true }).click();

    await expect(page.getByTestId('life-os-checkin-entry')).toHaveAttribute('data-state', 'done');
    await expect(inline).toContainText('查看報備');
    await expect(page.getByTestId('life-os-checkin')).toContainText('已簽到');
    expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state?.records || []).length)).toBe(1);

    // Reopen after completion: no second sign-in action and no duplicate record.
    await inline.click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('report-action')).toHaveCount(0);
    await dialog.getByRole('button', { name: '關閉簽到浮窗', exact: true }).click();
    expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state?.records || []).length)).toBe(1);

    // The canonical Life OS review now shows the real check-in event.
    await page.getByTestId('life-os-tab-review').click();
    await expect(page.getByTestId('life-os-panel-review')).toContainText('完成報備');

    // Reload keeps the canonical record and the done presentation.
    await page.reload();
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByTestId('life-os-checkin-entry')).toHaveAttribute('data-state', 'done');
    await expect(page.getByTestId('life-os-checkin-inline')).toContainText('查看報備');
    expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state?.records || []).length)).toBe(1);
  });
}
