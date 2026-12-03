import { expect } from '@playwright/test';
import { test } from './helpers/headerClosure';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

for (const { width, height, theme, startingMl, initialCopy, milestones } of [
  {
    width: 1280, height: 900, theme: 'light', startingMl: 0, initialCopy: '今天还没有喝水',
    milestones: [[100, '水分摄入不足'], [500, '水分摄入不足'], [1000, '已喝 1000 ml']],
  },
  {
    width: 390, height: 844, theme: 'light', startingMl: 401, initialCopy: '水分摄入不足',
    milestones: [[501, '已喝 501 ml']],
  },
  {
    width: 430, height: 932, theme: 'dark', startingMl: 901, initialCopy: '已喝 901 ml',
    milestones: [[1001, '水分摄入过量']],
  },
  {
    width: 390, height: 460, theme: 'dark', startingMl: 0, initialCopy: '今天还没有喝水',
    milestones: [[100, '水分摄入不足']],
  },
] as const) {
  test(`Calendar hydration check-in and undo at ${width}×${height} in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await unlockWithDefaults(page);
    await page.addInitScript(({ startingMl }) => {
      const now = new Date();
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      localStorage.setItem('lunartide-hydration-v1', JSON.stringify({
        version: 3,
        state: {
          entries: [
            { id: 'yesterday', dateKey: yesterday.toLocaleDateString('sv-SE'), amountMl: 1500, recordedAt: yesterday.getTime(), source: 'quick_add' },
            ...(startingMl > 0
              ? [{ id: 'today', dateKey: now.toLocaleDateString('sv-SE'), amountMl: startingMl, recordedAt: now.getTime() - 1000, source: 'custom' }]
              : []),
          ],
          settings: { dailyGoalMl: 1500, quickAmounts: [200, 250, 500] },
          legacyAppWaterMigrationVersion: 1,
        },
      }));
    }, { startingMl });
    await page.goto('/calendar', { waitUntil: 'domcontentloaded' });
    await prepareInteractiveApp(page);
    await expect(page).toHaveURL(/\/calendar$/);

    const root = page.locator('html');
    const themeToggle = page.getByTestId('capsule-status').locator('.stb-right button');
    if (await root.getAttribute('data-theme') !== theme) await themeToggle.click();
    await expect(root).toHaveAttribute('data-theme', theme);

    const capsule = page.getByTestId('top-utility-main');
    const status = capsule.locator('.obs-value');
    await expect(status).toHaveText(initialCopy);
    await capsule.click();

    const panel = page.getByRole('dialog', { name: '喝水', exact: true });
    await expect(panel).toHaveAttribute('data-motion', 'open');
    await expect(panel).not.toHaveAttribute('aria-modal', 'true');
    await expect(page.locator('.rp-desktop-overlay, .rp-backdrop, .dt-sheet-overlay, .dt-sheet-backdrop, #root[inert]')).toHaveCount(0);
    await expect(panel).toHaveCSS('backdrop-filter', 'none');
    await expect(panel).toHaveCSS('border-top-left-radius', '32px');
    const opacity = await panel.evaluate(element => {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d')!;
      context.fillStyle = getComputedStyle(element).backgroundColor;
      context.fillRect(0, 0, 1, 1);
      return context.getImageData(0, 0, 1, 1).data[3] / 255;
    });
    expect(opacity).toBeCloseTo(theme === 'light' ? 0.66 : 0.84, 2);
    await expect(panel.locator('.rp-protocol-title')).toHaveCount(0);
    const face = panel.getByRole('tab', { name: '飲水', exact: true }).getByText('╹▽╹', { exact: true });
    await expect(face).toBeVisible();
    const panelBox = (await panel.boundingBox())!;
    const faceBox = (await face.boundingBox())!;
    expect(panelBox.x).toBeGreaterThanOrEqual(0);
    expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(width);
    expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(height);
    expect(panelBox.height).toBeCloseTo(panelBox.width, 0);
    if (height === 460) expect(panelBox.width).toBeLessThan(width - 24);
    expect(Math.abs(faceBox.x + faceBox.width / 2 - (panelBox.x + panelBox.width / 2))).toBeLessThan(1);
    const closeBox = (await panel.getByRole('button', { name: '關閉' }).boundingBox())!;
    expect(panelBox.x + panelBox.width - (closeBox.x + closeBox.width)).toBeLessThan(16);
    await expect(panel.getByTestId('hyd-summary')).toHaveCount(0);

    /* Record surface: the 2.5D cup replaces the CSS vessel, everything else is
       the unchanged pre-integration contract — one 72×72 face check-in, one
       face undo, and the intake read-out inside the vessel. */
    const cup = panel.getByTestId('hydration-cup');
    const checkIn = panel.getByRole('button', { name: '記錄飲水 100 ml', exact: true });
    await expect(checkIn).toHaveText('ᗜࡇᗜ');
    await expect(checkIn).toHaveCSS('border-top-left-radius', '50%');
    const checkInBox = (await checkIn.boundingBox())!;
    expect(checkInBox.width).toBe(72);
    expect(checkInBox.height).toBe(72);
    expect(Math.abs(checkInBox.x + checkInBox.width / 2 - (panelBox.x + panelBox.width / 2))).toBeLessThan(6);

    const undo = panel.getByRole('button', { name: '撤回最後一筆飲水', exact: true });
    await expect(undo).toHaveText('ºωº');
    await expect(undo).not.toHaveAttribute('title');
    if (startingMl === 0) await expect(undo).toBeDisabled();

    const expectIntake = async (ml: number) => {
      await expect(cup).toHaveAttribute('data-ml', String(ml));
      await expect(cup).toContainText(`${ml} ml`);
    };
    const expectStatus = async (ml: number, copy: string) => {
      await expectIntake(ml);
      await expect(status).toHaveText(copy);
    };
    await expectStatus(startingMl, initialCopy);

    let recordedMl: number = startingMl;
    for (const [ml, copy] of milestones) {
      for (; recordedMl < ml; recordedMl += 100) await checkIn.click();
      await expectStatus(ml, copy);
    }

    const readEntries = () => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-hydration-v1')!).state.entries);
    const entries = await readEntries();
    const baselineCount = startingMl > 0 ? 2 : 1;
    const addedAmounts = entries.slice(baselineCount).map((entry: { amountMl: number }) => entry.amountMl);
    expect(addedAmounts).toEqual(Array((recordedMl - startingMl) / 100).fill(100));

    for (; recordedMl > startingMl; recordedMl -= 100) {
      await undo.click();
      await expectIntake(recordedMl - 100);
    }
    await expectStatus(startingMl, initialCopy);
    expect(await readEntries()).toEqual(entries.slice(0, baselineCount));
    if (startingMl === 0) await expect(undo).toBeDisabled();

    await expect(panel.getByText('飲水設定', { exact: true })).toHaveCount(0);
    await expect(panel.getByText('快捷補水', { exact: true })).toHaveCount(0);
    await expect(panel.getByText('今日紀錄', { exact: true })).toHaveCount(0);
    await expect(panel.getByTestId('hydration-tab').getByRole('button')).toHaveCount(2);
    await expect(panel.getByTestId('hyd-entry-list')).toHaveCount(0);

    await panel.getByRole('button', { name: '關閉' }).focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#daily-status-surface')).toHaveCount(0);
    await expect(capsule).toBeFocused();

    await capsule.click();
    await expect(panel).toBeVisible();
    await themeToggle.click();
    await expect(root).toHaveAttribute('data-theme', theme === 'light' ? 'dark' : 'light');
    await expect(page.locator('#daily-status-surface')).toHaveCount(0);
  });
}
