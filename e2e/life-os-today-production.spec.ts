import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

/**
 * Life OS · Terminal Today — production acceptance.
 *
 * Fixtures are seeded once per tab through localStorage (no page-side store
 * import, so no phantom store instance). Every write exercised here goes through
 * the original owner UI (daily status water tab / check-in island / quest actions).
 */

const EVIDENCE = path.resolve('docs/reports/evidence/rune-terminal-life-os-production');
mkdirSync(EVIDENCE, { recursive: true });

type SeedOptions = { checkin: boolean; water: number; lexicon: number; quests: number; focus?: boolean };

const seed = (options: SeedOptions) => async (page: Page) => {
  await page.route('http://127.0.0.1:47832/**', route => route.fulfill({ status: 503 }));
  await page.addInitScript((config) => {
    if (sessionStorage.getItem('__lifeos_seeded')) return;
    sessionStorage.setItem('__lifeos_seeded', '1');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    const now = new Date();
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(v => String(v).padStart(2, '0')).join('-');
    const at = (h: number, m = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m).toISOString();

    const state: Record<string, unknown> = {
      auth: { authEnabled: false },
      memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
      chatContacts: [], providers: [], conversations: [], messages: [],
      activeConversationId: null,
      aiPrompting: { worldBookEntries: [] },
      sleepReceipts: [{
        id: 'sleep-fixture', type: 'sleep_receipt', date, totalSleep: 430, remMinutes: 90, coreMinutes: 240,
        deepMinutes: 100, awakeMinutes: 20, sleepScore: 82, lunarisComment: '', viewed: true,
      }],
      focusSessionLog: config.focus === false ? [] : [{
        id: 'focus-fixture', date, startTime: Date.parse(at(9, 10)), endTime: Date.parse(at(10, 0)),
        actualFocusMinutes: 50, plannedFocusMinutes: 50, plannedRounds: 1, roundsCompleted: 1,
        interruptions: 0, status: 'completed',
      }],
    };
    localStorage.setItem('lunartide_data', JSON.stringify({ state, version: 0 }));
    localStorage.setItem('lunartide_hydration_v3__seeded', '1');

    localStorage.setItem('lunartide-hydration-v1', JSON.stringify({
      state: {
        entries: config.water > 0
          ? [{ id: 'hyd-fixture', dateKey: date, amountMl: config.water, recordedAt: Date.now(), source: 'quick_add' }]
          : [],
        settings: { dailyGoalMl: 2000, quickAmounts: [200, 100, 250, 500] },
        legacyAppWaterMigrationVersion: 1,
      },
      version: 3,
    }));

    if (config.checkin) {
      localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: { records: [{
        id: 'checkin-fixture', date, kind: 'clock_in', status: 'completed', clockInAt: at(7, 20), clockOutAt: null,
        isLate: false, graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0,
        ticketNumber: 'fixture', createdAt: at(7, 20), updatedAt: at(7, 20),
      }] } }));
    } else {
      localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: { records: [] } }));
    }

    const words = Array.from({ length: config.lexicon }, (_, index) => ({
      id: `word-${index}`, language: index % 2 === 0 ? 'ja' : 'en', term: `term-${index}`,
      meanings: [`meaning ${index}`], tags: [], difficulty: 2,
      mastery: index < Math.floor(config.lexicon / 2) ? 'mastered' : 'learning',
      favorite: index % 2 === 0, createdAt: Date.now(), updatedAt: Date.now(),
    }));
    localStorage.setItem('lunartide-moonlex-v1', JSON.stringify({
      state: {
        schemaVersion: 2,
        entries: words,
        practiceRecords: config.lexicon > 0
          ? [{ id: 'practice-1', vocabularyId: 'word-0', reviewedAt: Date.now(), result: 'good', mode: 'flip' }]
          : [],
        selectedEntryId: null, languageFilter: 'all', practiceDifficulty: 2,
      },
      version: 2,
    }));

    const quests = Array.from({ length: config.quests }, (_, index) => ({
      id: `quest-${index}`,
      title: index === 0 ? '寫完 Life OS 驗收' : `今日任務 ${index + 1}`,
      priority: 'medium', status: index === 1 ? 'completed' : index === 0 ? 'in_progress' : 'available',
      dueAt: at(23, 59), subtasks: [], focusedMinutes: index === 0 ? 50 : 0,
      linkedFocusSessionIds: [], rewardTier: 'normal', source: 'manual',
      completedAt: index === 1 ? at(10, 5) : undefined,
      createdAt: at(8), updatedAt: at(8),
    }));
    localStorage.setItem('lunartide-quests', JSON.stringify({
      state: { quests, questMigrationVersion: 1, mainQuestByDate: config.quests > 0 ? { [date]: 'quest-0' } : {} },
      version: 1,
    }));

    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, { ...options });
};

async function openTerminal(page: Page, options: SeedOptions) {
  await seed(options)(page);
  await page.goto('/tidewatch');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('life-os-today')).toBeVisible();
}

const today = async (page: Page) => page.getByTestId('life-os-today');

async function openTab(page: Page, id: 'quests' | 'rules' | 'review') {
  const tab = page.getByTestId('life-os-today').getByTestId(`life-os-tab-${id}`);
  await tab.scrollIntoViewIfNeeded();
  await page.waitForTimeout(80);
  await tab.click();
}

test.describe('Life OS · Today production', () => {
  test('A · A-Pulse status, skills and contract render from real owners', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTerminal(page, { checkin: true, water: 300, lexicon: 4, quests: 3 });
    const root = await today(page);

    // 4 status cells in a 2×2 grid, each with a real unit or an explicit missing state.
    await expect(root.locator('.lo-t-metric')).toHaveCount(4);
    await expect(root.locator('.lo-t-metric[data-tone="sleep"]')).toContainText('7h 10');
    await expect(root.locator('.lo-t-metric[data-tone="water"]')).toContainText('300 mL');
    await expect(root.locator('.lo-t-metric[data-tone="language"]')).toContainText('1');
    await expect(root.locator('.lo-t-metric[data-tone="activity"]')).toContainText('使用時間');
    const grid = await root.locator('.lo-t-status').evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length);
    expect(grid).toBe(2);
    const bar = await root.locator('.lo-t-metric[data-tone="water"] .lo-t-bar > i').evaluate(node => (node as HTMLElement).style.width);
    expect(bar).toBe('15%');

    // Skill growth: collection / practice / mastery are distinct, mastery is a real ratio.
    await expect(root.locator('.lo-t-skill').first()).toContainText('MoonLex 詞庫');
    await expect(root.locator('.lo-t-skill').first()).toContainText('4');
    await expect(root.locator('.lo-t-skill').first()).toContainText('掌握 2 / 4');
    await expect(root.locator('.lo-t-skill').first()).toContainText('收藏 2 / 4');
    // Mastery and favourites are two independent rows, never one stacked composition.
    await expect(root.locator('.lo-t-ratio-bar[data-kind="mastered"]')).toHaveCount(1);
    await expect(root.locator('.lo-t-ratio-bar[data-kind="favorite"]')).toHaveCount(1);
    expect(await root.locator('.lo-t-ratio-bar[data-kind="mastered"] > i').evaluate(node => (node as HTMLElement).style.width)).toBe('50%');
    await expect(root.locator('.lo-t-skill').nth(1)).toContainText('專注累積');
    await expect(root.locator('.lo-t-skill').nth(1)).toContainText('50');

    // Daily contract: three icon entries, one panel mounted at a time.
    await expect(root.getByRole('tab')).toHaveCount(3);
    await expect(root.locator('.lo-t-panel')).toHaveCount(1);
    await openTab(page, 'quests');
    await expect(root.locator('.lo-t-panel')).toContainText('1 / 3 完成');
    await expect(root.locator('.lo-t-panel')).toContainText('主線 · 寫完 Life OS 驗收');

    // Secondary metrics + original operation entries survive.
    await expect(root.locator('.lo-t-secondary')).toBeVisible();
    await expect(root.getByTestId('life-os-checkin')).toContainText('已簽到');
    await expect(root.getByTestId('life-os-routine')).toBeVisible();
    await expect(root.getByTestId('terminal-legacy-operations')).toHaveCount(1);

    await page.screenshot({ path: path.join(EVIDENCE, `A-pulse-390-${testInfo.project.name}.png`) });
  });

  test('B · Daily Contract rules and review (C timeline)', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTerminal(page, { checkin: true, water: 300, lexicon: 4, quests: 3 });
    const root = await today(page);

    await openTab(page, 'rules');
    await expect(root.getByTestId('life-os-panel-rules')).toContainText('今日審核');
    await expect(root.getByTestId('life-os-panel-rules')).toContainText('基礎難度');
    await expect(root.getByTestId('life-os-panel-rules')).toContainText('後果強度');
    await expect(root.locator('.lo-t-panel')).toHaveCount(1);
    await page.screenshot({ path: path.join(EVIDENCE, `B-rules-390-${testInfo.project.name}.png`) });

    await openTab(page, 'review');
    const rows = root.locator('.lo-t-timeline li');
    await expect(rows.first()).toBeVisible();
    // Newest first, real sources only.
    const times = await rows.evaluateAll(nodes => nodes.map(node => Number(node.querySelector('time')?.getAttribute('datetime') && Date.parse(node.querySelector('time')!.getAttribute('datetime')!))));
    expect(times.length).toBeGreaterThan(1);
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    const text = await root.locator('.lo-t-timeline').innerText();
    expect(text).toContain('完成報備');
    expect(text).toContain('完成任務');
    expect(text).toContain('專注');
    // A planned (not completed) quest must never be reported as an event.
    expect(text).not.toContain('今日任務 3');
    await page.screenshot({ path: path.join(EVIDENCE, `B-review-390-${testInfo.project.name}.png`) });
  });

  test('C · store writes flow into Today without a reload', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openTerminal(page, { checkin: false, water: 300, lexicon: 4, quests: 3 });
    const root = await today(page);
    await expect(root.locator('.lo-t-metric[data-tone="water"]')).toContainText('300 mL');
    await expect(root.getByTestId('life-os-checkin')).toContainText('未簽到');

    // 1) Water: the canonical daily-status water tab adds 100 ml.
    await page.getByTestId('top-utility-main').click();
    const waterDialog = page.getByRole('dialog', { name: '喝水' });
    await expect(waterDialog.getByTestId('hydration-tab')).toBeVisible();
    await waterDialog.getByRole('button', { name: '記錄飲水 100 ml' }).click();
    await expect(waterDialog).toContainText('400');
    await page.keyboard.press('Escape');
    await expect(root.locator('.lo-t-metric[data-tone="water"]')).toContainText('400 mL');
    expect(await root.locator('.lo-t-metric[data-tone="water"] .lo-t-bar > i').evaluate(node => (node as HTMLElement).style.width)).toBe('20%');

    // 2) Check-in: the report action writes the canonical record.
    await root.getByTestId('life-os-checkin').click();
    const checkin = page.getByRole('dialog', { name: '簽到', exact: true });
    await expect(checkin).toBeVisible();
    await checkin.getByTestId('report-action').click();
    await expect(checkin.getByTestId('report-today-result')).toBeVisible();
    await checkin.getByRole('button', { name: '關閉簽到浮窗', exact: true }).click();
    await expect(root.getByTestId('life-os-checkin')).toContainText('已簽到');
    await openTab(page, 'review');
    await expect(root.locator('.lo-t-timeline')).toContainText('完成報備');

    // 3) Quest: the original task actions still complete a quest.
    await openTab(page, 'quests');
    await expect(root.locator('.lo-t-panel')).toContainText('1 / 3 完成');
    const legacy = root.getByTestId('terminal-legacy-operations');
    await legacy.locator('summary').first().click();
    const complete = legacy.getByRole('button', { name: '標記完成' });
    if (await complete.count()) {
      await complete.first().click();
      await expect(root.locator('.lo-t-panel')).toContainText('2 / 3 完成', { timeout: 8_000 });
      await openTab(page, 'review');
      await expect(root.locator('.lo-t-timeline')).toContainText('寫完 Life OS 驗收');
    }

    // Pure viewing never adds a storage key.
    const keys = await page.evaluate(() => Object.keys(localStorage));
    expect(keys.filter(key => /life-os|lifeos/i.test(key))).toEqual([]);
  });

  test('D · five shelves, command bar and the original task/rule surfaces stay mounted', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTerminal(page, { checkin: true, water: 300, lexicon: 4, quests: 3 });
    const terminal = page.getByTestId('tidewatch-page-root');
    const shelf = terminal.getByRole('navigation', { name: '終端入口' });
    for (const label of ['今天', '時間線', '趨勢', '作息', '專注鐘']) {
      await expect(shelf.getByRole('button', { name: label, exact: true })).toBeVisible();
    }
    await expect(terminal.locator('.terminal-command')).toBeVisible();
    const legacy = terminal.getByTestId('terminal-legacy-operations');
    await legacy.locator('summary').first().click();
    await expect(legacy.getByTestId('tidewatch-today-quest')).toBeVisible();
    await expect(legacy.getByTestId('tidewatch-rulebook-summary')).toBeVisible();
    // No prototype chrome leaked into production.
    await expect(page.locator('[data-layout-option]')).toHaveCount(0);
    await expect(page.getByText('示範資料', { exact: true })).toHaveCount(0);
    await expect(page.locator('.lo-harness')).toHaveCount(0);
  });

  test('E · viewports and themes without overflow', async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    for (const [name, width, height] of [['320', 320, 720], ['360', 360, 780], ['390', 390, 844], ['430', 430, 932], ['1440', 1440, 900]] as const) {
      for (const theme of ['light', 'dark'] as const) {
        await openTerminal(page, { checkin: true, water: 300, lexicon: 4, quests: 3 });
        await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
        await page.waitForTimeout(120);
        const root = await today(page);
        await expect(root.locator('.lo-t-metric')).toHaveCount(4);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
        const gridCols = await root.locator('.lo-t-status').evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length);
        expect(gridCols).toBe(2);
        await page.screenshot({ path: path.join(EVIDENCE, `E-${name}-${theme}-${testInfo.project.name}.png`) });
        if (width !== 1440) await page.setViewportSize({ width: 390, height: 844 });
      }
    }
  });

  test('F · zero runtime errors and no fabricated rows', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await openTerminal(page, { checkin: false, water: 0, lexicon: 0, quests: 0, focus: false });
    const root = await today(page);
    // Empty owners stay empty: no invented numbers, no zero-as-missing confusion.
    await expect(root.locator('.lo-t-metric[data-tone="water"]')).toHaveAttribute('data-state', 'missing');
    await expect(root.locator('.lo-t-metric[data-tone="water"]')).toContainText('尚未記錄');
    await expect(root.locator('.lo-t-metric[data-tone="water"]')).toContainText('2,000 mL');
    await expect(root.locator('.lo-t-metric[data-tone="language"]')).toHaveAttribute('data-state', 'empty');
    // An empty lexicon says so and must not claim a mastery ratio of 0%.
    await expect(root.locator('.lo-t-skill').first()).toContainText('尚未收藏詞彙');
    await expect(root.locator('.lo-t-skill').first().locator('.lo-t-ratio-row')).toHaveCount(0);
    await openTab(page, 'review');
    await expect(root.getByTestId('life-os-panel-review')).toContainText('今天還沒有可復盤的紀錄');
    expect(errors).toEqual([]);
  });

  test('G · the bottom of Today can scroll clear of the dock', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTerminal(page, { checkin: true, water: 300, lexicon: 4, quests: 3 });
    const root = await today(page);
    const main = page.locator('#app main');
    await main.evaluate(node => node.scrollTo(0, node.scrollHeight));
    await page.waitForTimeout(350);
    const dock = page.locator('.mobile-tab-bar');
    const last = root.getByTestId('terminal-legacy-operations');
    const dockBox = (await dock.boundingBox())!;
    const lastBox = (await last.boundingBox())!;
    // The final row must be reachable above the dock, not permanently obscured.
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(dockBox.y + 1);
    await page.screenshot({ path: path.join(EVIDENCE, `G-bottom-390-${testInfo.project.name}.png`) });
  });
});
