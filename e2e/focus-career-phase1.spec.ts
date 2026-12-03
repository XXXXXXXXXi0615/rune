import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';
import { enableDesktopPet } from './helpers/prepareDesktopPetPage';

const careerKey = 'lunartide-focus-career-v1';

async function seed(page: Page, options: { total?: number; withMainQuest?: boolean; pet?: boolean } = {}) {
  await unlockWithDefaults(page);
  if (options.pet) await enableDesktopPet(page, ['/focus']);
  await page.addInitScript(({ total, withMainQuest }) => {
    if (sessionStorage.getItem('focus-phase11-seeded')) return;
    sessionStorage.setItem('focus-phase11-seeded', 'true');
    const date = new Date().toLocaleDateString('en-CA');
    localStorage.removeItem('focus_settlement_marker');
    localStorage.removeItem('focus_settlement');
    localStorage.removeItem('focus-session');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, theme: 'light', focusSessionLog: [], memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], providers: [], conversations: [], messages: [], chatContacts: [], moonDewLedger: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
    localStorage.setItem('lunartide-focus-career-v1', JSON.stringify({ state: { stats: { totalFocusSeconds: total, todayFocusSeconds: 0, focusSessionCount: 0, longestFocusSeconds: 0, updatedAt: new Date().toISOString() }, todayDateKey: date, achievements: [], unlockQueue: [], focusIslandMode: 'focus-only', recoveryCheckpoint: null, settledSessionIds: [], pendingSettlement: null, migrationVersion: 1 }, version: 2 }));
    if (withMainQuest) {
      const now = new Date().toISOString();
      localStorage.setItem('lunartide-quests', JSON.stringify({ state: { quests: [{ id: 'main-focus-quest', title: '完成 Phase 1.1 驗收', status: 'in_progress', priority: 'high', subtasks: [{ id: 'sub-1', title: '補完結算測試', completed: false }], focusedMinutes: 0, linkedFocusSessionIds: [], rewardTier: 'large', source: 'manual', createdAt: now, updatedAt: now }], questMigrationVersion: 1, mainQuestByDate: { [date]: 'main-focus-quest' } }, version: 1 }));
    } else {
      localStorage.setItem('lunartide-quests', JSON.stringify({ state: { quests: [], questMigrationVersion: 1, mainQuestByDate: {} }, version: 1 }));
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, { total: options.total ?? 0, withMainQuest: Boolean(options.withMainQuest) });
}

async function ready(page: Page) {
  await page.goto('/focus');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole('heading', { name: '專注航程' })).toBeVisible();
}

async function sessionStore(page: Page, action: 'start' | 'pause' | 'resume' | 'complete') {
  await page.evaluate(async (requestedAction) => {
    const { useFocusSessionStore } = await import('/src/store/useFocusSessionStore.ts');
    const store = useFocusSessionStore.getState();
    if (requestedAction === 'start') store.startSession({ durationMinutes: 25, restMinutes: 5, rounds: 1, task: 'Phase 1.1 runtime' });
    if (requestedAction === 'pause') store.pauseSession();
    if (requestedAction === 'resume') store.resumeSession();
    if (requestedAction === 'complete') store.completeSession('completed');
  }, action);
}

test('lifecycle accounting, pause exclusion, settlement and unlock queue recovery', async ({ page }) => {
  const errors = collectErrors(page);
  await page.clock.install({ time: new Date(2026, 7, 1, 10, 0, 0) });
  await seed(page, { total: 3_599 });
  await ready(page);
  await sessionStore(page, 'start');
  await page.clock.runFor(1_100);
  await sessionStore(page, 'pause');
  const pausedTotal = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}').state.stats.totalFocusSeconds, careerKey);
  await page.clock.runFor(60_000);
  const afterPause = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}').state.stats.totalFocusSeconds, careerKey);
  expect(afterPause).toBe(pausedTotal);
  await sessionStore(page, 'resume');
  await page.clock.runFor(1_100);
  await sessionStore(page, 'complete');

  const sheet = page.getByTestId('focus-settlement-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('初次靠岸')).toBeVisible();
  await expect(sheet.getByText('本次專注')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('focus-settlement-sheet')).toBeVisible();
  await page.getByTestId('focus-settlement-sheet').getByRole('button', { name: '完成', exact: true }).click();
  await expect(page.getByTestId('focus-settlement-sheet')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('focus-settlement-sheet')).toHaveCount(0);
  const persisted = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}').state, careerKey);
  expect(persisted.stats.totalFocusSeconds).toBe(3_601);
  expect(persisted.stats.focusSessionCount).toBe(1);
  expect(persisted.unlockQueue).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('main quest states, companion slot, desktop/mobile layout and reduced motion', async ({ page }) => {
  const errors = collectErrors(page);
  await seed(page, { withMainQuest: false, pet: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await ready(page);
  await expect(page.getByRole('button', { name: '前往 TIDEQUEST', exact: true })).toBeVisible();
  await expect(page.locator('[data-module-id="focus"]')).toBeVisible();
  await expect(page.locator('[data-focus-companion-slot]')).toBeVisible();

  const desktopGeometry = await page.evaluate(() => {
    const slot = document.querySelector('[data-focus-companion-slot]')!.getBoundingClientRect();
    const cta = document.querySelector('.focus-career-start')!.getBoundingClientRect();
    return { slot: { left: slot.left, top: slot.top, right: slot.right, bottom: slot.bottom }, cta: { left: cta.left, top: cta.top, right: cta.right, bottom: cta.bottom }, viewport: { width: innerWidth, height: innerHeight }, firstScreenBottom: document.querySelector('.focus-career-stats')!.getBoundingClientRect().bottom };
  });
  expect(desktopGeometry.slot.left).toBeGreaterThanOrEqual(0);
  expect(desktopGeometry.slot.right).toBeLessThanOrEqual(desktopGeometry.viewport.width);
  expect(desktopGeometry.slot.width! <= 0 || desktopGeometry.slot.bottom >= desktopGeometry.slot.top).toBe(true);
  expect(desktopGeometry.firstScreenBottom).toBeLessThanOrEqual(desktopGeometry.viewport.height);
  await page.screenshot({ path: 'e2e-screenshots/focus-career-phase1-1-desktop.png', fullPage: true });

  await page.evaluate(() => {
    const date = new Date().toLocaleDateString('en-CA');
    const now = new Date().toISOString();
    localStorage.setItem('lunartide-quests', JSON.stringify({ state: { quests: [{ id: 'main-focus-quest', title: '完成 Phase 1.1 驗收', status: 'in_progress', priority: 'high', subtasks: [{ id: 'sub-1', title: '補完結算測試', completed: false }], focusedMinutes: 0, linkedFocusSessionIds: [], rewardTier: 'large', source: 'manual', createdAt: now, updatedAt: now }], questMigrationVersion: 1, mainQuestByDate: { [date]: 'main-focus-quest' } }, version: 1 }));
  });
  await page.reload();
  await expect(page.getByText('完成 Phase 1.1 驗收')).toBeVisible();
  await expect(page.getByText(/下一步：補完結算測試/)).toBeVisible();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await expect(page.locator('[data-focus-companion-slot]')).toBeVisible();
  const mobileSlot = await page.evaluate(() => {
    const rect = document.querySelector('[data-focus-companion-slot]')!.getBoundingClientRect();
    return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: innerWidth, height: innerHeight };
  });
  expect(mobileSlot.left).toBeGreaterThanOrEqual(0);
  expect(mobileSlot.right).toBeLessThanOrEqual(mobileSlot.width + 1);
  expect(mobileSlot.top).toBeGreaterThanOrEqual(0);
  await page.screenshot({ path: 'e2e-screenshots/focus-career-phase1-1-390px.png', fullPage: true });
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});
