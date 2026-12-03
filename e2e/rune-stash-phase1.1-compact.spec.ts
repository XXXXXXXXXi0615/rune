import { expect, test, type Page } from '@playwright/test';


const runtimeErrors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  runtimeErrors.set(page, errors);
  page.on('console', (message) => { if (message.type() === 'error' && !/ERR_(FAILED|CONNECTION_CLOSED)/.test(message.text())) errors.push(`console.error: ${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.addInitScript(() => window.addEventListener('unhandledrejection', (event) => console.error('__UNHANDLED_REJECTION__', event.reason)));
});
test.afterEach(({ page }) => expect(runtimeErrors.get(page) || []).toEqual([]));

const items = [
  { id: 'color-1', type: 'color', title: 'Moonmilk', value: '#F4E9DC', tags: ['cream'], favorite: false, createdAt: 1, updatedAt: 1 },
  { id: 'kaomoji-1', type: 'kaomoji', title: 'Soft smile', value: '( ˶ˆᗜˆ˵ )', tags: ['Happy'], favorite: true, createdAt: 2, updatedAt: 2 },
  { id: 'symbol-1', type: 'symbol', value: '✦', tags: [], favorite: false, createdAt: 3, updatedAt: 3 },
  { id: 'text-1', type: 'text', title: 'Tide note', value: 'Keep the moon close', tags: ['copy'], favorite: false, createdAt: 4, updatedAt: 4 },
];

async function boot(page: Page, width: number, theme: 'light' | 'dark') {
  // Block external Google Fonts so dev HMR does not stall / skew layout in
  // network-restricted or font-latency environments (WebKit is sensitive).
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.abort();
    return route.continue();
  });
  await page.addInitScript(({ seededItems, selectedTheme }) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, theme: selectedTheme, conversations: [], providers: [], aiRoles: {} }, version: 2 }));
    localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items: seededItems }, version: 1 }));
    localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({ state: { preferences: { enabled: true, manuallyHidden: false, position: { mobile: { x: .52, y: .34 }, tablet: { x: .52, y: .34 }, desktop: { x: .52, y: .34 } } } }, version: 5 }));
  }, { seededItems: items, selectedTheme: theme });
  await page.setViewportSize({ width, height: width >= 1000 ? 900 : 844 });
  await page.goto('/stash');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await expect(page.getByTestId('rune-stash-page')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

for (const { width, label } of [{ width: 390, label: '390' }, { width: 430, label: '430' }, { width: 1280, label: 'desktop' }]) {
  for (const theme of ['light', 'dark'] as const) test(`${label} ${theme}: compact density, tabs and Quick Float`, async ({ page, context, browserName }) => {
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await boot(page, width, theme);
    const title = page.getByRole('heading', { name: 'Rune Stash' });
    const titleSize = Number.parseFloat(await title.evaluate((node) => getComputedStyle(node).fontSize));
    // Phase 2C supersedes the Phase 1.1 header scale: Rune Stash always renders
    // inside the 430px phone frame, so the wordmark is compact at every width.
    expect(titleSize).toBeGreaterThanOrEqual(20);
    expect(titleSize).toBeLessThanOrEqual(28);
    const add = page.getByRole('button', { name: '新增' });
    const addBox = await add.boundingBox();
    expect(addBox).not.toBeNull();
    expect(addBox!.x + addBox!.width).toBeLessThanOrEqual(width);

    await expect(page.getByRole('heading', { name: '混色' })).toHaveCount(0);
    await page.getByRole('tab', { name: '色彩' }).click();
    await expect(page.getByRole('tab', { name: '調色台' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '混色' })).toBeVisible();
    if (width <= 800) {
      await page.getByRole('region', { name: '色彩工作區' }).getByRole('tab', { name: '已存配色', exact: true }).click();
      await expect(page.getByRole('region', { name: '色彩工作區' }).getByRole('tab', { name: '已存配色', exact: true })).toHaveAttribute('aria-selected', 'true');
    }
    await page.getByRole('tab', { name: '顏文字' }).click();
    await expect(page.getByLabel('顏文字分類')).toBeVisible();
    await page.getByRole('tab', { name: '全部' }).click();
    await expect(page.getByLabel('顏文字分類')).toHaveCount(0);

    await page.getByRole('tab', { name: '文字', exact: true }).click();
    const tabReach = await page.getByRole('tab', { name: '文字', exact: true }).evaluate((node) => {
      const tab = node.getBoundingClientRect(); const rail = node.parentElement!.getBoundingClientRect();
      return tab.left >= rail.left - 1 && tab.right <= rail.right + 1;
    });
    expect(tabReach).toBe(true);
    await page.getByRole('tab', { name: '全部' }).click();

    const card = page.locator('.stash-item--kaomoji');
    await card.click();
    await expect(card).toContainText('✓ 已複製');
    await card.getByRole('button', { name: '更多操作' }).click();
    await expect(page.getByRole('menuitem', { name: '編輯' })).toBeVisible();
    await page.getByRole('button', { name: '關閉操作選單' }).click();

    await add.click();
    await page.getByRole('menuitem', { name: '新增素材', exact: true }).click();
    const quick = page.locator('.stash-quick-float');
    await expect(quick).toBeVisible();
    await expect(quick.getByLabel(/^Name/)).toHaveCount(0);
    await expect(quick.getByLabel(/^Tags/)).toHaveCount(0);
    await expect(quick.getByLabel(/^Note/)).toHaveCount(0);
    const quickBox = await quick.boundingBox();
    expect(quickBox).not.toBeNull();
    expect(quickBox!.width).toBeLessThanOrEqual(width === 390 ? 363 : width === 430 ? 338 : 420);
    expect(quickBox!.height).toBeLessThanOrEqual(width >= 1000 ? 560 : 844 * (width === 390 ? .72 : .70) + 1);
    await page.screenshot({ path: `docs/reports/evidence/rune-stash-1.1-${label}-${theme}-collapsed.png`, fullPage: true, animations: 'disabled' });

    await quick.getByRole('button', { name: '更多詳細資料' }).click();
    await expect(quick.getByLabel(/^名稱/)).toBeVisible();
    await expect(quick.getByLabel(/^標籤/)).toBeVisible();
    await expect(quick.getByLabel(/^備註/)).toBeVisible();
    const scrollOwners = await page.evaluate(() => Array.from(document.querySelectorAll('.stash-quick-float, .stash-float-body')).filter((node) => node.scrollHeight > node.clientHeight + 1).map((node) => node.className));
    expect(scrollOwners.filter((name) => String(name).includes('stash-float-body')).length).toBeLessThanOrEqual(1);
    expect(scrollOwners.some((name) => String(name).includes('stash-quick-float'))).toBe(false);
    if ((label === '390' && theme === 'dark') || (label === 'desktop' && theme === 'light')) await page.screenshot({ path: `docs/reports/evidence/rune-stash-1.1-${label}-${theme}-expanded.png`, fullPage: true, animations: 'disabled' });

    const readPetGeometry = () => page.evaluate(() => {
      const pet = document.querySelector<HTMLElement>('.companion-pet'); const quickFloat = document.querySelector<HTMLElement>('.stash-quick-float');
      if (!pet || !quickFloat) return { overlap: false, pet: null, quick: null };
      const a = pet.getBoundingClientRect(); const b = quickFloat.getBoundingClientRect();
      return { overlap: a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom, pet: { left: a.left, top: a.top, right: a.right, bottom: a.bottom }, quick: { left: b.left, top: b.top, right: b.right, bottom: b.bottom } };
    });
    await expect.poll(async () => (await readPetGeometry()).overlap, {
      message: 'Companion Pet should settle outside the event-driven Quick Float reserved region',
    }).toBe(false);
    const petGeometry = await readPetGeometry();
    expect(petGeometry.overlap, JSON.stringify(petGeometry)).toBe(false);

    const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(pageOverflow).toBeLessThanOrEqual(1);
  });
}
