import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Calendar C0 shell contract — revalidated for Calendar C2 (Surface
 * Consolidation).
 *
 * C0 retired the cycle dashboard and the top Canvas entry while keeping the
 * right-rail Canvas owner. C2 then retired the Full Canvas workspace (the rail
 * Canvas is the Quick Float only) and the 結算 rail surface (the immutable
 * settlement data stays in `features/calendar/dailySettlement.ts`). The tests
 * below assert the current contract; the retired surfaces are asserted absent.
 */

const DATE = '2026-09-12';

async function boot(page: Page, path = `/calendar?date=${DATE}`) {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await unlockWithDefaults(page);
  await page.goto(path, { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
  return errors;
}

const rail = (page: Page) => page.getByRole('navigation', { name: '日曆工具' });

/** C2: the rail Canvas opens the Quick Float — the only canvas presentation. */
async function openQuickFloat(page: Page) {
  await rail(page).getByRole('button', { name: '畫布' }).click();
  const float = page.getByTestId('canvas-quick-float');
  await expect(float).toBeVisible();
  return float;
}

test('C0 retires the cycle dashboard and top Canvas entry while retaining the right-rail Canvas owner', async ({ page }) => {
  const errors = await boot(page);
  await expect(page.locator('.timehub-title-block')).toHaveText('日曆');
  await expect(page.locator('.timehub-canvas-btn')).toHaveCount(0);
  expect(await rail(page).getByRole('button').allTextContents()).toEqual(['日程', '畫布', '身體', '生活']);
  await expect(rail(page).getByRole('button', { name: '週期' })).toHaveCount(0);
  await page.goto(`/calendar?date=${DATE}&view=cycle`, { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('cycle-workspace')).toHaveCount(0);
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible();
  await page.goto('/health/cycle', { waitUntil: 'commit' });
  await expect(page).toHaveURL(/\/calendar\?action=period/);
  await expect(page.getByTestId('period-record-sheet')).toBeVisible();
  expect(errors).toEqual([]);
});

test('C0+C2 Canvas selection, drag persistence and deletion use the existing document owner', async ({ page }) => {
  const errors = await boot(page);
  const float = await openQuickFloat(page);
  await float.getByRole('button', { name: '貼紙' }).click();
  await page.getByRole('menuitem', { name: '星星貼紙', exact: true }).click();
  const item = float.locator('.calendar-canvas-element.is-sticker').first();
  await expect(item).toBeVisible();
  await item.click();
  await expect(item).toHaveClass(/is-selected/);

  const before = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state;
    return state.calendarDayElements.find((entry: { dateKey: string; deletedAt?: number }) => entry.dateKey === '2026-09-12' && !entry.deletedAt);
  });
  const box = await item.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2 + 40, box!.y + box!.height / 2 + 34, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state;
    return state.calendarDayElements.find((entry: { dateKey: string; deletedAt?: number }) => entry.dateKey === '2026-09-12' && !entry.deletedAt);
  })).not.toMatchObject({ x: before.x, y: before.y });

  await page.reload();
  await prepareInteractiveApp(page);
  const reloadedFloat = await openQuickFloat(page);
  const reloadedItem = reloadedFloat.locator('.calendar-canvas-element.is-sticker').first();
  await expect(reloadedItem).toBeVisible();
  await reloadedItem.click();
  await expect(reloadedItem).toHaveClass(/is-selected/);
  await reloadedFloat.getByRole('button', { name: '刪除', exact: true }).click();
  await expect(reloadedFloat.locator('.calendar-canvas-element.is-sticker')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('C2 removes the settlement rail surface and keeps the Full Canvas unreachable', async ({ page }) => {
  const errors = await boot(page);
  await expect(page.getByTestId('calendar-utility-panel')).not.toContainText('日期依目前裝置時區計算');

  // No settlement rail entry, no settlement panel, no receipt dialog.
  await expect(rail(page).getByRole('button', { name: '結算' })).toHaveCount(0);
  await page.goto(`/calendar?date=${DATE}&utility=settlement`, { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('settlement-summary-slot')).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: '今日結算票根' })).toHaveCount(0);
  // The retired utility parameter falls back to the canonical docked mode.
  await expect(page.getByTestId('calendar-utility-panel')).toHaveAttribute('data-utility', 'schedule');

  // No user-facing transition into a full canvas remains.
  await expect(page.getByRole('button', { name: '展開畫布' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '打開當日畫布' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: '當日畫布工作區' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
