import { expect, test, type Page } from '@playwright/test';

const runtimeErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  runtimeErrors.set(page, errors);
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console.error:${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`pageerror:${error.message}`));
  await page.addInitScript(() => {
    window.addEventListener('unhandledrejection', (event) => console.error('__UNHANDLED_REJECTION__', event.reason));
    const now = Date.now();
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, theme: 'light', conversations: [], providers: [], aiRoles: {} }, version: 2 }));
    localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items: [
      { id: 'a', type: 'color', title: '月霧藍', value: '#5B717C', tags: [], favorite: false, createdAt: now, updatedAt: now },
      { id: 'b', type: 'color', title: '珊瑚月', value: '#CC785C', tags: [], favorite: false, createdAt: now, updatedAt: now },
    ] }, version: 1 }));
    localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({ state: { preferences: {
      enabled: true,
      manuallyHidden: false,
      position: { mobile: { x: .82, y: .62 }, tablet: { x: .82, y: .62 }, desktop: { x: .82, y: .62 } },
    } }, version: 5 }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
});

test.afterEach(({ page }) => expect(runtimeErrors.get(page)).toEqual([]));

async function openArcLab(page: Page, width: number, height: number, theme: 'light' | 'dark', narrowShell = false) {
  await page.setViewportSize({ width, height });
  await page.goto('/stash');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await page.evaluate(() => history.replaceState({ usr: { stashContext: { filter: 'color', workspaceTab: 'library', scrollY: 0 } }, key: 'arc-picker-test' }, '', '/stash'));
  await page.reload();
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  if (narrowShell) await page.addStyleTag({ content: '.app-content-layer{max-width:430px!important;width:100%!important}' });
  await page.evaluate((nextTheme) => document.documentElement.setAttribute('data-theme', nextTheme), theme);
  await page.getByRole('region', { name: '色彩工作區' }).getByRole('tab', { name: '調色台' }).click();
  await expect(page.getByTestId('arc-color-picker')).toBeVisible();
}

test('Arc replacement stays inside mobile and constrained shells in light/dark', async ({ page }) => {
  const cases = [
    { width: 360, height: 800, narrow: false },
    { width: 390, height: 844, narrow: false },
    { width: 430, height: 932, narrow: false },
    { width: 1076, height: 900, narrow: true },
  ];
  for (const item of cases) for (const theme of ['light', 'dark'] as const) {
    await openArcLab(page, item.width, item.height, theme, item.narrow);
    await expect.poll(async () => page.getByTestId('arc-color-picker').evaluate((node) => node.getBoundingClientRect().width)).toBeLessThanOrEqual(320);
    const metrics = await page.getByTestId('arc-color-picker').evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const workspace = node.closest<HTMLElement>('.stash-color-workspace')!.getBoundingClientRect();
      return { left: rect.left, right: rect.right, width: rect.width, workspaceLeft: workspace.left, workspaceRight: workspace.right };
    });
    expect(metrics.left).toBeGreaterThanOrEqual(metrics.workspaceLeft - 1);
    expect(metrics.right).toBeLessThanOrEqual(metrics.workspaceRight + 1);
    expect(metrics.width).toBeLessThanOrEqual(320);
    expect(await page.getByTestId('color-lab').evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await expect(page.getByRole('slider', { name: '色相滑桿' })).toBeVisible();
    await expect(page.getByRole('slider', { name: 'Opacity' })).toHaveCount(0);
    await expect(page.getByRole('listbox', { name: 'Saved colors' })).toHaveCount(0);
  }
});

test('Arc replacement keeps canonical HEX, keyboard, touch, Dock and Companion contracts', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openArcLab(page, 390, 844, 'dark');

  const area = page.getByRole('slider', { name: '飽和度與明度平面' });
  await area.focus();
  const before = await page.getByLabel('HEX', { exact: true }).inputValue();
  await area.press('ArrowRight');
  await expect(page.getByLabel('HEX', { exact: true })).not.toHaveValue(before);

  await page.getByLabel('HEX', { exact: true }).fill('#123456');
  await expect(page.locator('.stash-current-hex')).toContainText('#123456');
  await page.getByLabel('名稱', { exact: true }).fill('Arc Rune');
  await page.getByRole('button', { name: '儲存顏色', exact: true }).click();
  await page.getByRole('tab', { name: '所有顏色', exact: true }).click();
  await expect(page.locator('[data-stash-id]').filter({ hasText: 'Arc Rune' })).toContainText('#123456');

  await page.getByRole('tab', { name: '調色台', exact: true }).click();
  for (const control of [page.getByRole('slider', { name: '色相滑桿' }), page.getByLabel('HEX', { exact: true }), page.getByRole('button', { name: '儲存顏色', exact: true })]) {
    const rect = await control.boundingBox();
    expect(rect!.height).toBeGreaterThanOrEqual(44);
  }

  const save = page.getByRole('button', { name: '儲存顏色', exact: true });
  await save.scrollIntoViewIfNeeded();
  const saveRect = await save.boundingBox();
  const dockRect = await page.locator('.mobile-tab-bar').boundingBox();
  expect(saveRect!.y + saveRect!.height).toBeLessThanOrEqual(dockRect!.y + 1);

  await expect.poll(async () => page.evaluate(() => {
    const pet = document.querySelector<HTMLElement>('.companion-pet');
    const picker = document.querySelector<HTMLElement>('[data-testid="arc-color-picker"] [data-pet-safe-region="critical"]');
    if (!picker) return false;
    if (!pet) return true;
    const a = pet.getBoundingClientRect(), b = picker.getBoundingClientRect();
    return !(a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom);
  })).toBe(true);
});
