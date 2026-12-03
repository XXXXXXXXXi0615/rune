import { test, expect, type Page } from '@playwright/test';

const runtimeErrors = new WeakMap<Page, string[]>();

async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
      profile: { displayName: 'Idle QA', avatarInitial: 'I', avatarColor: 'user' },
      memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] },
    }, version: 0 }));
  });
}

async function ready(page: Page) {
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  runtimeErrors.set(page, errors);
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`page:${error.message}`));
  page.on('unhandledrejection', (error) => errors.push(`unhandled:${String(error)}`));
  await seed(page);
});
test.afterEach(async ({ page }) => { expect(runtimeErrors.get(page)).toEqual([]); });

test('120 simulated seconds rotate presentations without adjacent repeats or rare-action spam', async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.requestAnimationFrame.bind(window); let count = 0;
    window.requestAnimationFrame = (callback) => { count += 1; return original(callback); };
    Object.defineProperty(window, '__idleRafCount', { get: () => count });
  });
  await page.clock.install({ time: new Date(2026, 7, 13, 10, 0, 0) });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await ready(page);
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-timer-owner', 'companion-idle-planner');
  await host.evaluate((node) => {
    const history: Array<{ action: string | null; expression: string | null; at: number }> = [];
    const record = () => history.push({ action: node.getAttribute('data-idle-action'), expression: node.querySelector('.companion-pet')?.getAttribute('data-expression') ?? null, at: Date.now() });
    record(); new MutationObserver(record).observe(node, { subtree: true, attributes: true, attributeFilter: ['data-idle-action', 'data-expression'] });
    (window as unknown as { __idleHistory: typeof history }).__idleHistory = history;
  });
  const rafBefore = await page.evaluate(() => (window as unknown as { __idleRafCount: number }).__idleRafCount);
  await page.clock.runFor(120_000);
  const history = await page.evaluate(() => (window as unknown as { __idleHistory: Array<{ action: string; expression: string; at: number }> }).__idleHistory
    .filter((item, index, all) => index === 0 || item.action !== all[index - 1].action));
  expect(new Set(history.map((item) => item.expression)).size).toBeGreaterThanOrEqual(2);
  for (let index = 1; index < history.length; index += 1) expect(history[index].action).not.toBe(history[index - 1].action);
  for (const rare of ['sit', 'walk-short']) {
    const times = history.filter((item) => item.action === rare).map((item) => item.at);
    for (let index = 1; index < times.length; index += 1) expect(times[index] - times[index - 1]).toBeGreaterThanOrEqual(30_000);
  }
  const persisted = await page.evaluate(() => localStorage.getItem('lunartide-companion-pet-v1') || '');
  expect(persisted).not.toContain('recentActions'); expect(persisted).not.toContain('cooldownUntil');
  const rafAfter = await page.evaluate(() => (window as unknown as { __idleRafCount: number }).__idleRafCount);
  expect(rafAfter - rafBefore).toBeLessThan(10);
  await expect(page.locator('[data-timer-owner="companion-idle-planner"]')).toHaveCount(1);
  await expect(host).toHaveAttribute('data-clawd-rest-state', 'yawning');
  await page.getByRole('button', { name: '月潮陪伴寵物' }).click(); await page.clock.runFor(1_500); await expect(host).toHaveAttribute('data-clawd-rest-state', 'awake');
  await page.clock.runFor(19_000); await expect(host).toHaveAttribute('data-clawd-rest-state', 'quiet'); await expect(host).toHaveAttribute('data-timer-owner', 'companion-idle-planner');
});

test('click, drag, and Agent activity immediately take priority and discard idle action', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 7, 13, 10, 0, 0) });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await ready(page); await page.clock.runFor(20_000);
  const host = page.getByTestId('companion-pet-host'); const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  const interruptedAction = await host.getAttribute('data-idle-action');
  await pet.click(); await expect(pet).toHaveAttribute('data-expression-source', 'click'); await expect(host).toHaveAttribute('data-idle-action', 'idle');
  await page.clock.runFor(1_000);
  await expect(host).toHaveAttribute('data-idle-action', 'idle');
  const box = await pet.boundingBox(); await page.mouse.move(box!.x + 20, box!.y + 20); await page.mouse.down(); await page.mouse.move(box!.x - 40, box!.y - 20);
  await expect(pet).toHaveAttribute('data-expression-source', 'dragging'); await expect(host).toHaveAttribute('data-idle-action', 'idle'); await page.mouse.up();
  await page.evaluate(async () => { const runtime = await import('/src/features/agentActivity/agentActivityState.ts'); runtime.emitAgentActivity({ type: 'request_started', requestId: 'idle-qa' }); });
  await expect(pet).toHaveAttribute('data-expression-source', 'agent'); await expect(host).toHaveAttribute('data-idle-action', 'idle');
  await page.evaluate(async () => { const runtime = await import('/src/features/agentActivity/agentActivityState.ts'); runtime.resetAgentActivity('idle-qa'); });
  await page.clock.runFor(1_000);
  await expect(host).toHaveAttribute('data-idle-action', 'idle');
  if (interruptedAction !== 'idle') await expect(host).not.toHaveAttribute('data-idle-action', interruptedAction!);
});

test('recent idle history is runtime-only and reload starts a fresh planner', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 7, 13, 10, 0, 0) });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await ready(page);
  const host = page.getByTestId('companion-pet-host');
  await page.clock.runFor(45_000);
  const beforeReload = await host.getAttribute('data-idle-action');
  const persisted = await page.evaluate(() => localStorage.getItem('lunartide-companion-pet-v1') || '');
  expect(persisted).not.toContain('recentActions');
  expect(persisted).not.toContain('cooldownUntil');
  await page.reload({ waitUntil: 'load' });
  await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-idle-action', 'idle');
  await expect(page.locator('[data-timer-owner="companion-idle-planner"]')).toHaveCount(1);
  expect(beforeReload).toBeTruthy();
});

test('reduced motion keeps a static idle presentation with no scheduler switching', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 7, 13, 10, 0, 0) });
  await page.emulateMedia({ reducedMotion: 'reduce' }); await ready(page);
  const host = page.getByTestId('companion-pet-host'); const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await page.clock.runFor(120_000);
  await expect(host).toHaveAttribute('data-idle-action', 'idle');
  await expect(host).toHaveAttribute('data-clawd-rest-state', 'yawning');
  await expect(pet).toHaveAttribute('data-expression', 'waiting');
  await expect(pet.locator('img')).toHaveAttribute('src', /clawd-static-base\.svg$/);
});
