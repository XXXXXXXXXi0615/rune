import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const COUNTDOWN_KEY = 'lunartide_countdown_v1';
const EVIDENCE = 'docs/reports/evidence/calendar-life-hub-phase3a';

async function waitForFonts(page: Page) {
  await page.evaluate(async () => { await document.fonts.ready; });
}

async function setProductionTheme(page: Page, theme: 'light' | 'dark') {
  await page.evaluate((nextTheme) => {
    const app = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{},"version":0}');
    app.state = { ...app.state, theme: nextTheme };
    localStorage.setItem('lunartide_data', JSON.stringify(app));
  }, theme);
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('anniversary-panel')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await waitForFonts(page);
}

async function seed(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(({ countdownKey }) => {
    const app = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{},"version":0}');
    app.state = {
      ...app.state,
      auth: { authEnabled: false, localIdentity: { version: 1, profileId: 'profile-synthetic', accountId: 'account-synthetic', verifierScheme: 'sha256-legacy', credentialVerifier: 'synthetic', credentialSalt: '', createdAt: '2026-01-01T00:00:00.000Z' } },
      userName: '月見', profile: { displayName: '月見', status: '', bio: '', avatarInitial: '月', avatarColor: 'user' },
      partner: { id: 'agent-synthetic', name: 'agent', displayName: 'Rune', status: '', avatarInitial: 'R', avatarColor: 'char' },
      customEvents: [
        { id: 'calendar-birthday', type: 'event', date: '2020-10-15', title: '日曆生日', completed: false, description: '', isAllDay: true, category: 'birthday', repeat: 'yearly' },
        { id: 'calendar-distinct', type: 'event', date: '2020-10-15', title: '同日不同事件', completed: false, description: '', isAllDay: true, category: 'anniversary', repeat: 'yearly' },
      ],
      countdowns: [{ id: 'legacy-countdown', title: '舊版重要日', targetDate: '2019-06-01', type: 'anniversary', color: 'gold', pinned: false, createdAt: 1, updatedAt: 1 }],
      anniversaries: [{ id: 'legacy-anniversary', title: '舊版紀念', date: '2018-03-02', pinned: false }],
    };
    localStorage.setItem('lunartide_data', JSON.stringify(app));
    localStorage.setItem(countdownKey, JSON.stringify({ version: 2, state: { schemaVersion: 2, _hydrated: true, widgetConfig: { size: 'medium', secondaryCount: 1, showBackgroundImage: false, hideElapsed: false }, events: [
      { id: 'canonical-main', title: '相識紀念日', targetAt: '2020-10-15', timezone: 'Asia/Shanghai', direction: 'since', recurrence: { type: 'yearly' }, kind: 'anniversary', subjects: [{ role: 'user', identityId: 'profile-synthetic' }, { role: 'agent', identityId: 'agent-synthetic' }], includeTargetDay: false, showTime: false, pinnedToHome: true, createdAt: 1, updatedAt: 1 },
      { id: 'canonical-partial', title: '尚待整理的重要日', targetAt: '2024-12-31', timezone: 'Asia/Shanghai', direction: 'auto', recurrence: { type: 'none' }, includeTargetDay: false, showTime: false, pinnedToHome: false, createdAt: 2, updatedAt: 2 },
      { id: 'canonical-invalid', title: '無效日期資料', targetAt: '2026-02-30', timezone: 'Asia/Shanghai', direction: 'auto', recurrence: { type: 'yearly' }, kind: 'important-date', includeTargetDay: false, showTime: false, pinnedToHome: false, createdAt: 3, updatedAt: 3 },
    ] } }));
  }, { countdownKey: COUNTDOWN_KEY });
}

async function boot(page: Page, width = 1440, height = 900, date = '2026-10-15') {
  await page.setViewportSize({ width, height });
  // Anniversary metrics are derived from runtime today. Keep the acceptance
  // baseline deterministic instead of letting the wall clock silently change
  // the expected next occurrence after the freeze date.
  await page.clock.setFixedTime(new Date('2026-10-15T04:00:00.000Z'));
  await seed(page);
  const errors = collectErrors(page);
  await page.goto(`/calendar?date=${date}&view=anniversary`, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('anniversary-panel')).toBeVisible({ timeout: 15_000 });
  return errors;
}

test('deep link opens the existing docked inspector with one anniversary panel', async ({ page }) => {
  await boot(page);
  await waitForFonts(page);
  await expect(page.getByTestId('calendar-utility-panel')).toHaveAttribute('data-presentation', 'docked');
  await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(1);
  await expect(page.getByTestId('anniversary-panel')).toHaveCount(1);
  await expect(page).toHaveURL(/view=anniversary/);
});

test('all four source families remain visible and source-labelled', async ({ page }) => {
  await boot(page);
  const panel = page.getByTestId('anniversary-panel');
  await expect(panel).toContainText('相識紀念日');
  await expect(panel).toContainText('日曆生日');
  await expect(panel).toContainText('舊版重要日');
  await expect(panel).toContainText('舊版紀念');
  await expect(panel).toContainText('其他重要日期6 項');
  await expect(panel.getByRole('button', { name: '查看 相識紀念日' })).toHaveCount(0);
});

test('selected date chooses occurrence while metrics stay based on current runtime date', async ({ page }) => {
  await boot(page, 1440, 900, '2027-10-15');
  const panel = page.getByTestId('anniversary-panel');
  await expect(panel).toContainText('2027-10-15 有 3 個重要日期');
  await expect(panel.locator('.anniversary-hero')).toContainText('相識紀念日');
  // Projection metrics stay anchored to the runtime date (2026-10-15 in this
  // acceptance environment); selectedDate only changes occurrence context.
  await expect(panel.locator('.anniversary-hero')).toContainText('下次日期2026-10-15');
});

test('partial, invalid, unknown recurrence and possible ambiguity remain explicit', async ({ page }) => {
  await boot(page);
  const panel = page.getByTestId('anniversary-panel');
  await expect(panel).toContainText('重複規則未知');
  await expect(panel).toContainText('日期待確認');
  await expect(panel).toContainText('無效日期資料');
  await expect(panel).not.toContainText('使用者 · 月見');
});

test('utility switching replaces content in the same shell', async ({ page }) => {
  await boot(page);
  const shell = page.getByTestId('calendar-utility-panel');
  await shell.evaluate((node) => { node.dataset.instanceProof = 'same'; });
  await page.getByRole('navigation', { name: '日曆工具' }).getByRole('button', { name: '日程' }).click();
  await expect(shell).toHaveAttribute('data-instance-proof', 'same');
  await expect(page.getByTestId('anniversary-panel')).toHaveCount(0);
  await page.getByRole('navigation', { name: '日曆工具' }).getByRole('button', { name: '紀念日' }).click();
  await expect(shell).toHaveAttribute('data-instance-proof', 'same');
});

test('reselecting the anniversary icon closes the compact Inspector', async ({ page }) => {
  await boot(page, 390, 844);
  const tabs = page.getByRole('navigation', { name: '日曆工具' });
  await tabs.getByRole('button', { name: '紀念日' }).click();
  await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(0);
  await expect(page.locator('.cal-day[aria-pressed="true"]')).toBeFocused();
});

test('mobile sheet closes with Escape and returns focus to the selected day', async ({ page }) => {
  await boot(page, 390, 844);
  await expect(page.getByTestId('calendar-utility-panel')).toHaveAttribute('data-presentation', 'modal');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(0);
  await expect(page.locator('.cal-day[aria-pressed="true"]')).toBeFocused();
});

test('mobile sheet traps focus and its body is the only overflowing panel region', async ({ page }) => {
  await boot(page, 360, 800);
  const shell = page.getByTestId('calendar-utility-panel');
  await shell.getByRole('button', { name: '關閉紀念日面板' }).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(shell.locator('.anniversary-list-item').last()).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  expect(await shell.locator('.calendar-utility-panel__body').evaluate((node) => node.scrollHeight >= node.clientHeight && node.scrollWidth === node.clientWidth)).toBe(true);
});

test('desktop docked inspector does not dim or overlay the month grid', async ({ page }) => {
  await boot(page);
  await setProductionTheme(page, 'dark');
  const proof = await page.locator('.timehub-calendar-card').evaluate((card) => {
    const cardStyle = getComputedStyle(card);
    const center = card.getBoundingClientRect();
    const stack = document.elementsFromPoint(center.left + center.width / 2, center.top + center.height / 2);
    return {
      opacity: cardStyle.opacity,
      filter: cardStyle.filter,
      backgroundColor: cardStyle.backgroundColor,
      coveringClasses: stack
        .slice(0, stack.indexOf(card))
        .filter((node) => !card.contains(node))
        .map((node) => (node as HTMLElement).className),
      overlays: document.querySelectorAll('.mobile-shell-overlay, .calendar-event-backdrop').length,
    };
  });
  expect(proof.opacity).toBe('1');
  expect(proof.filter).toBe('none');
  expect(proof.overlays).toBe(0);
  expect(proof.coveringClasses).toEqual([]);
});

test('mobile light Inspector uses opaque readable secondary metadata', async ({ page }) => {
  await boot(page, 390, 844);
  await setProductionTheme(page, 'light');
  const selectors = [
    '.calendar-inspector-meta',
    '.calendar-inspector-tabs button:not(.is-active)',
    '.anniversary-identity small',
    '.anniversary-metrics dt',
    '.anniversary-list-head span',
  ];
  for (const selector of selectors) {
    const style = await page.locator(selector).first().evaluate((node) => {
      const computed = getComputedStyle(node);
      return { color: computed.color, opacity: computed.opacity };
    });
    expect(style.opacity, selector).toBe('1');
    expect(style.color, selector).toMatch(/^(?:rgb\(|color\(srgb )/);
    expect(style.color, selector).not.toContain('/');
  }
});

for (const width of [360, 390, 430]) {
  test(`mobile ${width} scroll reaches the last anniversary without trapping the header`, async ({ page }) => {
    await boot(page, width, width === 430 ? 932 : width === 390 ? 844 : 800);
    const shell = page.getByTestId('calendar-utility-panel');
    const body = shell.locator('.calendar-utility-panel__body');
    const close = shell.getByRole('button', { name: '關閉紀念日面板' });
    const lastItem = shell.locator('.anniversary-list-item').last();
    const headerBefore = await close.boundingBox();
    await body.evaluate((node) => { node.scrollTop = node.scrollHeight; });
    await expect(lastItem).toBeInViewport();
    await expect(close).toBeVisible();
    const headerAfter = await close.boundingBox();
    expect(Math.abs((headerAfter?.y ?? 0) - (headerBefore?.y ?? 0))).toBeLessThan(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    const scrollOwners = await shell.evaluate((node) => Array.from(node.querySelectorAll<HTMLElement>('*')).filter((child) => {
      const style = getComputedStyle(child);
      return child.scrollHeight > child.clientHeight + 1 && /(auto|scroll)/.test(style.overflowY);
    }).map((child) => child.className));
    expect(scrollOwners).toEqual(['calendar-utility-panel__body']);
  });
}

test('desktop light and dark visual evidence', async ({ page }) => {
  await boot(page);
  for (const theme of ['light', 'dark'] as const) {
    await setProductionTheme(page, theme);
    await page.screenshot({ path: `${EVIDENCE}/desktop-${theme}-1440x900.png`, fullPage: true });
    await expect(page.getByTestId('anniversary-panel')).toBeVisible();
  }
});

test('mobile light and dark evidence across required compact widths', async ({ page }) => {
  for (const width of [360, 390, 430]) {
    await page.context().clearCookies();
    await page.setViewportSize({ width, height: width === 430 ? 932 : width === 390 ? 844 : 800 });
    if (width === 360) await seed(page);
    await page.goto('/calendar?date=2026-10-15&view=anniversary', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId('anniversary-panel')).toBeVisible({ timeout: 15_000 });
    for (const theme of ['light', 'dark'] as const) {
      await setProductionTheme(page, theme);
      await page.screenshot({ path: `${EVIDENCE}/mobile-${theme}-${width}.png`, fullPage: true });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  }
});

test('read-only integration preserves both persistence owners through reload without runtime errors', async ({ page }) => {
  const errors = await boot(page);
  const before = await page.evaluate((key) => ({ app: localStorage.getItem('lunartide_data'), countdown: localStorage.getItem(key) }), COUNTDOWN_KEY);
  await page.reload({ waitUntil: 'commit' });
  await expect(page.getByTestId('anniversary-panel')).toBeVisible({ timeout: 15_000 });
  const after = await page.evaluate((key) => ({ app: localStorage.getItem('lunartide_data'), countdown: localStorage.getItem(key) }), COUNTDOWN_KEY);
  expect(JSON.parse(after.app!).state.customEvents).toEqual(JSON.parse(before.app!).state.customEvents);
  expect(JSON.parse(after.app!).state.anniversaries).toEqual(JSON.parse(before.app!).state.anniversaries);
  expect(JSON.parse(after.countdown!).state.events).toEqual(JSON.parse(before.countdown!).state.events);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

