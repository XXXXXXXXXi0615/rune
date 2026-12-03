/** Retired in Daily Status C.1: HomeHydrationWidget has no production importer.
 * Hydration entry, persistence, and settings remain covered by TodayStatusFloat and current hydration specs. */
import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

/**
 * Phase 1.5B — Hydration Runtime Closure & Compact Visual Polish.
 *
 * Runtime acceptance (17 items):
 *   1.  initial 0 ml
 *   2.  +100 → 100
 *   3.  +250 → 350 (accumulated)
 *   4.  +500 → 850 (accumulated)
 *   5.  custom 150 → 1000
 *   6.  0 / negative / NaN / empty are not written
 *   7.  over single-entry cap shows a visible error
 *   8.  reload still shows 1000 ml
 *   9.  Modal and Widget numbers are identical
 *   10. undo last entry → 850
 *   11. reload keeps the undo result (850)
 *   12. yesterday's records are not counted today
 *   13. history survives cross-day (not deleted)
 *   14. goal change syncs Modal + Widget
 *   15. console.error = 0
 *   16. pageerror = 0
 *   17. unhandledrejection = 0
 *
 * Plus: small/wide widget rendering, empty-state copy, edit-mode
 * drag exclusion, settings accordion, geometry, screenshots.
 */

function localToday(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dateKeyOf(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** NOTE: addInitScript serializes the function — no closures allowed. All data comes from the arg. */
function seedScript(arg: [hydrationRaw: string, t: string]) {
  const [hydrationRaw, t] = arg;
  if (sessionStorage.getItem('__lunartide_hydration_seed')) return;
  {
    const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    data.state = data.state || {};
    data.state.auth = { authEnabled: false };
    data.state.focusSessionLog = [{ id: 'v1', date: t, startTime: Date.now() - 1e5, endTime: Date.now(), actualFocusMinutes: 30, status: 'completed', task: 'Voyage' }];
    data.state.quests = [{ id: 'q1', title: 'Today quest', status: 'in_progress', createdAt: Date.now() }];
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide-hydration-v1', hydrationRaw);
    localStorage.setItem('lunartide-check-in', JSON.stringify({ state: { records: [{ id: 'seed-cin', date: t, kind: 'clock_in', status: 'completed', clockInAt: new Date().toISOString(), clockOutAt: null, isLate: false, graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0, ticketNumber: 'T-0001', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }], corrections: [], settlements: [], policy: {}, milestoneRewards: [], dismissedTodayDate: t }, version: 1 }));
    localStorage.setItem('lunartide_countdown_v1', JSON.stringify({ state: { events: [{ id: 'cd1', title: '下次旅行', targetDate: new Date(Date.now() + 30 * 864e5).toISOString(), color: '#7eb8b0' }], widgetConfig: { showOnHome: true } }, version: 1 }));
    localStorage.removeItem('lunartide-home-widget-layout-v1');
    localStorage.removeItem('lunartide-home-clock-v1');
    if (document.head) {
      const s = document.createElement('style');
      s.textContent = '#app, #root, .app, .home-view, .hwg-cell { opacity: 1 !important; visibility: visible !important; display: block !important; transform: none !important; } .hwg-grid { opacity: 1 !important; visibility: visible !important; transform: none !important; } html[data-boot-splash-active] #root { opacity: 1 !important; transform: none !important; }';
      document.head.appendChild(s);
    }
    sessionStorage.setItem('__lunartide_hydration_seed', '1');
  }
}

/** Seed with the v1 legacy envelope — exercises the v1→v2 migration path. */
async function seedHomeV1(page: Page) {
  const today = localToday();
  await unlockWithDefaults(page);
  const hydration = JSON.stringify({ state: { dailyTargetMl: 2000, totalMlToday: 500, activeDate: today, logs: [], lastDrinkAt: null }, version: 1 });
  await page.addInitScript(seedScript, [hydration, today] as [string, string]);
  await page.goto('/');
  await page.waitForSelector('[data-home-fixed-clock]', { timeout: 10000 });
  await closeDockIfOpen(page);
  await ensureHydrationWidget(page);
}

/** Seed with the v2 envelope (entries + settings) — used for cross-day tests. */
async function seedHomeV2(page: Page, entries: Array<{ id: string; dateKey: string; amountMl: number; recordedAt: number; source: 'quick_add' | 'custom' | 'migration' }>, goalMl = 2000) {
  const today = localToday();
  await unlockWithDefaults(page);
  const hydration = JSON.stringify({ state: { entries, settings: { dailyGoalMl: goalMl, quickAmounts: [100, 250, 500] } }, version: 2 });
  await page.addInitScript(seedScript, [hydration, today] as [string, string]);
  await page.goto('/');
  await page.waitForSelector('[data-home-fixed-clock]', { timeout: 10000 });
  await closeDockIfOpen(page);
  await ensureHydrationWidget(page);
}

async function ensureHydrationWidget(page: Page) {
  if (await page.locator('[data-testid="home-hydration-widget"]').isVisible().catch(() => false)) return;
  await page.getByRole('button', { name: '編輯首頁' }).click();
  await page.getByRole('button', { name: '新增小組件' }).click();
  const gallery = page.getByRole('dialog', { name: '新增小組件' });
  await gallery.locator('.hwg-gallery-item').filter({ hasText: '今日飲水' }).getByRole('button', { name: '＋ 加入桌面' }).click();
  await page.getByRole('button', { name: '關閉' }).click();
  await page.getByRole('button', { name: '完成' }).click();
  await expect(page.locator('[data-testid="home-hydration-widget"]')).toBeVisible();
}

async function closeDockIfOpen(page: Page) {
  const dtClose = page.locator('.dt-dock-close[aria-label="關閉"]');
  if (await dtClose.isVisible().catch(() => false)) await dtClose.click();
  await page.waitForTimeout(500);
}

async function openPanel(page: Page): Promise<import('@playwright/test').Locator> {
  await page.locator('[data-testid="home-hydration-widget"]').click();
  const panel = page.locator('[data-testid="hydration-tab"]');
  await expect(panel).toBeVisible({ timeout: 8000 });
  return panel;
}

async function widgetTotal(page: Page): Promise<number> {
  const text = await page.locator('[data-testid="hyd-widget-total"] strong').first().textContent();
  return Number((text ?? '').trim());
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.addInitScript(() => {
    window.addEventListener('unhandledrejection', (e) => {
      (window as any).__lunartide_unhandled_rejections = ((window as any).__lunartide_unhandled_rejections ?? []).concat(String((e as PromiseRejectionEvent).reason));
    });
  });
  return {
    check: async () => {
      const rejections = await page.evaluate(() => (window as any).__lunartide_unhandled_rejections ?? []).catch(() => []);
      expect(errors.filter((e) => !e.includes('favicon') && !e.includes('404'))).toEqual([]);
      expect(pageErrors).toEqual([]);
      expect(rejections).toEqual([]);
    },
  };
}

test.describe('Phase 1.5B — Hydration Runtime Closure', () => {
  test.setTimeout(90_000);

  test('1 initial 0 ml with empty-state copy', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    const widget = page.locator('[data-testid="home-hydration-widget"]');
    await expect(widget).toContainText('今日飲水');
    await expect(widget.locator('[data-testid="hyd-widget-total"]')).toContainText('/ 2000 ml');
    await expect(widget.locator('[data-testid="hyd-widget-total"] strong')).toHaveText('0');
    await expect(widget.locator('[data-testid="hyd-widget-empty-hint"]')).toContainText('今天的第一口水還沒記下');
  });

  test('2 +100 → 100', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    await page.locator('[data-testid="hyd-widget-quick-100"]').click();
    await expect(page.locator('[data-testid="hyd-widget-total"] strong')).toHaveText('100');
  });

  test('3 +250 accumulates to 350', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    await page.locator('[data-testid="hyd-widget-quick-100"]').click();
    await page.locator('[data-testid="hyd-widget-quick-250"]').click();
    await expect(page.locator('[data-testid="hyd-widget-total"] strong')).toHaveText('350');
  });

  test('4 +500 accumulates to 850', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    for (const amount of [100, 250, 500]) {
      await page.locator(`[data-testid="hyd-widget-quick-${amount}"]`).click();
    }
    await expect(page.locator('[data-testid="hyd-widget-total"] strong')).toHaveText('850');
  });

  test('5 custom 150 accumulates to 1000', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    for (const amount of [100, 250, 500]) {
      await page.locator(`[data-testid="hyd-widget-quick-${amount}"]`).click();
    }
    const panel = await openPanel(page);
    await panel.locator('[data-testid="hyd-custom-toggle"]').click();
    await panel.locator('[data-testid="hyd-custom-input"]').fill('150');
    await panel.locator('[data-testid="hyd-custom-add"]').click();
    await expect(panel.locator('[data-testid="hyd-total"]')).toHaveText('1000');
    await expect(page.locator('[data-testid="hyd-widget-total"] strong')).toHaveText('1000');
  });

  test('6 invalid inputs (0 / negative / empty) are not written', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    const panel = await openPanel(page);
    await panel.locator('[data-testid="hyd-custom-toggle"]').click();
    const input = panel.locator('[data-testid="hyd-custom-input"]');
    const add = panel.locator('[data-testid="hyd-custom-add"]');

    await input.fill('0');
    await add.click();
    await expect(panel.locator('[data-testid="hyd-error"]')).toBeVisible();
    expect(await panel.locator('[data-testid="hyd-total"]').textContent()).toBe('0');

    await input.fill('-10');
    await add.click();
    await expect(panel.locator('[data-testid="hyd-error"]')).toBeVisible();
    expect(await panel.locator('[data-testid="hyd-total"]').textContent()).toBe('0');

    await input.fill('');
    await expect(add).toBeDisabled();
    expect(await panel.locator('[data-testid="hyd-total"]').textContent()).toBe('0');
    await expect(panel.locator('[data-testid="hyd-empty"]')).toContainText('今天的第一口水還沒記下');
  });

  test('7 over single-entry cap shows a visible error', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    const panel = await openPanel(page);
    await panel.locator('[data-testid="hyd-custom-toggle"]').click();
    await panel.locator('[data-testid="hyd-custom-input"]').fill('3001');
    await panel.locator('[data-testid="hyd-custom-add"]').click();
    await expect(panel.locator('[data-testid="hyd-error"]')).toBeVisible();
    await expect(panel.locator('[data-testid="hyd-error"]')).toContainText('3000');
    expect(await panel.locator('[data-testid="hyd-total"]').textContent()).toBe('0');
  });

  test('8 reload still shows 1000 ml', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    for (const amount of [100, 250, 500]) {
      await page.locator(`[data-testid="hyd-widget-quick-${amount}"]`).click();
    }
    const panel = await openPanel(page);
    await panel.locator('[data-testid="hyd-custom-toggle"]').click();
    await panel.locator('[data-testid="hyd-custom-input"]').fill('150');
    await panel.locator('[data-testid="hyd-custom-add"]').click();
    await expect(panel.locator('[data-testid="hyd-total"]')).toHaveText('1000');

    await page.reload();
    await page.waitForSelector('[data-home-fixed-clock]', { timeout: 10000 });
    await closeDockIfOpen(page);
    await expect(page.locator('[data-testid="hyd-widget-total"] strong')).toHaveText('1000');
  });

  test('9 modal and widget numbers are identical', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    for (const amount of [100, 250, 500]) {
      await page.locator(`[data-testid="hyd-widget-quick-${amount}"]`).click();
    }
    const panel = await openPanel(page);
    const modalTotal = Number((await panel.locator('[data-testid="hyd-total"]').textContent())?.trim());
    const widgetTotalValue = await widgetTotal(page);
    expect(modalTotal).toBe(850);
    expect(widgetTotalValue).toBe(modalTotal);
  });

  test('10 undo last entry → 850', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    for (const amount of [100, 250, 500]) {
      await page.locator(`[data-testid="hyd-widget-quick-${amount}"]`).click();
    }
    const panel = await openPanel(page);
    await expect(panel.locator('[data-testid="hyd-total"]')).toHaveText('850');
    await panel.locator('[data-testid="hyd-undo"]').click();
    await expect(panel.locator('[data-testid="hyd-total"]')).toHaveText('350');
    await expect(page.locator('[data-testid="hyd-widget-total"] strong')).toHaveText('350');
  });

  test('11 reload keeps the undo result (350)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    for (const amount of [100, 250, 500]) {
      await page.locator(`[data-testid="hyd-widget-quick-${amount}"]`).click();
    }
    const panel = await openPanel(page);
    await panel.locator('[data-testid="hyd-undo"]').click();
    await expect(panel.locator('[data-testid="hyd-total"]')).toHaveText('350');

    await page.reload();
    await page.waitForSelector('[data-home-fixed-clock]', { timeout: 10000 });
    await closeDockIfOpen(page);
    await expect(page.locator('[data-testid="hyd-widget-total"] strong')).toHaveText('350');
  });

  test('12 yesterday records are not counted today', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const now = Date.now();
    const yesterday = localToday(-1);
    const today = localToday();
    await seedHomeV2(page, [
      { id: 'y1', dateKey: yesterday, amountMl: 800, recordedAt: now - 86400_000, source: 'quick_add' },
      { id: 't1', dateKey: today, amountMl: 300, recordedAt: now, source: 'quick_add' },
    ]);
    await expect(page.locator('[data-testid="hyd-widget-total"] strong')).toHaveText('300');
    const panel = await openPanel(page);
    expect(await panel.locator('[data-testid="hyd-entry-row"]').count()).toBe(1);
    await expect(panel.locator('[data-testid="hyd-total"]')).toHaveText('300');
    expect(dateKeyOf(now)).toBe(today);
  });

  test('13 history survives cross-day (not deleted after reload)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const now = Date.now();
    const yesterday = localToday(-1);
    const today = localToday();
    await seedHomeV2(page, [
      { id: 'y1', dateKey: yesterday, amountMl: 800, recordedAt: now - 86400_000, source: 'quick_add' },
      { id: 't1', dateKey: today, amountMl: 300, recordedAt: now, source: 'quick_add' },
    ]);
    await page.reload();
    await page.waitForSelector('[data-home-fixed-clock]', { timeout: 10000 });
    await closeDockIfOpen(page);
    const persisted = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide-hydration-v1');
      return raw ? (JSON.parse(raw).state?.entries ?? []) : [];
    });
    expect(persisted).toHaveLength(2);
    expect(persisted.some((e: { id: string }) => e.id === 'y1')).toBe(true);
    await expect(page.locator('[data-testid="hyd-widget-total"] strong')).toHaveText('300');
  });

  test('14 goal change syncs modal and widget', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    const panel = await openPanel(page);
    await panel.locator('[data-testid="hyd-settings-toggle"]').click();
    await expect(panel.locator('[data-testid="hyd-settings-body"]')).toBeVisible();
    const goalInput = panel.locator('[data-testid="hyd-goal-input"]');
    await goalInput.fill('3000');
    await goalInput.press('Enter');
    await expect(panel.locator('[data-testid="hyd-summary"]')).toContainText('/ 3000 ml');
    await closeDockIfOpen(page);
    await expect(page.locator('[data-testid="hyd-widget-total"]')).toContainText('/ 3000 ml');
  });

  test('15-17 zero console errors, page errors, unhandled rejections at 1280', async ({ page }) => {
    const tracker = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    const panel = await openPanel(page);
    await panel.locator('[data-testid="hyd-quick-100"]').click();
    await panel.locator('[data-testid="hyd-quick-250"]').click();
    await panel.locator('[data-testid="hyd-custom-toggle"]').click();
    await panel.locator('[data-testid="hyd-custom-input"]').fill('3001');
    await panel.locator('[data-testid="hyd-custom-add"]').click();
    await panel.locator('[data-testid="hyd-settings-toggle"]').click();
    await panel.locator('[data-testid="hyd-settings-reset"]').click();
    await tracker.check();
  });

  test('15-17 zero console errors, page errors, unhandled rejections at 390', async ({ page }) => {
    const tracker = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedHomeV1(page);
    await page.locator('[data-testid="home-hydration-widget"]').click();
    const panel = page.locator('[data-testid="hydration-tab"]');
    await expect(panel).toBeVisible({ timeout: 10000 });
    await panel.locator('[data-testid="hyd-quick-500"]').click();
    await tracker.check();
  });

  test('18 panel: empty state, water level, newest-first entries with time/amount/source/delete', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    const panel = await openPanel(page);
    await expect(panel.locator('[data-testid="hyd-empty"]')).toContainText('今天的第一口水還沒記下');
    await expect(panel.locator('[data-testid="hyd-progress"]')).toBeVisible();
    await expect(panel.locator('[data-testid="hyd-pct"]')).toHaveText('0%');

    await panel.locator('[data-testid="hyd-quick-100"]').click();
    await panel.locator('[data-testid="hyd-quick-250"]').click();
    const rows = panel.locator('[data-testid="hyd-entry-row"]');
    await expect(rows).toHaveCount(2);
    // newest first
    await expect(rows.first()).toContainText('250 ml');
    await expect(rows.first()).toContainText('快捷');
    await expect(rows.last()).toContainText('100 ml');
    // time shown
    await expect(rows.first().locator('small')).toContainText(/^\d{2}:\d{2}/);
    // delete entry
    await rows.first().locator('button[aria-label*="刪除"]').click();
    await expect(rows).toHaveCount(1);
    await expect(panel.locator('[data-testid="hyd-pct"]')).toHaveText('5%');
  });

  test('19 panel: no form-submit 套用; footer shows 已自動儲存 + 關閉', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    const panel = await openPanel(page);
    await panel.locator('[data-testid="hyd-settings-toggle"]').click();
    await expect(panel.locator('button', { hasText: '套用' })).toHaveCount(0);
    await expect(panel.locator('[data-testid="hyd-quick-edit-toggle"]')).toBeVisible();
    await expect(page.locator('[data-testid="hyd-autosave-note"]')).toHaveText('已自動儲存');
    await expect(page.locator('.dt-dock-footer button', { hasText: '關閉' })).toBeVisible();
    await expect(page.locator('.dt-dock-footer button', { hasText: '完成' })).toHaveCount(0);
  });

  test('20 settings accordion: quick amounts edit + 恢復預設', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    const panel = await openPanel(page);
    await panel.locator('[data-testid="hyd-settings-toggle"]').click();
    await panel.locator('[data-testid="hyd-quick-edit-toggle"]').click();
    const quickInput = panel.locator('[data-testid="hyd-quick-input"]');
    await quickInput.fill('100, 200, 300');
    await panel.locator('[data-testid="hyd-quick-save"]').click();
    await expect(panel.locator('[data-testid="hyd-quick-row"]')).toContainText('+200');
    await expect(panel.locator('[data-testid="hyd-quick-row"]')).toContainText('+300');
    await expect(panel.locator('[data-testid="hyd-quick-row"]')).not.toContainText('+500');
    await panel.locator('[data-testid="hyd-settings-reset"]').click();
    await expect(panel.locator('[data-testid="hyd-quick-row"]')).toContainText('+500');
    await expect(panel.locator('[data-testid="hyd-goal-input"]')).toHaveValue('2000');
  });

  test('21 small widget renders (title, total, +250) via size selector', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    await page.getByRole('button', { name: '編輯首頁' }).click();
    const cell = page.locator('[data-widget-id="home-hydration"]');
    await cell.click();
    await page.locator('.hwg-size-sel button', { hasText: '小' }).click();
    await page.getByRole('button', { name: '完成' }).click();
    const widget = page.locator('[data-testid="home-hydration-widget"]');
    await expect(widget).toHaveClass(/hyd-widget--small/);
    await expect(widget.locator('[data-testid="hyd-widget-title"]')).toHaveText('今日飲水');
    await expect(widget.locator('[data-testid="hyd-widget-quick-250"]')).toBeVisible();
    await widget.locator('[data-testid="hyd-widget-quick-250"]').click();
    await expect(widget.locator('[data-testid="hyd-widget-total"] strong')).toHaveText('250');
  });

  test('22 quick buttons carry data-no-widget-drag; long-press on them never starts a drag', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    const cell = page.locator('[data-widget-id="home-hydration"]');
    const before = await cell.boundingBox();
    const quick = page.locator('[data-testid="hyd-widget-quick-250"]');
    await expect(quick).toHaveAttribute('data-no-widget-drag');
    // Long-press on the quick button (default mode)
    const box = (await quick.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(550);
    await page.mouse.up();
    await expect(quick).toHaveAttribute('data-no-widget-drag');
    const after = await cell.boundingBox();
    expect(Math.abs(after!.x - before!.x)).toBeLessThan(2);
    expect(Math.abs(after!.y - before!.y)).toBeLessThan(2);
    // Long-press never triggers an accidental water add (pointerdown preventDefault)
    await expect(page.locator('[data-testid="hyd-widget-total"] strong')).toHaveText('0');
    // A fresh short click still works as a button: +250 applied
    await quick.click();
    await expect(page.locator('[data-testid="hyd-widget-total"] strong')).toHaveText('250');
  });

  test('23 edit mode: quick actions are inert (pointer-events none), card remains draggable & resizable', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    await page.getByRole('button', { name: '編輯首頁' }).click();
    await expect(page.locator('[data-home-edit-mode]')).toBeAttached();
    const quick = page.locator('[data-testid="hyd-widget-quick-250"]');
    const pe = await quick.evaluate((el) => getComputedStyle(el).pointerEvents);
    expect(pe).toBe('none');
    await expect(page.locator('[data-testid="hyd-widget-total"] strong')).toHaveText('0');

    // Size selector appears after selecting the hydration cell
    const cell = page.locator('[data-widget-id="home-hydration"]');
    await cell.click();
    await expect(page.locator('.hwg-size-sel')).toBeVisible();
    await page.locator('.hwg-size-sel button', { hasText: '小' }).click();
    await expect(cell).toHaveClass(/hwg-cell--small/);

    // Long-press drag the hydration card to a free slot
    const before = await cell.boundingBox();
    const start = { x: before!.x + before!.width / 2, y: before!.y + before!.height / 2 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.waitForTimeout(500);
    await page.mouse.move(start.x - 240, start.y + 40, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const layout = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide-home-widget-layout-v1');
      const placements = raw ? JSON.parse(raw).state?.desktop ?? [] : [];
      return placements;
    });
    const hydPlacement = layout.find((p: { widgetId: string }) => p.widgetId === 'home-hydration');
    expect(hydPlacement).toBeTruthy();
    expect(hydPlacement.x).not.toBe(6);
  });

  test('24 geometry: no horizontal overflow at 1280 & 390, last row fully scrollable, widget within bounds', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(1280 + 1);
    const widget = page.locator('[data-testid="home-hydration-widget"]');
    await widget.scrollIntoViewIfNeeded();
    const boxHandle = await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="home-hydration-widget"]') as HTMLElement | null;
      const b = el?.getBoundingClientRect();
      return b && b.width > 0 ? { left: b.left, right: b.right } : null;
    });
    const boxV = (await boxHandle.jsonValue()) as { left: number; right: number };
    expect(boxV.right).toBeLessThanOrEqual(1280);
    expect(boxV.left).toBeGreaterThanOrEqual(0);

    // 390px: no horizontal overflow; hydration is the last widget on mobile
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await page.waitForSelector('[data-home-fixed-clock]', { timeout: 10000 });
    await closeDockIfOpen(page);
    await ensureHydrationWidget(page);
    const mScrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(mScrollWidth).toBeLessThanOrEqual(390 + 1);
    const mWidget = page.locator('[data-testid="home-hydration-widget"]');
    await mWidget.scrollIntoViewIfNeeded();
    const mBoxHandle = await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="home-hydration-widget"]') as HTMLElement | null;
      const b = el?.getBoundingClientRect();
      return b && b.width > 0 ? { left: b.left, right: b.right, top: b.top, bottom: b.bottom } : null;
    });
    const mBoxV = (await mBoxHandle.jsonValue()) as { left: number; right: number; top: number; bottom: number };
    expect(mBoxV.right).toBeLessThanOrEqual(390);
    expect(mBoxV.left).toBeGreaterThanOrEqual(0);
    // Last row must be fully inside the viewport when scrolled to bottom
    const inViewport = await mWidget.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.bottom <= window.innerHeight + 1 && r.top >= 0;
    });
    expect(inViewport).toBe(true);
  });

  test('25 screenshots: desktop wide + modal, 390 bottom sheet', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedHomeV1(page);
    for (const amount of [100, 250, 500]) {
      await page.locator(`[data-testid="hyd-widget-quick-${amount}"]`).click();
    }
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'e2e-screenshots/home-hydration-phase15b-desktop.png', clip: { x: 0, y: 0, width: 1280, height: 900 } });
    await page.locator('[data-testid="home-hydration-widget"]').click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'e2e-screenshots/home-hydration-phase15b-desktop-modal.png', clip: { x: 0, y: 0, width: 1280, height: 900 } });
  });
});

test.describe('Phase 1.5B — Hydration 390px visual', () => {
  test.setTimeout(90_000);

  test('screenshots: 390 bottom sheet with entries', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedHomeV1(page);
    const widget = page.locator('[data-testid="home-hydration-widget"]');
    await widget.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'e2e-screenshots/home-hydration-phase15b-390.png' });
    await widget.click();
    const panel = page.locator('[data-testid="hydration-tab"]');
    await expect(panel).toBeVisible({ timeout: 10000 });
    await panel.locator('[data-testid="hyd-quick-250"]').click();
    await panel.locator('[data-testid="hyd-quick-500"]').click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'e2e-screenshots/home-hydration-phase15b-390-modal.png' });
  });
});
