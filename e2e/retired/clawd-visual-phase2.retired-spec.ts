import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
      profile: { displayName: 'Visual QA', avatarInitial: 'V', avatarColor: 'user' },
      memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] },
    }, version: 0 }));
  });
}

async function ready(page: Page) {
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
}

async function emit(page: Page, event: Record<string, unknown>) {
  await page.evaluate(async (value) => {
    const activity = await import('/src/features/agentActivity/agentActivityState.ts');
    activity.emitAgentActivity(value as never);
  }, event);
}

async function reset(page: Page, requestId?: string) {
  await page.evaluate(async (id) => {
    const activity = await import('/src/features/agentActivity/agentActivityState.ts');
    activity.resetAgentActivity(id);
  }, requestId);
}

test.beforeEach(async ({ page }) => { await seed(page); });

test('canonical request and tool lifecycle resolves tiered assets without same-state restart', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('unhandledrejection', (error) => errors.push(String(error)));
  await ready(page);
  const host = page.getByTestId('companion-pet-host');
  const image = page.getByRole('button', { name: '月潮陪伴寵物' }).locator('img');
  await emit(page, { type: 'request_started', requestId: 'visual', at: 1 });
  await expect(host).toHaveAttribute('data-clawd-runtime-state', 'thinking');
  await expect(host).toHaveAttribute('data-clawd-presentation', 'clawd-thinking');
  await expect(image).toHaveAttribute('src', /clawd-working-thinking\.svg/);
  const firstSrc = await image.getAttribute('src');
  await emit(page, { type: 'response_stream_started', requestId: 'visual', at: 2 });
  await expect(image).toHaveAttribute('src', firstSrc!);
  await emit(page, { type: 'tool_call_started', requestId: 'visual', toolId: 'tool', at: 3 });
  await expect(host).toHaveAttribute('data-clawd-presentation', 'clawd-typing');
  await emit(page, { type: 'tool_call_completed', requestId: 'visual', toolId: 'tool', at: 4 });
  await expect(host).toHaveAttribute('data-clawd-presentation', 'clawd-thinking');
  await emit(page, { type: 'request_completed', requestId: 'visual', at: 5 });
  await expect(host).toHaveAttribute('data-clawd-presentation', 'clawd-success');
  await reset(page, 'visual');
  await expect(host).toHaveAttribute('data-clawd-runtime-state', 'idle');
  await expect(host).toHaveAttribute('data-clawd-presentation-source', 'idle-planner');
  expect(errors).toEqual([]);
});

test('failure overrides immediately and abort leaves no working presentation', async ({ page }) => {
  await ready(page);
  const host = page.getByTestId('companion-pet-host');
  await emit(page, { type: 'request_started', requestId: 'failure', at: 1 });
  await emit(page, { type: 'tool_call_started', requestId: 'failure', toolId: 'tool', at: 2 });
  await emit(page, { type: 'request_failed', requestId: 'failure', at: 3 });
  await expect(host).toHaveAttribute('data-clawd-runtime-state', 'error');
  await expect(host).toHaveAttribute('data-clawd-presentation', 'clawd-error');
  await reset(page, 'failure');
  await expect(host).toHaveAttribute('data-clawd-runtime-state', 'idle');
  await emit(page, { type: 'request_started', requestId: 'abort', at: 4 });
  await emit(page, { type: 'tool_call_started', requestId: 'abort', toolId: 'tool', at: 5 });
  await emit(page, { type: 'request_aborted', requestId: 'abort', at: 6 });
  await expect(host).toHaveAttribute('data-clawd-runtime-state', 'idle');
  await expect(host).not.toHaveAttribute('data-clawd-presentation', 'clawd-typing');
});

test('rapid canonical events never blank and asset failure falls back once', async ({ page }) => {
  await ready(page);
  const host = page.getByTestId('companion-pet-host');
  const image = page.getByRole('button', { name: '月潮陪伴寵物' }).locator('img');
  await emit(page, { type: 'request_started', requestId: 'rapid', at: 1 });
  await expect(image).toHaveAttribute('src', /clawd-working-thinking\.svg/);
  await image.evaluate((node: HTMLImageElement) => { node.src = '/__missing-clawd-runtime-asset.gif'; });
  await expect(host).toHaveAttribute('data-clawd-asset-fallback', 'true');
  await expect(image).toHaveAttribute('src', /clawd-static-base\.svg$/);
  await emit(page, { type: 'tool_call_started', requestId: 'rapid', toolId: 'a', at: 2 });
  await emit(page, { type: 'tool_call_completed', requestId: 'rapid', toolId: 'a', at: 3 });
  await emit(page, { type: 'request_failed', requestId: 'rapid', at: 4 });
  await expect(image).toBeVisible();
  await expect(image).toHaveJSProperty('complete', true);
});

test('Reduced Motion keeps runtime semantics and neutral static presentation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  await emit(page, { type: 'request_started', requestId: 'reduced', at: 1 });
  await emit(page, { type: 'tool_call_started', requestId: 'reduced', toolId: 'tool', at: 2 });
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-clawd-runtime-state', 'working');
  await expect(host).toHaveAttribute('data-clawd-presentation', 'companion-neutral-static');
  await expect(page.getByRole('button', { name: '月潮陪伴寵物' }).locator('img')).toHaveAttribute('src', /clawd-static-base\.svg$/);
});
