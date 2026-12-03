import { expect, test, type Page } from '@playwright/test';

const SHOTS = 'docs/screenshots/daily-ritual';
const runtime = new WeakMap<Page, string[]>();

async function boot(page: Page, width = 1440, height = 900, checkinSeed?: Array<{ id: string; date: string; status: 'completed' | 'makeup_required' }>) {
  await page.setViewportSize({ width, height });
  await page.addInitScript((seed) => {
    // Canonical check-in records are seeded pre-boot (lunartide-check-in v1) — never via
    // page-side store imports, which resolve to a phantom module instance.
    if (seed?.length && !localStorage.getItem('lunartide-check-in')) {
      localStorage.setItem('lunartide-check-in', JSON.stringify({
        version: 1,
        state: {
          records: seed.map((entry) => ({
            id: entry.id, date: entry.date, kind: 'clock_in' as const, status: entry.status,
            clockInAt: entry.status === 'completed' ? `${entry.date}T08:00:00.000Z` : null, clockOutAt: null,
            isLate: false, graceMinutesUsed: 0, report: null, makeupReason: null,
            moonDewAwarded: entry.status === 'completed' ? 10 : 0, ticketNumber: `QA-${entry.date}`,
            createdAt: `${entry.date}T08:00:00.000Z`, updatedAt: `${entry.date}T08:00:00.000Z`,
          })),
          corrections: [], settlements: [],
          policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
          milestoneRewards: [3, 7, 14, 30, 60, 100].map((day) => ({ day, claimed: false, claimedAt: null, rewardType: day <= 7 ? 'stamp' : day <= 30 ? 'asset' : 'explore' })),
          dismissedTodayDate: null,
        },
      }));
    }
  }, checkinSeed ?? null);
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, profile: { displayName: 'Ritual QA' }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
    if (!sessionStorage.getItem('daily-ritual-seeded')) {
      localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { entries: [], settings: { dailyGoalMl: 2000, quickAmounts: [100, 250, 500] } }, version: 2 }));
      sessionStorage.setItem('daily-ritual-seeded', 'true');
    }
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 20_000 });
}

async function openTab(page: Page, tab: 'checkin' | 'hydration') {
  await page.getByRole('button', { name: tab === 'hydration' ? '開啟今日飲水' : '開啟每日報備' }).click();
  const shell = page.locator('.dt-window, .dt-sheet');
  await expect(shell).toBeVisible({ timeout: 15_000 });
  if (tab === 'checkin') {
    // C.2: the month calendar is permanent content — no history toggle.
    await expect(shell.getByTestId('report-calendar')).toBeVisible();
  } else {
    await expect(shell.getByTestId('hydration-tab')).toBeVisible();
  }
}

async function useTheme(page: Page, theme: 'light' | 'dark') {
  const current = await page.locator('html').getAttribute('data-theme');
  if (current !== theme) {
    const toggle = page.getByRole('button', { name: theme === 'dark' ? '切換至深色模式' : '切換至淺色模式' });
    if (await toggle.isVisible().catch(() => false)) {
      await toggle.click();
    } else {
      await page.evaluate(async (next) => {
        const module = await import('/src/store/useAppStore.ts');
        module.useAppStore.getState().setTheme(next);
      }, theme);
    }
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

async function waitForWaterGeometry(page: Page, expectedRatio: number) {
  return page.getByTestId('hyd-progress-wave').evaluate((fill, ratio) => new Promise<number>((resolve, reject) => {
    const vessel = fill.parentElement;
    if (!vessel) { reject(new Error('Water vessel is missing.')); return; }
    let stableFrames = 0;
    let previous = -1;
    let frames = 0;
    const sample = () => {
      const usableInnerHeight = vessel.clientHeight;
      const current = fill.getBoundingClientRect().height / usableInnerHeight;
      const geometryStable = Math.abs(current - previous) < 0.001;
      const targetReached = Math.abs(current - ratio) <= 0.03;
      stableFrames = geometryStable && targetReached ? stableFrames + 1 : 0;
      if (stableFrames >= 3) { resolve(current); return; }
      if (frames++ > 90) { reject(new Error(`Water geometry did not settle at ${ratio}; received ${current}.`)); return; }
      previous = current;
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }), expectedRatio);
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = []; runtime.set(page, errors);
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`page:${error.message}`));
  page.on('unhandledrejection', (error) => errors.push(`unhandled:${String(error)}`));
});
test.afterEach(async ({ page }) => expect(runtime.get(page)).toEqual([]));

test('water vessel follows canonical totals, undo and reload persistence', async ({ page }, testInfo) => {
  await boot(page); await useTheme(page, 'light'); await page.emulateMedia({ reducedMotion: 'no-preference' }); await openTab(page, 'hydration');
  const panel = page.getByTestId('hydration-tab');
  await expect(panel.getByTestId('hyd-pct')).toHaveText('0%');
  await expect(panel.getByTestId('hyd-undo')).toHaveCount(0);
  if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/daily-water-empty-light.png` });
  await panel.getByTestId('hyd-quick-500').click(); await panel.getByTestId('hyd-quick-500').click();
  await expect(panel.getByTestId('hyd-pct')).toHaveText('50%');
  await expect(panel.getByTestId('hyd-progress-wave')).toHaveAttribute('style', /height: 50%/);
  expect(await waitForWaterGeometry(page, 0.5)).toBeCloseTo(0.5, 2);
  // Phase 1 consolidation: the main view no longer renders the target list.
  await expect(panel.locator('.hyd-milestones')).toHaveCount(0);
  await expect(panel.getByTestId('hyd-milestone-50')).toHaveCount(0);
  if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/daily-water-half-light.png` });
  await useTheme(page, 'dark');
  expect(await waitForWaterGeometry(page, 0.5)).toBeCloseTo(0.5, 2);
  await expect(panel.getByTestId('hyd-total')).toHaveText('1000');
  await expect(panel.getByTestId('hyd-remaining')).toHaveText('還差 1000 ml');
  await expect(panel.getByTestId('hyd-milestone-25')).toHaveCount(0);
  await expect(panel.getByTestId('hyd-progress')).toBeVisible();
  const darkAudit = await page.locator('.dt-window').evaluate((dialog) => {
    const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
    const dialogStyle = getComputedStyle(dialog);
    const root = document.getElementById('root');
    return {
      htmlTheme: document.documentElement.dataset.theme ?? null,
      appRootTheme: root?.dataset.theme ?? null,
      parent: dialog.parentElement?.tagName ?? null,
      background: dialogStyle.backgroundColor,
      color: dialogStyle.color,
      vesselBackground: style('.hyd-progress').backgroundImage,
      segmentBackground: style('.dt-dock-tabs').backgroundColor,
      segmentActive: style('.dt-dock-tab.is-active').color,
    };
  });
  expect(darkAudit).toMatchObject({ htmlTheme: 'dark', appRootTheme: null, parent: 'BODY' });
  expect(darkAudit.background).not.toBe('rgb(251, 247, 240)');
  expect(darkAudit.color).not.toBe('rgb(0, 0, 0)');
  // The consolidated settings view carries the target controls in dark theme.
  await panel.getByTestId('hyd-settings-toggle').click();
  await expect(panel.getByTestId('hyd-settings-view')).toBeVisible();
  const settingsAudit = await page.locator('.dt-window').evaluate(() => {
    const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
    return {
      optionActive: style('[data-testid="hyd-goal-option-2000"]').color,
      optionInactive: style('[data-testid="hyd-goal-option-1500"]').color,
    };
  });
  expect(settingsAudit.optionActive).not.toBe(settingsAudit.optionInactive);
  await panel.getByTestId('hyd-settings-back').click();
  await expect(panel.getByTestId('hyd-summary')).toBeVisible();
  if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/daily-water-dark-final.png` });
  await useTheme(page, 'light');
  await panel.getByTestId('hyd-quick-500').click(); await panel.getByTestId('hyd-quick-500').click();
  await expect(panel.getByTestId('hyd-complete')).toHaveText('今日潮位已滿');
  if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/daily-water-complete-light.png` });
  await panel.getByTestId('hyd-undo').click(); await expect(panel.getByTestId('hyd-pct')).toHaveText('75%');
  await page.reload(); await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 20_000 }); await openTab(page, 'hydration');
  await expect(page.getByTestId('hydration-tab').getByTestId('hyd-total')).toHaveText('1500');
});

test('check-in calendar preserves today, completed, missed and future semantics', async ({ page }, testInfo) => {
  const keys = { today: '', completed: '', missed: '', future: '' };
  {
    const now = new Date();
    const key = (day: number) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    keys.today = key(now.getDate());
    keys.completed = key(Math.max(1, now.getDate() - 2));
    keys.missed = key(Math.max(1, now.getDate() - 1));
    keys.future = key(Math.min(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(), now.getDate() + 1));
  }
  await boot(page, 1440, 900, [
    { id: `qa-${keys.completed}`, date: keys.completed, status: 'completed' },
    { id: `qa-${keys.missed}`, date: keys.missed, status: 'makeup_required' },
  ]);
  await useTheme(page, 'light');
  await openTab(page, 'checkin');
  await expect(page.locator(`[data-date-key="${keys.today}"]`)).toHaveClass(/dt-calendar-cell--today/);
  await expect(page.locator(`[data-date-key="${keys.completed}"]`)).toHaveClass(/dt-calendar-cell--checked/);
  await expect(page.locator(`[data-date-key="${keys.missed}"]`)).toHaveClass(/dt-calendar-cell--missed/);
  if (keys.future !== keys.today) await expect(page.locator(`[data-date-key="${keys.future}"]`)).not.toHaveClass(/dt-calendar-cell--missed/);
  if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/daily-checkin-light.png` });
  // Mark today complete through canonical persistence, then reload (no page imports).
  await page.evaluate((today) => {
    const key = 'lunartide-check-in';
    const data = JSON.parse(localStorage.getItem(key) || '{"state":{}}');
    data.state.records = [{ id: 'qa-today', date: today, kind: 'clock_in', status: 'completed', clockInAt: `${today}T08:00:00.000Z`, clockOutAt: null, isLate: false, graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 10, ticketNumber: 'QA-TODAY', createdAt: `${today}T08:00:00.000Z`, updatedAt: `${today}T08:00:00.000Z` }, ...data.state.records];
    localStorage.setItem(key, JSON.stringify(data));
  }, keys.today);
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 20_000 });
  await openTab(page, 'checkin');
  const today = page.locator(`[data-date-key="${keys.today}"]`);
  await expect(today).toHaveClass(/dt-calendar-cell--today/); await expect(today).toHaveClass(/dt-calendar-cell--checked/);
  await expect(page.getByTestId('report-today-result')).toContainText('今日已報備');
  await expect(page.getByTestId('daily-tide-mark')).toHaveCount(0);
  if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/daily-checkin-completed.png` });
  await useTheme(page, 'dark');
  if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/daily-checkin-dark-final.png` });
});

test('390px ritual windows scroll without horizontal overflow or CLAWD overlap', async ({ page }, testInfo) => {
  await boot(page, 390, 844); await useTheme(page, 'light'); await openTab(page, 'hydration');
  const sheet = page.locator('.dt-sheet');
  expect(await sheet.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  expect(await waitForWaterGeometry(page, 0)).toBeCloseTo(0, 3);
  await expect(page.locator('#root')).toHaveAttribute('inert', '');
  await expect(page.locator('#root')).toHaveAttribute('aria-hidden', 'true');
  const layerAudit = await page.evaluate(() => {
    const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
    const alpha = (value: string) => Number(value.match(/rgba?\([^,]+,[^,]+,[^,]+(?:,\s*([\d.]+))?\)/)?.[1] ?? 1);
    const overlay = style('.dt-sheet-overlay');
    const backdrop = style('.dt-sheet-backdrop');
    const surface = style('.dt-sheet');
    const dock = style('.mobile-tab-bar');
    return {
      overlayPosition: overlay.position,
      overlayZ: Number(overlay.zIndex),
      backdropAlpha: alpha(backdrop.backgroundColor),
      backdropFilter: backdrop.backdropFilter,
      surfaceAlpha: alpha(surface.backgroundColor),
      surfaceFilter: surface.backdropFilter,
      dockZ: Number(dock.zIndex),
    };
  });
  expect(layerAudit).toMatchObject({ overlayPosition: 'fixed' });
  expect(layerAudit.overlayZ).toBeGreaterThan(layerAudit.dockZ);
  expect(layerAudit.backdropAlpha).toBeGreaterThanOrEqual(0.4);
  expect(layerAudit.backdropFilter).not.toBe('none');
  expect(layerAudit.surfaceAlpha).toBeGreaterThanOrEqual(0.9);
  expect(layerAudit.surfaceFilter).not.toBe('none');
  const lightRatios: number[] = [];
  await page.getByTestId('hyd-quick-500').click();
  lightRatios.push(await waitForWaterGeometry(page, 0.25));
  if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/daily-water-mobile-light-25.png` });
  await page.getByTestId('hyd-quick-500').click();
  lightRatios.push(await waitForWaterGeometry(page, 0.5));
  if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/daily-water-mobile-light-50.png` });
  await page.getByTestId('hyd-quick-500').click();
  lightRatios.push(await waitForWaterGeometry(page, 0.75));
  if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/daily-water-mobile-light-75.png` });
  await page.getByTestId('hyd-quick-500').click();
  lightRatios.push(await waitForWaterGeometry(page, 1));
  expect(lightRatios[0]).toBeCloseTo(0.25, 2);
  expect(lightRatios[1]).toBeCloseTo(0.5, 2);
  expect(lightRatios[2]).toBeCloseTo(0.75, 2);
  expect(lightRatios[3]).toBeCloseTo(1, 2);
  await page.getByTestId('hyd-undo').click(); await waitForWaterGeometry(page, 0.75);
  await page.getByTestId('hyd-undo').click();
  const lightHalfRatio = await waitForWaterGeometry(page, 0.5);
  // Phase D: the check-in tab is now labeled 報備 in the consolidated report window.
  await sheet.locator('.dt-dock-tab[aria-label="報備"]').click();
  await expect(sheet.getByTestId('report-calendar')).toBeVisible();
  expect(await sheet.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  const scrollBody = sheet.locator('.dt-dock-body');
  await scrollBody.evaluate((node) => { node.scrollTop = node.scrollHeight; });
  await expect(sheet.locator('.dt-calendar-legend')).toBeVisible();
  if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/daily-ritual-mobile-light-checkin-final.png` });
  const overlap = await page.evaluate(() => {
    const pet = document.querySelector('.companion-pet')?.getBoundingClientRect(); const dialog = document.querySelector('.dt-sheet')?.getBoundingClientRect();
    return pet && dialog ? !(pet.right <= dialog.left || pet.left >= dialog.right || pet.bottom <= dialog.top || pet.top >= dialog.bottom) : false;
  });
  expect(overlap).toBe(false);
  // Close the sheet before switching themes — the open mobile sheet inerts the shell,
  // so the theme toggle cannot receive activation while it is up.
  await sheet.getByRole('button', { name: '關閉' }).click();
  await useTheme(page, 'dark');
  if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/daily-ritual-mobile-dark-checkin-final.png` });
  await openTab(page, 'hydration');
  await sheet.locator('.dt-dock-tab[aria-label="飲水"]').click();
  const darkHalfRatio = await waitForWaterGeometry(page, 0.5);
  expect(Math.abs(darkHalfRatio - lightHalfRatio)).toBeLessThanOrEqual(0.01);
  if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/daily-water-mobile-dark-50.png` });

  const dockFocusBlocked = await page.evaluate(() => {
    const dockButton = document.querySelector<HTMLElement>('.mobile-tab-bar__item');
    dockButton?.focus();
    return !dockButton?.contains(document.activeElement);
  });
  expect(dockFocusBlocked).toBe(true);
  const firstControl = sheet.locator('button:not([disabled])').first();
  const lastControl = sheet.locator('button:not([disabled])').last();
  await firstControl.focus(); await page.keyboard.press('Shift+Tab'); await expect(lastControl).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('#root')).not.toHaveAttribute('inert', '');
  await openTab(page, 'checkin');
  await page.locator('.dt-sheet .dt-dock-close').click();
  await expect(page.locator('.dt-sheet')).toHaveCount(0);
});
