import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const COUNTDOWN_KEY = 'lunartide_countdown_v1';
const EVIDENCE = 'docs/reports/evidence/calendar-life-hub-phase3b-r';

const EVENTS = [
  {
    id: 'pinned-anniversary', title: '相識紀念日', targetAt: '2020-10-20', timezone: 'Asia/Shanghai',
    direction: 'since', recurrence: { type: 'yearly' }, kind: 'anniversary',
    subjects: [{ role: 'user', identityId: 'profile-synthetic' }, { role: 'agent', identityId: 'agent-synthetic' }],
    includeTargetDay: false, showTime: false, pinnedToHome: true, createdAt: 1, updatedAt: 1,
  },
  {
    id: 'ordinary-countdown', title: '旅行倒數', targetAt: '2026-10-25', timezone: 'Asia/Shanghai',
    direction: 'until', recurrence: { type: 'none' }, includeTargetDay: false, showTime: false,
    pinnedToHome: true, createdAt: 2, updatedAt: 2,
  },
  {
    id: 'invalid-anniversary', title: '待整理紀念日', targetAt: '2026-02-31', timezone: 'Asia/Shanghai',
    direction: 'auto', recurrence: { type: 'yearly' }, kind: 'birthday',
    subjects: [{ role: 'agent', identityId: 'missing-agent' }], includeTargetDay: false, showTime: false,
    pinnedToHome: true, createdAt: 3, updatedAt: 3,
  },
  {
    id: 'unpinned-anniversary', title: '不應出現在首頁', targetAt: '2020-10-15', timezone: 'Asia/Shanghai',
    direction: 'auto', recurrence: { type: 'yearly' }, kind: 'anniversary',
    includeTargetDay: false, showTime: false, pinnedToHome: false, createdAt: 4, updatedAt: 4,
  },
];

async function seed(page: Page) {
  await unlockWithDefaults(page);
  await page.route('http://127.0.0.1:47832/events', (route) => route.fulfill({
    contentType: 'text/event-stream',
    headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' },
    body: ': isolated synthetic telemetry\n\n',
  }));
  await page.addInitScript(({ key, events }) => {
    if (sessionStorage.getItem('phase3b-r-seeded')) return;
    sessionStorage.setItem('phase3b-r-seeded', '1');
    const app = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{},"version":0}');
    app.state = {
      ...app.state,
      auth: { authEnabled: false, localIdentity: { version: 1, profileId: 'profile-synthetic', accountId: 'account-synthetic', verifierScheme: 'sha256-legacy', credentialVerifier: 'synthetic', credentialSalt: '', createdAt: '2026-01-01T00:00:00.000Z' } },
      userName: '月見',
      profile: { displayName: '月見', status: '', bio: '', avatarInitial: '月', avatarColor: 'user' },
      partner: { id: 'agent-synthetic', name: 'agent', displayName: 'Rune', status: '', avatarInitial: 'R', avatarColor: 'char' },
      customEvents: [], countdowns: [], anniversaries: [],
    };
    localStorage.setItem('lunartide_data', JSON.stringify(app));
    localStorage.setItem(key, JSON.stringify({ version: 2, state: {
      schemaVersion: 2,
      _hydrated: true,
      widgetConfig: { size: 'medium', secondaryCount: 1, showBackgroundImage: false, hideElapsed: false },
      events,
    } }));
  }, { key: COUNTDOWN_KEY, events: EVENTS });
}

async function boot(page: Page, width = 1440, height = 900) {
  await page.clock.setFixedTime(new Date('2026-10-15T04:00:00.000Z'));
  await page.setViewportSize({ width, height });
  await seed(page);
  const errors = collectErrors(page);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
  await expect(page.getByTestId('home-countdown-widget')).toBeVisible({ timeout: 15_000 });
  await page.evaluate(async () => { await document.fonts.ready; });
  return errors;
}

const storedEvents = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}').state?.events ?? [], COUNTDOWN_KEY);

test('production Home owner keeps pinned visibility and ordinary countdown compatibility', async ({ page }) => {
  const errors = await boot(page);
  const widget = page.getByTestId('home-countdown-widget');
  await expect(widget).toHaveAttribute('data-pinned-count', '3');
  await expect(widget).toContainText('相識紀念日');
  await expect(widget).toContainText('旅行倒數');
  await expect(widget).toContainText('待整理紀念日');
  await expect(widget).not.toContainText('不應出現在首頁');
  await expect(widget.locator('[data-event-id="pinned-anniversary"]')).toHaveAttribute('data-anniversary-projection', 'true');
  await expect(widget.locator('[data-event-id="pinned-anniversary"] .hcap-item-meta small')).toContainText('2026-10-20 · 還有 5 天');
  await expect(widget.locator('[data-event-id="ordinary-countdown"]')).toHaveAttribute('data-anniversary-projection', 'false');
  await expect(widget.locator('[data-event-id="ordinary-countdown"] .hcap-item-meta small')).toContainText('2026-10-25 · 還有 10 天');
  expect(errors).toEqual({ consoleErrors: [], pageErrors: [] });
});

test('partial legacy-compatible fields stay explicit and projection causes no persistence mutation', async ({ page }) => {
  await boot(page);
  const before = await storedEvents(page);
  const partial = page.locator('[data-event-id="invalid-anniversary"]');
  await expect(partial).toHaveAttribute('data-projection-calculability', 'invalid');
  await expect(partial).toHaveAttribute('data-projection-issues', /invalid-date|unknown-identity/);
  await expect(partial).toContainText('日期待確認');
  await expect(partial.locator('.hcap-item-count')).toContainText('待確認');
  await partial.locator('.hcap-item-btn').click();
  await expect(page.getByTestId('countdown-popover').getByTestId('countdown-anniversary-link')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.reload({ waitUntil: 'commit' });
  await expect(page.getByTestId('home-countdown-widget')).toBeVisible({ timeout: 15_000 });
  expect(await storedEvents(page)).toEqual(before);
});

test('desktop popover preserves Edit and Unpin actions', async ({ page }) => {
  await boot(page);
  const row = page.locator('[data-event-id="pinned-anniversary"] .hcap-item-btn');
  await row.click();
  const popover = page.getByTestId('countdown-popover');
  await expect(popover).toBeVisible();
  await popover.getByRole('button', { name: '編輯' }).click();
  await expect(page.getByRole('dialog', { name: '編輯倒數' })).toBeVisible();
  await page.getByRole('dialog', { name: '編輯倒數' }).getByRole('button', { name: '取消' }).click();
  await row.click();
  await page.getByTestId('countdown-popover').getByRole('button', { name: '取消置頂' }).click();
  await expect(page.locator('[data-event-id="pinned-anniversary"]')).toHaveCount(0);
  const events = await storedEvents(page);
  expect(events.find((event: { id: string; pinnedToHome: boolean }) => event.id === 'pinned-anniversary')?.pinnedToHome).toBe(false);
  expect(events.find((event: { id: string }) => event.id === 'pinned-anniversary')).toBeTruthy();
});

test('mobile uses the existing sheet, Escape closes it, and focus returns to the row', async ({ page }) => {
  await boot(page, 390, 844);
  const row = page.locator('[data-event-id="pinned-anniversary"] .hcap-item-btn');
  await row.click();
  await expect(page.getByTestId('countdown-sheet')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('countdown-sheet')).toHaveCount(0);
  await expect(row).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

test('anniversary navigation uses the projected occurrence and matches Calendar', async ({ page }) => {
  await boot(page);
  await page.locator('[data-event-id="pinned-anniversary"] .hcap-item-btn').click();
  await page.getByTestId('countdown-popover').getByTestId('countdown-anniversary-link').click();
  await expect(page).toHaveURL(/\/calendar\?date=2026-10-20&view=anniversary/);
  await expect(page.getByTestId('anniversary-panel')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('anniversary-panel')).toContainText('相識紀念日');
  await expect(page.getByTestId('anniversary-panel')).toContainText('2026-10-20');
});

test('no pinned event leaves the production Home widget unmounted', async ({ page }) => {
  await boot(page);
  await page.evaluate((key) => {
    const value = JSON.parse(localStorage.getItem(key) || '{}');
    value.state.events = value.state.events.map((event: { pinnedToHome: boolean }) => ({ ...event, pinnedToHome: false }));
    localStorage.setItem(key, JSON.stringify(value));
  }, COUNTDOWN_KEY);
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('home-countdown-widget')).toHaveCount(0);
});

test('desktop and mobile light/dark production evidence', async ({ page }, testInfo) => {
  const sizes = [
    { name: 'desktop-1440', width: 1440, height: 900 },
    { name: 'mobile-360', width: 360, height: 800 },
    { name: 'mobile-390', width: 390, height: 844 },
    { name: 'mobile-430', width: 430, height: 932 },
  ];
  await boot(page);
  for (const size of sizes) {
    await page.setViewportSize({ width: size.width, height: size.height });
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((nextTheme) => {
        const app = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{},"version":0}');
        app.state = { ...app.state, theme: nextTheme };
        localStorage.setItem('lunartide_data', JSON.stringify(app));
      }, theme);
      await page.reload({ waitUntil: 'commit' });
      await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
      const boundaryNoticeClose = page.getByRole('button', { name: '關閉界限通知' });
      if (await boundaryNoticeClose.isVisible().catch(() => false)) await boundaryNoticeClose.click();
      const widget = page.getByTestId('home-countdown-widget');
      await expect(widget).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await page.evaluate(async () => { await document.fonts.ready; });
      await widget.scrollIntoViewIfNeeded();
      await expect.poll(async () => {
        const box = await widget.boundingBox();
        return box ? box.y >= 0 && box.y < size.height && box.height > 0 : false;
      }).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({ path: `${EVIDENCE}/${size.name}-${theme}-${testInfo.project.name}.png` });
    }
  }
});
