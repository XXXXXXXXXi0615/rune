import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

// Archived contract: Phase 2 retires desktop window chrome/geometry and authenticated Companion.
test.skip(true, 'Superseded by daily-status-capsule-phase2.spec.ts; retired desktop window contract.');

async function boot(page: Page, width: number, height: number) {
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    (window as Window & { __dailyStatusUnhandled?: string[] }).__dailyStatusUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as Window & { __dailyStatusUnhandled?: string[] }).__dailyStatusUnhandled?.push(String(event.reason));
    });
    localStorage.removeItem('lunartide-daily-tide-window-position');
    localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({ state: { preferences: {
      version: 6, enabled: true, manuallyHidden: false, pinned: false, scale: 1,
      selectedPetPackId: 'clawd', position: { desktop: { x: .72, y: .38 }, tablet: { x: .72, y: .38 }, mobile: { x: .72, y: .38 } },
      routePresentation: { '/': { x: .72, y: .38 } }, selectedVisualByPack: {},
    } }, version: 6 }));
  });
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await prepareInteractiveApp(page);
  if (width >= 768) {
    await expect(page.locator('.companion-pet')).toBeVisible();
    const hit = page.getByTestId('companion-hit');
    const box = (await hit.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(width / 2, height / 2, { steps: 8 });
    await page.mouse.up();
    const pet = (await page.locator('.companion-pet').boundingBox())!;
    await page.evaluate((pet) => { (window as Window & { __petBeforeOpen?: typeof pet }).__petBeforeOpen = pet; }, pet);
  }
  await page.getByTestId('top-utility-main').click();
  await expect(page.getByRole('dialog', { name: '今日狀態' })).toBeVisible();
  return errors;
}

async function expectNoCompanionOverlap(page: Page) {
  await expect.poll(async () => page.evaluate(() => {
    const a = document.querySelector('.dt-window')!.getBoundingClientRect();
    const b = document.querySelector('.companion-pet')!.getBoundingClientRect();
    return !(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);
  })).toBe(true);
}

async function expectDailyRegionMatchesWindow(page: Page) {
  await expect.poll(async () => page.evaluate(async () => {
    const win = document.querySelector<HTMLElement>('[data-pet-safe-region="daily-status-float"]');
    if (!win) return false;
    const rect = win.getBoundingClientRect();
    const { resolvePetReservedRegions } = await import('/src/features/desktopPet/PetSafeRegionResolver.ts');
    return resolvePetReservedRegions().some((region) =>
      Math.abs(region.left - rect.left) < 1
      && Math.abs(region.top - rect.top) < 1
      && Math.abs(region.width - rect.width) < 1
      && Math.abs(region.height - rect.height) < 1);
  })).toBe(true);
}

async function expectDailyRegionReleased(page: Page) {
  await expect.poll(async () => page.evaluate(async () => {
    const { resolvePetReservedRegions } = await import('/src/features/desktopPet/PetSafeRegionResolver.ts');
    return !document.querySelector('[data-pet-safe-region="daily-status-float"]')
      && !resolvePetReservedRegions().some((region) => region.width >= 700 && region.height >= 100);
  })).toBe(true);
}

async function expectNoUnhandledRejections(page: Page) {
  expect(await page.evaluate(() => (window as Window & { __dailyStatusUnhandled?: string[] }).__dailyStatusUnhandled ?? [])).toEqual([]);
}

test('desktop chrome, geometry, actions, scrolling and companion exclusion', async ({ page }) => {
  const errors = await boot(page, 1440, 900);
  const win = page.locator('.dt-window');
  const lights = win.locator('.dt-light');
  await expect(lights).toHaveCount(3);
  const geometry = await win.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const titlebar = node.querySelector<HTMLElement>('.dt-term-chrome')!.getBoundingClientRect();
    const tabs = node.querySelector<HTMLElement>('.dt-dock-header-row')!.getBoundingClientRect();
    const dots = [...node.querySelectorAll<HTMLElement>('.dt-light')].map((item) => item.getBoundingClientRect());
    const title = node.querySelector<HTMLElement>('.dt-term-chrome__title')!.getBoundingClientRect();
    const body = node.querySelector<HTMLElement>('.dt-dock-body')!;
    return {
      width: rect.width, height: rect.height, radius: getComputedStyle(node).borderRadius,
      maxHeight: parseFloat(getComputedStyle(node).maxHeight), titlebarHeight: titlebar.height,
      tabsBelow: tabs.top >= titlebar.bottom - 1,
      dotYs: dots.map((dot) => dot.top + dot.height / 2), dotSizes: dots.map((dot) => ({ width: dot.width, height: dot.height })),
      lightsInset: dots[0].left - rect.left - 1,
      titlebarWidth: titlebar.width,
      tabsHeight: tabs.height,
      lightsTitleOverlap: dots[2].right > title.left,
      titleDelta: Math.abs(title.left + title.width / 2 - (rect.left + rect.width / 2)),
      scrollOwner: getComputedStyle(body).overflowY,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(geometry.width).toBe(760);
  expect(geometry.titlebarWidth).toBeCloseTo(758, 0);
  expect(geometry.tabsHeight).toBe(56);
  expect(geometry.lightsTitleOverlap).toBe(false);
  expect(geometry.height).toBeLessThanOrEqual(900 * .76 + 1);
  expect(geometry.maxHeight).toBeLessThanOrEqual(900 * .76 + 1);
  expect(parseFloat(geometry.radius)).toBeGreaterThanOrEqual(18);
  expect(geometry.titlebarHeight).toBeGreaterThanOrEqual(48);
  expect(geometry.titlebarHeight).toBeLessThanOrEqual(52);
  expect(Math.max(...geometry.dotYs) - Math.min(...geometry.dotYs)).toBeLessThan(1);
  expect(geometry.lightsInset).toBeGreaterThanOrEqual(18);
  expect(geometry.lightsInset).toBeLessThanOrEqual(20);
  geometry.dotSizes.forEach((dot) => { expect(dot.width).toBeGreaterThanOrEqual(28); expect(dot.height).toBeGreaterThanOrEqual(28); });
  expect(geometry.titleDelta).toBeLessThan(1);
  expect(geometry.tabsBelow).toBe(true);
  expect(geometry.scrollOwner).toBe('auto');
  expect(geometry.overflowX).toBeLessThanOrEqual(0);

  const pet = page.locator('.companion-pet');
  await expect(pet).toBeVisible();
  await expectNoCompanionOverlap(page);
  const before = await page.evaluate(() => (window as Window & { __petBeforeOpen?: { x: number; y: number; width: number; height: number } }).__petBeforeOpen!);
  const opened = (await win.boundingBox())!;
  expect(before.x < opened.x + opened.width && before.x + before.width > opened.x && before.y < opened.y + opened.height && before.y + before.height > opened.y).toBe(true);
  for (const theme of ['dark', 'light']) {
    const toggle = page.getByRole('button', { name: theme === 'light' ? '切換至淺色模式' : '切換至深色模式' });
    if (await toggle.count()) await toggle.click();
    await expectNoCompanionOverlap(page);
    await mkdir('docs/reports/evidence/daily-status-chrome-phase1.1', { recursive: true });
    await page.screenshot({ path: `docs/reports/evidence/daily-status-chrome-phase1.1/desktop-${theme}-${test.info().project.name}.png` });
  }
  for (const label of ['飲水', '使用', '報備']) {
    await win.getByRole('button', { name: label, exact: true }).first().click();
    await expectNoCompanionOverlap(page);
  }
  await win.locator('.dt-dock-body').evaluate((body) => { body.scrollTop = body.scrollHeight; });
  await expectNoCompanionOverlap(page);
  await win.locator('[data-dt-resize]').focus();
  await page.keyboard.press('ArrowRight');
  await expectNoCompanionOverlap(page);

  await lights.nth(1).click();
  await expect(win).toHaveAttribute('data-collapsed', 'true');
  await expect(win.locator('.dt-dock-body')).toBeHidden();
  await expectDailyRegionMatchesWindow(page);
  await expectNoCompanionOverlap(page);
  await lights.nth(1).click();
  await expect(win).not.toHaveAttribute('data-collapsed', 'true');
  await expectDailyRegionMatchesWindow(page);
  await expectNoCompanionOverlap(page);

  const beforeZoom = await win.boundingBox();
  await lights.nth(2).click();
  await expect(lights.nth(2)).toHaveAttribute('aria-label', '還原視窗');
  expect((await win.boundingBox())!.width).toBeGreaterThan(beforeZoom!.width);
  await expectDailyRegionMatchesWindow(page);
  await expectNoCompanionOverlap(page);
  await lights.nth(2).click();
  await expect(lights.nth(2)).toHaveAttribute('aria-label', '展開視窗');
  expect(Math.round((await win.boundingBox())!.width)).toBe(Math.round(beforeZoom!.width));
  await expectDailyRegionMatchesWindow(page);
  await expectNoCompanionOverlap(page);

  const beforeMove = (await win.boundingBox())!;
  await page.mouse.move(beforeMove.x + beforeMove.width - 36, beforeMove.y + 25);
  await page.mouse.down();
  await page.mouse.move(beforeMove.x + beforeMove.width - 76, beforeMove.y + 45, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await win.boundingBox())!.x)).toBe(Math.round(beforeMove.x - 40));
  await expectNoCompanionOverlap(page);

  const releasedWindowBounds = (await win.boundingBox())!;
  await lights.nth(0).click();
  await expect(win).toHaveCount(0);
  await expectDailyRegionReleased(page);
  const hit = page.getByTestId('companion-hit');
  const hitBox = (await hit.boundingBox())!;
  await page.mouse.move(hitBox.x + hitBox.width / 2, hitBox.y + hitBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(releasedWindowBounds.x + releasedWindowBounds.width - 80, releasedWindowBounds.y + releasedWindowBounds.height * .65, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => page.evaluate((bounds) => {
    const pet = document.querySelector('.companion-pet')!.getBoundingClientRect();
    return bounds.x < pet.right && pet.left < bounds.x + bounds.width
      && bounds.y < pet.bottom && pet.top < bounds.y + bounds.height;
  }, releasedWindowBounds)).toBe(true);
  expectClean(errors.pageErrors, errors.consoleErrors);
  await expectNoUnhandledRejections(page);
});

test('desktop 1024 keeps one live viewport exclusion through every window state', async ({ page }) => {
  const errors = await boot(page, 1024, 768);
  const win = page.locator('.dt-window');
  const pet = page.locator('.companion-pet');
  const lights = win.locator('.dt-light');

  await expect(pet).toBeVisible();
  const before = await page.evaluate(() => (window as Window & { __petBeforeOpen?: { x: number; y: number; width: number; height: number } }).__petBeforeOpen!);
  const opened = (await win.boundingBox())!;
  expect(before.x < opened.x + opened.width && before.x + before.width > opened.x && before.y < opened.y + opened.height && before.y + before.height > opened.y).toBe(true);
  await expectDailyRegionMatchesWindow(page);
  await expectNoCompanionOverlap(page);

  const beforeMove = (await win.boundingBox())!;
  await page.mouse.move(beforeMove.x + beforeMove.width - 40, beforeMove.y + 24);
  await page.mouse.down();
  await page.mouse.move(beforeMove.x + beforeMove.width - 80, beforeMove.y + 44, { steps: 4 });
  await page.mouse.up();
  await expectNoCompanionOverlap(page);

  await win.locator('[data-dt-resize]').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expectDailyRegionMatchesWindow(page);
  await expectNoCompanionOverlap(page);

  await lights.nth(1).click();
  await expect(win).toHaveAttribute('data-collapsed', 'true');
  await expectDailyRegionMatchesWindow(page);
  await expectNoCompanionOverlap(page);
  await lights.nth(1).click();
  await expect(win).not.toHaveAttribute('data-collapsed', 'true');
  await expectDailyRegionMatchesWindow(page);
  await expectNoCompanionOverlap(page);

  await lights.nth(2).click();
  await expect(lights.nth(2)).toHaveAttribute('aria-label', '還原視窗');
  await expectDailyRegionMatchesWindow(page);
  await expectNoCompanionOverlap(page);
  await lights.nth(2).click();
  await expect(lights.nth(2)).toHaveAttribute('aria-label', '展開視窗');
  await expectDailyRegionMatchesWindow(page);
  await expectNoCompanionOverlap(page);

  for (const label of ['飲水', '使用', '報備']) {
    await win.getByRole('button', { name: label, exact: true }).first().click();
    await expectDailyRegionMatchesWindow(page);
    await expectNoCompanionOverlap(page);
  }
  await win.locator('.dt-dock-body').evaluate((body) => { body.scrollTop = body.scrollHeight; });
  await page.evaluate(() => window.dispatchEvent(new Event('scroll')));
  await expectDailyRegionMatchesWindow(page);
  await expectNoCompanionOverlap(page);

  await lights.nth(0).click();
  await expect(win).toHaveCount(0);
  await expectDailyRegionReleased(page);
  expectClean(errors.pageErrors, errors.consoleErrors);
  await expectNoUnhandledRejections(page);
});

for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }]) {
  test(`mobile ${viewport.width} keeps bottom sheet chrome`, async ({ page }) => {
    const errors = await boot(page, viewport.width, viewport.height);
    await expect(page.locator('.dt-sheet')).toBeVisible();
    await expect(page.locator('.dt-window')).toHaveCount(0);
    await expect(page.locator('.dt-term-lights')).toHaveCount(0);
    await expect(page.locator('.dt-sheet-handle')).toBeVisible();
    await expect.poll(async () => page.evaluate(() => {
      const sheet = document.querySelector('.dt-sheet')?.getBoundingClientRect();
      const pet = document.querySelector('.companion-pet')?.getBoundingClientRect();
      if (!sheet || !pet) return true;
      return !(sheet.left < pet.right && pet.left < sheet.right && sheet.top < pet.bottom && pet.top < sheet.bottom);
    })).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.locator('.dt-sheet .dt-dock-close').click();
    await expect(page.locator('.dt-sheet')).toHaveCount(0);
    expectClean(errors.pageErrors, errors.consoleErrors);
    await expectNoUnhandledRejections(page);
  });
}
