import { test, expect } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

test('Today opens separate check-in and routine dialogs while the capsule opens water', async ({ page }) => {
  await unlockWithDefaults(page);
  await page.goto('/tidewatch');
  const today = page.getByTestId('tidewatch-user-view');
  await expect(today).toBeVisible();
  await expect(today.getByTestId('report-action')).toHaveCount(0);

  const checkinTrigger = today.getByRole('button', { name: /^簽到，/ });
  const checkin = page.getByRole('dialog', { name: '簽到', exact: true });
  await expect(checkinTrigger).toContainText('未簽到');
  await checkinTrigger.click();
  await checkin.getByTestId('report-action').click();
  await expect(checkin.getByTestId('report-today-result')).toBeVisible();
  await checkin.getByRole('button', { name: '關閉簽到浮窗', exact: true }).click();
  await expect(checkin).toHaveCount(0);
  await expect(checkinTrigger).toBeFocused();
  await page.reload();
  await expect(checkinTrigger).toContainText('已簽到');

  const routineTrigger = today.getByRole('button', { name: /^作息，/ });
  await routineTrigger.click();
  const routine = page.getByRole('dialog', { name: '作息', exact: true });
  await expect(routine.locator('.usage-ctrl-content')).toBeVisible();
  await expect(checkin).toHaveCount(0);
  await routine.locator('#routine-rules-trigger').click();
  await routine.getByRole('button', { name: '編輯規則' }).click();
  await routine.locator('#rule-breaks-trigger').click();
  const quietHours = routine.getByRole('switch', { name: '安靜時段' });
  if (await quietHours.getAttribute('aria-checked') === 'false') await quietHours.click();
  const startTime = routine.getByRole('button', { name: '開始時間', exact: true });
  await startTime.click();
  const picker = routine.getByRole('dialog', { name: '開始時間' });
  await expect(picker).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
  await expect(startTime).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(routine).toHaveCount(0);
  await expect(routineTrigger).toBeFocused();

  await page.getByTestId('top-utility-main').click();
  // The daily status window is titled by its canonical hydration owner ("喝水").
  const water = page.getByRole('dialog', { name: '喝水' });
  await expect(water.getByRole('tab', { name: '飲水' })).toBeVisible();
  await expect(water.getByRole('tab', { name: '簽到' })).toHaveCount(0);
  await expect(water.getByRole('tab', { name: '作息' })).toHaveCount(0);
  await water.getByTestId('hyd-quick-250').click();
  await expect(water.getByTestId('hyd-total')).toHaveText('250');
  await page.reload();
  await page.getByTestId('top-utility-main').click();
  await expect(water.getByTestId('hyd-total')).toHaveText('250');
});

test('closing the mobile check-in dialog protects unsaved mood', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await unlockWithDefaults(page);
  await page.goto('/tidewatch?panel=checkin');
  const checkin = page.getByRole('dialog', { name: '簽到', exact: true });
  const close = checkin.getByRole('button', { name: '關閉簽到浮窗', exact: true });
  await expect(checkin.getByTestId('daily-mood-summary')).toBeVisible();
  await checkin.getByRole('button', { name: '編輯心境' }).click();
  const slider = checkin.getByRole('slider', { name: '今日心境' });
  await slider.fill('7');
  page.once('dialog', dialog => dialog.dismiss());
  await close.click();
  await expect(slider).toHaveValue('7');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  page.once('dialog', dialog => dialog.accept());
  await close.click();
  await expect(checkin).toHaveCount(0);
  await expect(page).toHaveURL(/\/tidewatch$/);
});
