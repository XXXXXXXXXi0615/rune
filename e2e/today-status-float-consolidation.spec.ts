import { expect, test } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

for (const width of [1440, 390]) {
  test(`one TodayStatusFloat routes all tabs and remains compact at ${width}px`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await unlockWithDefaults(page);
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await prepareInteractiveApp(page);
    const shell = page.locator('.dt-window, .dt-sheet');
    await page.getByTestId('top-utility-main').click();
    await expect(shell).toHaveCount(1);
    await expect(shell.getByRole('button', { name: '報備' }).first()).toHaveAttribute('aria-pressed', 'true');
    // C.2: the month calendar is permanent 報備 content — no history toggle.
    await expect(shell.getByTestId('report-calendar')).toBeVisible();
    await expect(page.getByRole('button', { name: '查看歷史' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '收起歷史' })).toHaveCount(0);
    await expect(page.locator('.usage-ctrl-palette')).toHaveCount(0);
    await shell.getByRole('button', { name: '飲水' }).click();
    await expect(shell.getByTestId('hydration-tab')).toBeVisible();
    await shell.getByRole('button', { name: '使用' }).click();
    await expect(shell.getByText('最近 7 天')).toBeVisible();
    await shell.getByRole('button', { name: '報備' }).first().click();
    await expect(shell.getByTestId('report-calendar')).toBeVisible();
    await shell.getByRole('button', { name: '關閉' }).click();
    await expect(shell).toHaveCount(0);
    await page.getByTestId('usage-ctrl-orb').click();
    await expect(shell.getByRole('button', { name: '使用' })).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('hydration entry opens the same float and data survives reload', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await unlockWithDefaults(page);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await prepareInteractiveApp(page);
  await page.getByRole('button', { name: '開啟今日飲水' }).click();
  const shell = page.locator('.dt-window, .dt-sheet');
  await expect(shell).toHaveCount(1);
  await expect(shell.locator('.dt-dock-tab[aria-label="飲水"]')).toHaveAttribute('aria-pressed', 'true');
  const before = await page.evaluate(() => ({
    checkin: localStorage.getItem('lunartide-check-in'),
    hydration: Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.includes('hydration'))),
  }));
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  const after = await page.evaluate(() => ({
    checkin: localStorage.getItem('lunartide-check-in'),
    hydration: Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.includes('hydration'))),
  }));
  expect(after).toEqual(before);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const width of [1440, 390]) {
  test(`focus returns to each actual opener at ${width}px`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await unlockWithDefaults(page);
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await prepareInteractiveApp(page);
    const shell = page.getByRole('dialog', { name: '今日狀態' });
    for (const opener of [page.getByTestId('top-utility-main'), page.getByRole('button', { name: '開啟今日飲水' }), page.getByTestId('usage-ctrl-orb')]) {
      await opener.click();
      await expect(shell).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(shell).toHaveCount(0);
      await expect(opener).toBeFocused();
      await opener.click();
      await expect(shell).toBeVisible();
      await shell.getByRole('button', { name: '關閉' }).click();
      await expect(shell).toHaveCount(0);
      await expect(opener).toBeFocused();
    }
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test(`Time Lock returns focus to its opener at ${width}px`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await unlockWithDefaults(page);
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await prepareInteractiveApp(page);
    await page.getByTestId('usage-ctrl-orb').click();
    const status = page.getByRole('dialog', { name: '今日狀態' });
    const trigger = page.getByTestId('usage-ctrl-lock-settings');
    const settings = page.getByRole('dialog', { name: '時間鎖設定' });
    for (const close of ['button', 'Escape'] as const) {
      await trigger.click();
      await expect(settings).toBeVisible();
      await expect(settings.getByRole('button', { name: '關閉時間鎖設定' })).toBeFocused();
      if (close === 'button') await settings.getByRole('button', { name: '關閉時間鎖設定' }).click();
      else await page.keyboard.press('Escape');
      await expect(settings).toHaveCount(0);
      await expect(status).toBeVisible();
      await expect(trigger).toBeFocused();
    }
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}
