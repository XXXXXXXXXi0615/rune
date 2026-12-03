import { expect, type Page } from '@playwright/test';
import { test, seedHeader, openHeader } from './helpers/headerClosure';
import { prepareInteractiveApp } from './helpers/unlock';

const ROUTES = ['/', '/chat', '/journal', '/music', '/calendar'];

async function openHome(page: Page) {
  await seedHeader(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openHeader(page);
}

test('Header theme toggle replaces the duplicate Daily Cache trigger', async ({ page }) => {

  await openHome(page);

  const toggle = page.locator('.system-top-bar .home-theme-toggle');
  await expect(toggle).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(toggle).toHaveAttribute('aria-label', '切換至深色模式');
  await expect(toggle.locator('svg')).toHaveCount(1);
  await expect(page.locator('.system-top-bar').getByRole('button', { name: '每日緩存' })).toHaveCount(0);

  const url = page.url();
  await page.evaluate(() => window.scrollTo(0, 160));
  const scrollY = await page.evaluate(() => window.scrollY);
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(toggle).toHaveAttribute('aria-label', '切換至淺色模式');
  await expect(page).toHaveURL(url);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
  await expect(page.getByTestId('daily-cache-window')).toHaveCount(0);

  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(toggle).toHaveAttribute('aria-label', '切換至深色模式');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.keyboard.press('Space');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  for (const route of ROUTES) {
    await page.goto(route, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('app-shell-ready')).toBeVisible();
    await prepareInteractiveApp(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  }

  await page.reload({ waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

});

test('Launcher Settings retains the canonical safe cache cleanup flow', async ({ page }) => {
  await openHome(page);
  await page.evaluate(() => localStorage.setItem('lunartide-model-metadata-cache', JSON.stringify({ fixture: 'header cleanup', payload: 'x'.repeat(8192) })));
  await page.getByTestId('route-status-island').click();
  await page.getByRole('menuitem', { name: '打開設定', exact: true }).click();
  await expect(page).toHaveURL(/settings/);
  await page.getByRole('button', { name: /儲存空間/ }).click();
  await expect(page).toHaveURL(/settings\/data\/storage/);
  const clear = page.locator('.storage-primary-action-card .storage-clear-primary');
  await expect(clear).toBeEnabled();
  await clear.click();
  const confirmation = page.getByRole('dialog', { name: '清除暂存资料？' });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: /^清除/ }).click();
  await expect(confirmation).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('lunartide-model-metadata-cache'))).toBeNull();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data')!).state.profile.displayName)).toBe('shuri');
});

test('theme remains operable while the external font stylesheet is pending', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let requested = false;
  await page.route('https://fonts.googleapis.com/**', async route => {
    requested = true;
    await pending;
    await route.fulfill({ status: 200, contentType: 'text/css', body: '/* intentionally unavailable external font fixture */' });
  });
  try {
    await openHome(page);
    await expect.poll(() => requested).toBe(true);
    await page.locator('.home-theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  } finally { release(); await page.unrouteAll({ behavior: 'wait' }); }
});
