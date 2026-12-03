import { completeEntryChallenge } from './helpers/entryChallenge';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const evidence = path.resolve('docs/reports/login-restoration-5c');
test.use({ trace: 'off', screenshot: 'off', video: 'off' });
const frames = [
  { width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 },
  { width: 1024, height: 768 }, { width: 1440, height: 900 },
];
async function prepare(page: Page, theme = 'dark') {
  const messages: string[] = [], errors: string[] = [];
  let consoleErrorCount = 0, pageErrorCount = 0, rejectionCount = 0;
  const rejectionMarker = '__rune5c_unhandledrejection__';
  if (process.env.RUNE_5C1_DIAGNOSTICS) {
    const record = (entry: unknown) => fs.appendFileSync('/tmp/rune-5c1-lifecycle.jsonl', JSON.stringify({ at: Date.now(), width: page.viewportSize()?.width, theme, entry }) + '\n');
    page.on('framenavigated', frame => { if (frame === page.mainFrame()) record({ kind: 'navigation', url: frame.url() }); });
    page.on('requestfailed', request => record({ kind: 'requestfailed', url: request.url(), failure: request.failure(), type: request.resourceType() }));
    page.on('response', response => { if (response.url().includes('47832') || response.status() >= 400) record({ kind: 'response', url: response.url(), status: response.status(), headers: response.headers() }); });
    page.on('pageerror', error => record({ kind: 'pageerror', category: error.message.includes('EventSource') ? 'EventSource' : error.message.includes('Importing a module') ? 'module-import' : error.name, stack: error.stack?.split('\n').filter(line => line.includes('http://127.0.0.1:5173/')).join('\n') }));
    page.on('console', event => {
      if (event.text().startsWith('[5c1-lifecycle]')) record({ kind: 'document', event: event.text() });
      if (event.type() === 'error') record({ kind: 'console.error', category: event.text().includes('EventSource') ? 'EventSource' : event.text().includes('Importing a module') ? 'module-import' : 'other', location: event.location() });
    });
    await page.addInitScript(() => {
      const doc = Math.random().toString(36).slice(2);
      const trace = (kind: string, extra = {}) => console.debug('[5c1-lifecycle]', JSON.stringify({ doc, kind, url: location.href, time: performance.now(), ...extra }));
      for (const type of ['pagehide', 'pageshow', 'beforeunload', 'unload', 'visibilitychange']) addEventListener(type, () => trace(type));
      addEventListener('unhandledrejection', event => trace('unhandledrejection', { category: String(event.reason).includes('Importing a module') ? 'module-import' : 'other' }));
      const Native = window.EventSource;
      window.EventSource = class extends Native {
        constructor(url: string | URL, init?: EventSourceInit) {
          super(url, init);
          trace('source:create', { source: String(url), origin: location.origin });
          this.addEventListener('open', () => trace('source:open'));
          this.addEventListener('error', () => trace('source:error', { readyState: this.readyState }));
        }
        close() { trace('source:close'); super.close(); }
      };
    });
  }
  page.on('console', event => {
    messages.push(event.text());
    if (event.text() === rejectionMarker) rejectionCount++;
    if (event.type() === 'error') { consoleErrorCount++; errors.push(`console.error ${event.location().url}`); }
  });
  page.on('pageerror', error => { pageErrorCount++; const detail = `${error.name}: ${error.message}`; errors.push(detail.includes('EventSource') ? 'pageerror EventSource load/access control' : detail.includes('Importing a module') ? 'pageerror module import failed' : 'pageerror other'); });
  await page.addInitScript((theme) => {
    (window as any).__5cRejected = 0;
    addEventListener('unhandledrejection', () => { (window as any).__5cRejected++; console.debug('__rune5c_unhandledrejection__'); });
    if (!sessionStorage.getItem('__5cSeed')) {
      sessionStorage.setItem('__5cSeed', 'true');
      localStorage.setItem('lunartide_data', JSON.stringify({ version: 3, state: { theme } }));
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, theme);
  await page.goto('/calendar');
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  return async (secrets: string[] = []) => {
    await test.info().attach('runtime-error-counts', { body: JSON.stringify({ consoleErrorCount, pageErrorCount, unhandledrejectionCount: rejectionCount }), contentType: 'application/json' });
    expect(errors).toEqual([]);
    expect(rejectionCount).toBe(0);
    expect(await page.evaluate(() => (window as any).__5cRejected)).toBe(0);
    expect(messages.some(message => secrets.some(secret => secret && message.includes(secret)))).toBe(false);
  };
}
async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.querySelector('.rlg-panel')!.getAnimations().map(a => a.finished));
  });
}
async function geometry(page: Page, targets: string[]) {
  await settle(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const target of targets) {
    const control = page.getByTestId(target);
    await expect(control).toBeVisible();
    const rect = await control.boundingBox();
    expect(rect).not.toBeNull();
    expect(rect!.width).toBeGreaterThanOrEqual(44);
    expect(rect!.height).toBeGreaterThanOrEqual(44);
    expect(rect!.x).toBeGreaterThanOrEqual(0);
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(rect!.y + rect!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  }
  await expect.poll(() => page.evaluate(() => {
    const pet = document.querySelector('.companion-pet')?.getBoundingClientRect();
    const panel = document.querySelector('.rlg-panel')!.getBoundingClientRect();
    return !pet || !(pet.right > panel.left && pet.left < panel.right && pet.bottom > panel.top && pet.top < panel.bottom);
  })).toBe(true);
}
async function shot(page: Page, name: string) {
  fs.mkdirSync(evidence, { recursive: true });
  await page.screenshot({ path: path.join(evidence, name), fullPage: true,
    mask: [page.getByTestId('rune-access-key'), page.getByTestId('rune-access-input')] });
}

test.afterEach(async ({ page }) => {
  // Failure snapshots must not retain generated or entered credential text.
  await page.evaluate(() => {
    document.querySelectorAll('[data-testid="rune-access-key"], [data-testid="rune-recovery-key"]').forEach(node => node.textContent = '[credential omitted]');
    document.querySelectorAll('input').forEach(input => input.value = '');
  }).catch(() => {});
});

for (const frame of frames) for (const theme of ['light', 'dark']) {
  test(`5C ${frame.width} ${theme}: creation / returning / lock / recovery`, async ({ page }, info) => {
    await page.setViewportSize(frame);
    const assertRuntime = await prepare(page, theme);
    await expect(page.getByTestId('rune-login-gate')).toHaveAttribute('data-rune-mode', 'first_run');
    await expect(page.getByTestId('app-shell-ready')).toHaveCount(0);
    await expect(page.locator('.rlg-key-note')).toContainText('請保存');
    await geometry(page, ['rune-create', 'rune-copy', 'rune-regenerate']);
    const secret = await page.getByTestId('rune-access-key').textContent() || '';
    expect(/^RUNE-(?:[0-9A-Z]{5}-){3}[0-9A-Z]{5}$/.test(secret)).toBe(true);
    await shot(page, `${info.project.name}-${frame.width}-${theme}-first.png`);
    await page.getByTestId('rune-create').click();
  await completeEntryChallenge(page);
    await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
    await page.evaluate(() => (window as any).__store.getState().lockAuth());
    await expect(page.getByTestId('rune-login-gate')).toHaveAttribute('data-rune-mode', 'returning');
    await expect(page.getByLabel('Rune Access Key', { exact: true })).toHaveAttribute('type', 'password');
    await expect(page.getByTestId('rune-enter')).toHaveAccessibleName('解鎖 Rune');
    await expect(page.getByTestId('rune-login-recovery-link')).toContainText('本機恢復');
    await geometry(page, ['rune-enter', 'rune-login-recovery-link', 'rune-access-visibility']);
    await page.getByTestId('rune-access-input').fill('not-a-valid-key');
    await page.getByTestId('rune-access-input').press('Enter');
  await completeEntryChallenge(page);
    await expect(page.getByRole('alert')).toContainText('Access Key 不正確');
    await expect(page.getByTestId('rune-access-input')).toHaveAttribute('aria-describedby', 'rune-gate-feedback');
    await expect(page.getByTestId('rune-access-input')).toBeFocused();
    await page.getByTestId('rune-access-input').fill('');
    await shot(page, `${info.project.name}-${frame.width}-${theme}-returning.png`);
    await page.getByTestId('rune-access-input').fill(secret);
    await page.getByTestId('rune-access-input').press('Enter');
  await completeEntryChallenge(page);
    await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
    expect(await page.evaluate((secret) => (localStorage.getItem('lunartide_data') || '').includes(secret), secret)).toBe(false);
    await page.reload();
    await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
    await page.goto('/tidewatch');
    await expect(page.getByTestId('app-shell-ready')).toBeVisible();
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
    await expect(page.getByTestId('tidewatch-page-root')).toBeVisible();
    await page.evaluate(() => (window as any).__store.getState().lockAuth());
    await expect(page.getByTestId('rune-login-gate')).toBeVisible();
    await expect(page.getByTestId('app-shell-ready')).toHaveCount(0);
    await expect(page.getByTestId('companion-pet-host')).toBeVisible();
    await page.getByTestId('rune-login-recovery-link').click();
    await expect(page.getByTestId('rune-recovery-page')).toBeVisible();
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
    await assertRuntime([secret]);
  });
}

test('5C legacy compatibility is named explicitly; unlock does not migrate', async ({ page }) => {
  const assertRuntime = await prepare(page);
  const secret = await page.evaluate(async () => {
    const { hashPassword } = await import('/src/utils/auth.ts');
    const store = (window as any).__store;
    const secret = crypto.randomUUID().slice(0, 20);
    store.setState({ auth: { ...store.getState().auth, username: 'QA', passwordHash: await hashPassword(secret), onboardingComplete: true } });
    store.getState().ensureRuneLocalIdentity();
    return secret;
  });
  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  await settle(page);
  await expect(page.getByLabel('舊版憑證（相容登入）', { exact: true })).toBeVisible();
  await expect(page.getByTestId('rune-login-recovery-link')).toContainText('改用 Access Key');
  await expect(page.locator('.rlg-recovery-note')).toContainText('舊憑證將失效');
  await page.getByTestId('rune-access-input').fill(secret);
  await page.getByTestId('rune-enter').click();
  await completeEntryChallenge(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  expect(await page.evaluate(() => (window as any).__store.getState().auth.localIdentity.verifierScheme)).toBe('sha256-legacy');
  await assertRuntime([secret]);
});

for (const reason of ['unsupported', 'corrupt', 'recovering']) {
  test(`5C ${reason}: no form, no creation or reset, no protected shell`, async ({ page }) => {
    const assertRuntime = await prepare(page);
    await page.evaluate((reason) => {
      const store = (window as any).__store;
      store.setState({ auth: { ...store.getState().auth,
        ...(reason === 'recovering' ? { recovering: true } : { quarantine: { reason, payload: { preserve: 'retained identity' } } }),
      } });
    }, reason);
    await expect(page.getByTestId('rune-login-gate')).toHaveAttribute('data-auth-phase', reason);
    await expect(page.getByTestId('rune-auth-protected-state')).toBeVisible();
    await expect(page.locator('form, input, [data-testid="rune-create"], [data-testid="guest-lounge-trigger"]')).toHaveCount(0);
    await expect(page.getByTestId('app-shell-ready')).toHaveCount(0);
    if (reason !== 'recovering') {
      await page.goto('/recovery');
      await expect(page.getByTestId('rune-auth-protected-state')).toBeVisible();
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data')!).state.auth.quarantine.payload.preserve === 'retained identity')).toBe(true);
    }
    await assertRuntime();
  });
}
