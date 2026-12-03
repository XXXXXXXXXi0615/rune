import { expect, test } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function prepare(page: import('@playwright/test').Page) {
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
}

test('seconds update while ordinary ticks keep all four pillars stable', async ({ page }) => {
  await prepare(page);
  const clock = page.getByTestId('moon-glass-clock');
  const digital = page.getByTestId('flow-day-digital-clock');
  const beforeTime = await digital.textContent();
  const beforePillars = await clock.locator('[data-pillar]').allTextContents();
  const beforeElements = await clock.locator('.fdc-char-text').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-element')));
  await expect.poll(async () => digital.textContent(), { timeout: 3500 }).not.toBe(beforeTime);
  expect(await clock.locator('[data-pillar]').allTextContents()).toEqual(beforePillars);
  expect(await clock.locator('.fdc-char-text').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-element')))).toEqual(beforeElements);
});

test('fixture exposes canonical five-element metadata and compact strip structure', async ({ page }) => {
  await unlockWithDefaults(page);
  await page.clock.install({ time: new Date(2026, 7, 15, 15, 30, 0) });
  await page.goto('/'); await prepareInteractiveApp(page);
  const clock = page.getByTestId('moon-glass-clock');
  const pillars = clock.locator('[data-pillar]');
  await expect(pillars).toHaveCount(4);
  await expect(clock.locator('[data-pillar="year"] .fdc-char-text').nth(0)).toHaveAttribute('data-element', 'fire');
  await expect(clock.locator('[data-pillar="year"] .fdc-char-text').nth(1)).toHaveAttribute('data-element', 'fire');
  await expect(clock.locator('[data-pillar="month"] .fdc-char-text').nth(1)).toHaveAttribute('data-element', 'metal');
  await expect(clock.locator('[data-pillar="day"] .fdc-char-text')).toHaveCount(2);
  await expect(clock).not.toHaveAttribute('title');
  await expect(clock).toHaveAttribute('data-timezone', /.+/);
  await expect(clock.locator('.fdc-context-line')).toHaveText('立秋 · 申時');
  // 4 compact pillar chips
  await expect(clock.locator('.fdc-glass-capsule')).toHaveCount(4);
  // 4 fine separators inside chips
  await expect(clock.locator('.fdc-capsule-divider')).toHaveCount(4);
  // 1 digital clock wrapper (time + date, visual primary)
  await expect(clock.locator('.fdc-digital-clock-wrapper')).toHaveCount(1);
  // Outer clock surface remains live; IMAGE A is isolated in a non-interactive decorative layer.
  const surfaces = await clock.evaluate((node) => ({
    backgroundImage: getComputedStyle(node).backgroundImage,
    border: getComputedStyle(node).border,
    boxShadow: getComputedStyle(node).boxShadow,
    backdrop: getComputedStyle(node).backdropFilter,
  }));
  // Transparent hero: no card shell, only a fading scrim behind the readouts.
  expect(surfaces.backgroundImage).toContain('radial-gradient');
  expect(surfaces.backgroundImage).not.toContain('linear-gradient');
  expect(surfaces.backdrop).toBe('none');
  await expect(clock.locator('.fdc-decorative-layer')).toHaveAttribute('aria-hidden', 'true');
  await expect(clock.locator('.fdc-decorative-layer img')).toHaveAttribute('src', /flow-day-moon-orbit\.png$/);
  await expect(clock.locator('.fdc-live-layer')).toHaveCount(1);
  expect(await clock.locator('.fdc-decorative-layer').evaluate((node) => getComputedStyle(node).pointerEvents)).toBe('none');
  // Each chip stays compact (≤60px tall) — four pillars are auxiliary info now
  const chipSurfaces = await clock.locator('.fdc-glass-capsule').evaluateAll((nodes) => nodes.map((node) => {
    const style = getComputedStyle(node);
    return { backdrop: style.backdropFilter, borderRadius: style.borderRadius, height: parseFloat(style.height) };
  }));
  for (const s of chipSurfaces) {
    expect(s.backdrop).toBe('none');
    expect(parseFloat(s.borderRadius)).toBe(0);
    expect(s.height).toBeLessThanOrEqual(60);
  }
  // Primary time is the visual focus: main digits ≥ 36px, seconds ≤ 18px
  const timeStyle = await clock.locator('.fdc-digital-clock').evaluate((node) => ({
    fontSize: parseFloat(getComputedStyle(node).fontSize),
  }));
  expect(timeStyle.fontSize).toBeGreaterThanOrEqual(36);
  expect(await clock.evaluate((node) => getComputedStyle(node, '::after').content)).toBe('none');
  expect(await page.locator('.home-fixed-zone').evaluate((node) => getComputedStyle(node, '::before').backgroundImage)).toBe('none');
});

for (const [hour, minute, expected] of [[0, 0, '00:00'], [3, 42, '03:42'], [9, 5, '09:05'], [11, 59, '11:59'], [12, 0, '12:00'], [13, 0, '13:00'], [14, 20, '14:20'], [23, 59, '23:59']] as const) {
  test(`Flow Day 24-hour boundary ${expected}`, async ({ page }) => {
    await unlockWithDefaults(page);
    await page.clock.install({ time: new Date(2026, 8, 7, hour, minute, 0) });
    await page.goto('/'); await prepareInteractiveApp(page);
    const digital = page.getByTestId('flow-day-digital-clock');
    await expect(digital.locator('.fdc-time-hm')).toHaveText(expected);
    await expect(digital).not.toContainText(/上午|下午|AM|PM|24:\d{2}/i);
    await expect(digital.locator('.fdc-time-period')).toHaveCount(0);
  });
}

test('desktop direct clock reserves utility and companion geometry', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepare(page);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  const clock = page.getByTestId('moon-glass-clock');
  await expect(clock).toBeVisible();
  await expect(page.getByTestId('world-time')).toHaveCount(0);
  const pillars = clock.locator('.fdc-pillars-wrapper');
  await expect(pillars).toBeVisible();
  const overlaps = (a: { x:number;y:number;width:number;height:number }, b: { x:number;y:number;width:number;height:number }) =>
    a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  const pillarBox = await pillars.boundingBox();
  expect(pillarBox).not.toBeNull();
  const contextBox = await clock.locator('.fdc-context-line').boundingBox();
  const presenceBox = await page.locator('[data-home-presence-pill]').boundingBox();
  expect(contextBox && presenceBox && overlaps(contextBox, presenceBox)).toBe(false);
  await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
  await page.screenshot({ path: 'e2e/screenshots/flow-day-naked-desktop-light.png', fullPage: true });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.screenshot({ path: 'e2e/screenshots/flow-day-naked-desktop-dark.png', fullPage: true });
});

test('hour pillar changes only at the 15:00 shichen boundary', async ({ page }) => {
  await unlockWithDefaults(page);
  await page.clock.install({ time: new Date(2026, 7, 15, 14, 58, 0) });
  await page.goto('/'); await prepareInteractiveApp(page);
  const hour = page.locator('[data-pillar="hour"]');
  await expect(hour).toContainText('乙未');
  const untilBoundary = await page.evaluate(() => new Date(2026, 7, 15, 15, 0, 0).getTime() - Date.now());
  await page.clock.fastForward(untilBoundary - 1000);
  await expect(hour).toContainText('乙未');
  await page.clock.fastForward(1000);
  await expect(hour).toContainText('丙申');
});

test('direct full clock, themes, reduced motion, and 390px remain compatible', async ({ page }, testInfo) => {
  await prepare(page);
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await page.reload(); await prepareInteractiveApp(page);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible();
  await expect(page.getByTestId('world-time')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(page.getByTestId('moon-glass-clock').locator('[data-pet-safe-region]')).toHaveCount(2);
  const mobilePillars = await page.locator('.fdc-pillars-wrapper').boundingBox();
  expect(mobilePillars).not.toBeNull();
  const mobileContext = await page.locator('.fdc-context-line').boundingBox();
  const mobilePresence = await page.locator('[data-home-presence-pill]').boundingBox();
  expect(Boolean(mobileContext && mobilePresence && mobileContext.x < mobilePresence.x + mobilePresence.width && mobileContext.x + mobileContext.width > mobilePresence.x && mobileContext.y < mobilePresence.y + mobilePresence.height && mobileContext.y + mobileContext.height > mobilePresence.y)).toBe(false);
  await page.screenshot({ path: `e2e/screenshots/flow-day-clock-390-light-${testInfo.project.name}.png`, fullPage: true });
  await page.screenshot({ path: 'e2e/screenshots/flow-day-naked-mobile-390.png', fullPage: true });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible();
  await page.screenshot({ path: `e2e/screenshots/flow-day-clock-390-dark-${testInfo.project.name}.png`, fullPage: true });
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('390 / 430 / 1440 light-dark runtime closure', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    (window as Window & { __flowDayUnhandled?: string[] }).__flowDayUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __flowDayUnhandled?: string[] }).__flowDayUnhandled!.push(String(event.reason)));
  });
  await unlockWithDefaults(page);
  for (const width of [390, 430, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto('/'); await prepareInteractiveApp(page);
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
      const digital = page.getByTestId('flow-day-digital-clock');
      await expect(digital.locator('.fdc-time-hm')).toHaveText(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
      await expect(digital).not.toContainText(/上午|下午|AM|PM|24:\d{2}/i);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({ path: `e2e/screenshots/flow-day-24h-${width}-${theme}-${testInfo.project.name}.png`, fullPage: true });
    }
  }
  expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]);
  expect(await page.evaluate(() => (window as Window & { __flowDayUnhandled?: string[] }).__flowDayUnhandled ?? [])).toEqual([]);
});
