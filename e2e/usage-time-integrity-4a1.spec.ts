import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
async function boot(page: Page, requireActive = true) {
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  await page.route('http://127.0.0.1:47832/events', r => r.fulfill({ contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' }, body: ': no telemetry\n\n' }));
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    (window as any).__rejections = [];
    window.addEventListener('unhandledrejection', e => (window as any).__rejections.push(String(e.reason)));
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => true });
  });
  await page.goto('/'); await prepareInteractiveApp(page);
  await page.evaluate(async () => { (window as any).__usage = (await import((await (await fetch('/src/hooks/useUsageTracker.ts')).text()).match(/from "([^"]*\/src\/store\/useUsageStore\.ts[^"]*)"/)![1])).useUsageStore; });
  if (requireActive) await expect.poll(() => page.evaluate(() => !!(window as any).__usage.getState().currentSession)).toBe(true);
  return async () => { expect(errors).toEqual([]); expect(await page.evaluate(() => (window as any).__rejections)).toEqual([]); };
}
async function active(page: Page) { return page.evaluate(() => !!(window as any).__usage.getState().currentSession); }
async function elapsed(page: Page) { return page.evaluate(() => (window as any).__usage.getState().getTodayTotalMs()); }

test('initial owner arms idle without interaction; activity resets; idle route change stays paused', async ({ page }) => {
  await page.clock.install();
  const clean = await boot(page);
  // Acquisition occurred before clock installation. Re-arm through the real focus lifecycle,
  // then reload with clock installed to exercise initial mount, with no activity dispatched.
  await page.reload(); await prepareInteractiveApp(page);
  await page.evaluate(async () => { (window as any).__usage = (await import((await (await fetch('/src/hooks/useUsageTracker.ts')).text()).match(/from "([^"]*\/src\/store\/useUsageStore\.ts[^"]*)"/)![1])).useUsageStore; });
  await expect.poll(() => active(page)).toBe(true);
  await page.clock.fastForward(300_001);
  await expect.poll(() => active(page)).toBe(false);
  const stopped = await elapsed(page);
  await page.clock.fastForward(20_000); expect(await elapsed(page)).toBe(stopped);
  // Programmatic SPA navigation has no user activity and must not restart an idle owner.
  await page.evaluate(() => { history.pushState({}, '', '/calendar'); dispatchEvent(new PopStateEvent('popstate')); });
  await expect(page).toHaveURL(/calendar/); expect(await active(page)).toBe(false);
  await page.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' })));
  await expect.poll(() => active(page)).toBe(true);
  await page.clock.fastForward(240_000);
  await page.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' })));
  await page.clock.fastForward(120_000); expect(await active(page)).toBe(true);
  await page.clock.fastForward(180_001); await expect.poll(() => active(page)).toBe(false);
  await clean();
});

test('blur/hidden release ownership, focus/visible resume; route session preserves supervision', async ({ page }) => {
  await page.clock.install(); const clean = await boot(page);
  await page.clock.fastForward(20_000);
  await page.evaluate(() => { Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false }); dispatchEvent(new Event('blur')); });
  expect(await active(page)).toBe(false); const paused = await elapsed(page);
  await page.clock.fastForward(60_000); expect(await elapsed(page)).toBe(paused);
  await page.evaluate(() => { Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => true }); dispatchEvent(new Event('focus')); });
  await expect.poll(() => active(page)).toBe(true);
  await page.clock.fastForward(100_000);
  await page.evaluate(() => { history.pushState({}, '', '/calendar'); dispatchEvent(new PopStateEvent('popstate')); });
  await expect.poll(() => page.evaluate(() => (window as any).__usage.getState().currentSession?.moduleId)).toBe('calendar');
  await page.clock.fastForward(200_001); await expect.poll(() => active(page)).toBe(false);
  await page.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' })));
  await expect.poll(() => active(page)).toBe(true);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  const hidden = await elapsed(page); await page.clock.fastForward(60_000); expect(await elapsed(page)).toBe(hidden);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect.poll(() => active(page)).toBe(true);
  await page.clock.fastForward(10_000);
  await page.evaluate(() => dispatchEvent(new Event('blur')));
  const accounting = await page.evaluate(() => { const s = (window as any).__usage.getState(); return { total: s.dailyRecords.reduce((n: number, r: any) => n + r.totalDurationMs, 0), sum: s.sessions.reduce((n: number, r: any) => n + r.endedAt - r.startedAt, 0), persisted: JSON.parse(localStorage.getItem('lunartide-usage')!).version }; });
  expect(accounting.total).toBe(accounting.sum); expect(accounting.persisted).toBe(2); await clean();
});

test('midnight store, ring, previous-day bars and TRACE agree; retired bypass cannot unlock', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 9, 5, 0, 19) });
  const clean = await boot(page);
  await page.clock.pauseAt(new Date(2026, 9, 5, 0, 20));
  await page.evaluate(() => {
    const u = (window as any).__usage;
    u.setState({ dailyRecords: [], currentSession: { id: 'cross', moduleId: 'home', startedAt: +new Date(2026, 9, 4, 23, 50), dateKey: '2026-10-04' }, isTracking: true });
  });
  expect(await elapsed(page)).toBe(20 * 60_000);
  await page.getByTestId('top-utility-main').click();
  await page.getByRole('dialog', { name: '今日狀態' }).getByRole('button', { name: '作息', exact: true }).click();
  await expect(page.locator('.usage-ring-value')).toHaveText('0:20');
  const result = await page.evaluate(async () => {
    const s = (window as any).__usage.getState();
    const { projectTrace } = await import('/src/features/tidewatch/traceProjection.ts');
    const trace = projectTrace({ events: [], aggregates: [], legacyCount: 0 }, s.dailyRecords, s.currentSession, new Date());
    return { today: s.getTodayRecord().totalDurationMs, traceToday: trace.today.usage, previous: trace.range(7).at(-2)?.usage, open: !s.currentSession.endedAt };
  });
  expect(result).toEqual({ today: 1200000, traceToday: 1200000, previous: 600000, open: true });
  const heatmap = page.getByRole('grid', { name: '最近七天每日使用分鐘' });
  await expect(heatmap.getByRole('gridcell', { name: /10 分鐘.*10月4日/ })).toHaveCount(1);
  await expect(heatmap.getByRole('gridcell', { name: /20 分鐘.*10月5日/ })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.evaluate(() => (window as any).__usage.getState().setLockSettings({ enabled: true, dailyLimitMinutes: 20, allowTemporaryExtension: true }));
  await expect(page.getByTestId('usage-safe-stop')).toBeVisible();
  await expect(page.getByTestId('usage-lock-extend')).toHaveCount(0);
  await page.evaluate(() => (window as any).__usage.getState().grantPasswordBypass());
  await expect(page.getByTestId('usage-safe-stop')).toBeVisible(); await clean();
});

test('Web Lock handoff never tracks two tabs and ownership release finalizes once', async ({ page, context }) => {
  const cleanA = await boot(page);
  const second = await context.newPage();
  const cleanB = await boot(second, false);
  expect(await active(second)).toBe(false);
  expect(await active(page)).toBe(true);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false });
    dispatchEvent(new Event('blur'));
  });
  expect(await active(page)).toBe(false);
  await expect.poll(() => active(second)).toBe(true);
  await second.evaluate(() => {
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false });
    dispatchEvent(new Event('blur'));
  });
  const sessions = await second.evaluate(() => JSON.parse(localStorage.getItem('lunartide-usage')!).state.sessions);
  expect(sessions.length).toBeGreaterThanOrEqual(2);
  const ordered = [...sessions].sort((a, b) => a.startedAt - b.startedAt);
  for (let i = 1; i < ordered.length; i++) expect(ordered[i].startedAt).toBeGreaterThanOrEqual(ordered[i - 1].endedAt);
  await cleanA(); await cleanB(); await second.close();
});
