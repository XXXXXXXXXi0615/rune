import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
      profile: { displayName: 'Runtime QA', avatarInitial: 'R', avatarColor: 'user' },
      memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] },
    }, version: 0 }));
  });
}

async function ready(page: Page) {
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
}

test.beforeEach(async ({ page }) => { await seed(page); });

test('normalized runtime owns presentation until session end, then idle planner resumes', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`page:${error.message}`));
  page.on('unhandledrejection', (error) => errors.push(`unhandled:${String(error)}`));
  await page.clock.install({ time: new Date(2026, 7, 17, 10, 0, 0) });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await ready(page);
  const host = page.getByTestId('companion-pet-host');
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });

  await page.evaluate(async () => {
    const bridge = await import('/src/features/clawdRuntime/ClawdAgentEventBridge.ts');
    bridge.emitClawdNormalizedEvent({ type: 'session-start', sessionId: 'qa', timestamp: Date.now() });
    bridge.emitClawdNormalizedEvent({ type: 'prompt-submit', sessionId: 'qa', timestamp: Date.now() });
  });
  await expect(host).toHaveAttribute('data-clawd-runtime-state', 'thinking');
  await expect(pet).toHaveAttribute('data-expression-source', 'agent');
  await page.clock.runFor(120_000);
  await expect(host).toHaveAttribute('data-idle-action', 'idle');

  await page.evaluate(async () => {
    const bridge = await import('/src/features/clawdRuntime/ClawdAgentEventBridge.ts');
    bridge.emitClawdNormalizedEvent({ type: 'tool-start', sessionId: 'qa', timestamp: Date.now(), toolId: 'tool' });
  });
  await expect(host).toHaveAttribute('data-clawd-runtime-state', 'working');
  await expect(host).toHaveAttribute('data-clawd-working-tier', 'typing');

  await page.evaluate(async () => {
    const bridge = await import('/src/features/clawdRuntime/ClawdAgentEventBridge.ts');
    bridge.emitClawdNormalizedEvent({ type: 'session-end', sessionId: 'qa', timestamp: Date.now() });
  });
  await expect(host).toHaveAttribute('data-clawd-runtime-state', 'idle');
  await expect(pet).toHaveAttribute('data-expression-source', 'idle-planner');
  await expect(host).toHaveAttribute('data-timer-owner', 'companion-idle-planner');
  expect(errors).toEqual([]);
});

test('reduced motion preserves runtime semantics while using static rendering', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  await page.evaluate(async () => {
    const bridge = await import('/src/features/clawdRuntime/ClawdAgentEventBridge.ts');
    bridge.emitClawdNormalizedEvent({ type: 'tool-start', sessionId: 'reduced', timestamp: Date.now(), toolId: 'one' });
  });
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-clawd-runtime-state', 'working');
  await expect(host).toHaveAttribute('data-clawd-working-tier', 'typing');
  await expect(page.getByRole('button', { name: '月潮陪伴寵物' }).locator('img')).toHaveAttribute('src', /clawd-static-base\.svg$/);
});
