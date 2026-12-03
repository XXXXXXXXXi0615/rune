import { test, expect, type Page } from '@playwright/test';
import { completeEntryChallenge } from './helpers/entryChallenge';
import fs from 'node:fs';
test.use({ trace: 'off', screenshot: 'off', video: 'off' });
const surface = (page: Page) => page.getByTestId('rune-entry-challenge');
async function instrument(page: Page) {
  await page.evaluate(() => {
    const store = (window as any).__store; const { unlockAuth, establishRuneLocalIdentity } = store.getState();
    (window as any).__entryCalls = { unlock: 0, establish: 0 };
    store.setState({ unlockAuth: (...args: any[]) => { (window as any).__entryCalls.unlock++; return unlockAuth(...args); },
      establishRuneLocalIdentity: (...args: any[]) => { (window as any).__entryCalls.establish++; return establishRuneLocalIdentity(...args); } });
  });
}
async function open(page: Page, theme = 'dark', returning = true) {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push('console.error'); if (message.text() === '__entry_rejection__') errors.push('unhandledrejection'); });
  page.on('pageerror', () => errors.push('pageerror'));
  await page.addInitScript(theme => {
    addEventListener('unhandledrejection', () => console.debug('__entry_rejection__'));
    if (!sessionStorage.getItem('__entrySeed')) {
      localStorage.setItem('lunartide_data', JSON.stringify({ version: 3, state: { theme } }));
      sessionStorage.setItem('__entrySeed', 'true');
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, theme);
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' }));
  await page.goto('/login'); await expect(page.locator('#pre-splash')).toHaveCount(0);
  const key = returning ? await page.evaluate(async () => {
    const { generateRuneAccessKey } = await import('/src/features/auth/runeIdentity.ts');
    const key = generateRuneAccessKey(); const store = (window as any).__store;
    await store.getState().establishRuneLocalIdentity({ username: 'QA', accessKey: key });
    store.getState().lockAuth(); return key;
  }) : await page.getByTestId('rune-access-key').textContent() || '';
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  await instrument(page);
  return { key, clean: async () => {
    expect(errors).toEqual([]);
    await test.info().attach('runtime-counters', { body: JSON.stringify({ consoleError: 0, pageerror: 0, unhandledrejection: 0 }), contentType: 'application/json' });
  } };
}
async function calls(page: Page) { return page.evaluate(() => (window as any).__entryCalls); }
async function begin(page: Page, key: string) {
  await page.getByTestId('rune-access-input').fill(key);
  await page.getByTestId('rune-enter').click();
  await expect(surface(page)).toBeVisible();
  expect(await calls(page)).toEqual({ unlock: 0, establish: 0 });
}
async function type(page: Page, requested: string) {
  for (let i = 0; i < 50; i++) {
    if (await surface(page).getAttribute('data-challenge-type') === requested) return;
    await page.getByTestId('entry-alternative').click();
  }
  throw new Error('Production random alternatives did not reach requested type');
}
async function target(page: Page) {
  return Number((await page.getByTestId('entry-target').textContent())?.match(/-?\d+/)?.[0]) / 15;
}
async function setNumber(page: Page, number: number) {
  const range = page.getByTestId('entry-step'); const min = Number(await range.getAttribute('min'));
  await range.focus(); await range.press('Home');
  for (let i = min; i < number; i++) await range.press('ArrowRight');
}
test.afterEach(async ({ page }) => { await page.evaluate(() => {
  document.querySelectorAll('[data-testid="rune-access-key"], [data-testid="rune-recovery-access-key"]').forEach(node => node.textContent = '[credential omitted]');
  document.querySelectorAll('input').forEach(input => { if (input.type !== 'range') input.value = ''; });
}).catch(() => {}); });
for (const width of [360, 390, 430, 1024, 1440]) for (const theme of ['light', 'dark']) {
  test(`5G ${width} ${theme}: real ritual before auth, geometry and cancellation focus`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    const { key, clean } = await open(page, theme);
    await begin(page, key);
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
    await expect(page.locator('#rune-entry-title')).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const panel = await page.locator('.rlg-panel').boundingBox();
    expect(panel && panel.x >= 0 && panel.y >= 0 && panel.x + panel.width <= width && panel.height <= (width < 500 ? 844 : 900)).toBeTruthy();
    for (const button of await surface(page).getByRole('button').all()) {
      const rect = await button.boundingBox(); expect(rect && rect.width >= 44 && rect.height >= 44).toBeTruthy();
    }
    await page.getByTestId('entry-cancel').click();
    await expect(page.getByTestId('rune-access-input')).toBeFocused();
    expect(await page.getByTestId('rune-access-input').inputValue() === key).toBe(true);
    await begin(page, key);
    if (width === 390) {
      await type(page, 'moon-alignment'); fs.mkdirSync('docs/reports/login-challenge-5g', { recursive: true });
      await page.screenshot({ path: `docs/reports/login-challenge-5g/${test.info().project.name}-${theme}-390.png`, mask: [page.getByTestId('rune-access-input'), page.getByTestId('rune-access-key')] });
    }
    await completeEntryChallenge(page);
    await expect(page.getByTestId('app-shell-ready')).toBeVisible();
    expect(await calls(page)).toEqual({ unlock: 1, establish: 0 });
    await clean();
  });
}
for (const challengeType of ['moon-alignment', 'rune-word-puzzle', 'star-rhythm']) {
  test(`5G ${challengeType}: keyboard, pointer and alternative path`, async ({ page }) => {
    const { key, clean } = await open(page); await begin(page, key); await type(page, challengeType);
    if (challengeType === 'moon-alignment') {
      const input = page.getByTestId('entry-step');
      await input.focus(); await input.press('Home'); expect(await input.inputValue()).toBe(await input.getAttribute('min'));
      await input.press('End'); expect(await input.inputValue()).toBe(await input.getAttribute('max'));
      const area = (await page.getByTestId('entry-manipulation').boundingBox())!; const before = await input.inputValue();
      await page.mouse.move(area.x + area.width / 2, area.y + 8); await page.mouse.down();
      await page.mouse.move(area.x + area.width - 8, area.y + area.height / 2, { steps: 5 }); await page.mouse.up();
      expect(await input.inputValue()).not.toBe(before);
      await page.getByTestId('entry-decrement').click(); await page.getByTestId('entry-increment').click();
    } else if (challengeType === 'rune-word-puzzle') {
      const first = surface(page).locator('[data-token-id]').first(); await first.focus(); await first.press('Space');
      await page.getByTestId('entry-undo').click(); await first.click(); await page.getByTestId('entry-clear').click();
    } else {
      await expect(page.getByTestId('entry-sound')).toHaveAttribute('aria-pressed', 'false');
    }
    await completeEntryChallenge(page);
    await expect(page.getByTestId('app-shell-ready')).toBeVisible();
    expect((await calls(page)).unlock).toBe(1); await clean();
  });
}
test('5G failures regenerate, recommend alternatives, preserve input and do not invoke auth', async ({ page }) => {
  const { key, clean } = await open(page); await begin(page, key);
  for (let i = 0; i < 3; i++) {
    await type(page, 'moon-alignment'); const generation = await surface(page).getAttribute('data-generation-id');
    await setNumber(page, ((await target(page)) + 1) % 24); await page.getByTestId('entry-confirm').click();
    expect(await surface(page).getAttribute('data-generation-id') !== generation).toBe(true);
    await expect(surface(page).locator('.rec-status')).toContainText('未通過');
    expect((await calls(page)).unlock).toBe(0);
  }
  await expect(page.getByTestId('entry-alternative')).toHaveClass(/is-recommended/);
  expect(await page.getByTestId('rune-access-input').inputValue() === key).toBe(true);
  const previous = await surface(page).getAttribute('data-challenge-type');
  await page.getByTestId('entry-alternative').click();
  expect(await surface(page).getAttribute('data-challenge-type') !== previous).toBe(true);
  await expect(page.locator('#rune-entry-title')).toBeFocused(); await clean();
});
test('5G wrong credential consumes completion and next submit uses fresh generation', async ({ page }) => {
  const { key, clean } = await open(page); await begin(page, 'invalid-test-credential');
  const generation = await surface(page).getAttribute('data-generation-id');
  await completeEntryChallenge(page); await expect(page.getByRole('alert')).toContainText('不正確');
  await expect(page.getByTestId('rune-access-input')).toBeFocused();
  expect((await calls(page)).unlock).toBe(1);
  await page.getByTestId('rune-access-input').fill(key); await page.getByTestId('rune-enter').click();
  expect(await surface(page).getAttribute('data-generation-id') !== generation).toBe(true);
  await completeEntryChallenge(page); await expect(page.getByTestId('app-shell-ready')).toBeVisible();
  expect((await calls(page)).unlock).toBe(2); await clean();
});
test('5G expiry, background return and auth snapshot invalidate without auth calls', async ({ page }) => {
  // Install before mount: the controller intentionally captures its clock once.
  await page.clock.install();
  const { key, clean } = await open(page); await begin(page, key);
  const generation = await surface(page).getAttribute('data-generation-id');
  await page.clock.fastForward(91_000);
  await expect(surface(page)).not.toHaveAttribute('data-generation-id', generation!);
  await expect(surface(page).locator('.rec-status')).toContainText('到期');
  expect((await calls(page)).unlock).toBe(0);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.evaluate(() => { const store = (window as any).__store; store.setState({ auth: { ...store.getState().auth } }); });
  await expect(surface(page)).toHaveCount(0); expect((await calls(page)).unlock).toBe(0); await clean();
});
test('5G Guest Lounge, Recovery and reload cancel; first-run establishes exactly once', async ({ page }) => {
  const { key, clean } = await open(page, 'light', false);
  await page.getByTestId('rune-create').click(); await expect(surface(page)).toBeVisible();
  expect(await calls(page)).toEqual({ unlock: 0, establish: 0 });
  await page.getByTestId('guest-lounge-trigger').click(); await expect(surface(page)).toHaveCount(0);
  await page.getByTestId('guest-lounge-panel').getByRole('button', { name: '關閉待客廳' }).click();
  await page.getByTestId('rune-create').click(); await expect(surface(page)).toBeVisible();
  await page.reload(); await expect(page.locator('#pre-splash')).toHaveCount(0); await expect(surface(page)).toHaveCount(0);
  // Reload discards the unissued draft; use the new first-run handoff.
  await instrument(page);
  await page.getByTestId('rune-create').click(); await completeEntryChallenge(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
  expect(await calls(page)).toEqual({ unlock: 0, establish: 1 });
  await page.evaluate(() => (window as any).__store.getState().lockAuth());
  await page.getByTestId('rune-access-input').fill(key); await page.getByTestId('rune-enter').click();
  await page.getByTestId('entry-recovery').click(); await expect(page.getByTestId('rune-recovery-page')).toBeVisible();
  await expect(surface(page)).toHaveCount(0); await clean();
});
test('5G reduced-motion, short-height and restrictive Boundary remain usable and unchanged', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 430 }); await page.emulateMedia({ reducedMotion: 'reduce' });
  const { key, clean } = await open(page);
  const before = await page.evaluate(async () => {
    const { useUsageStore } = await import('/src/store/useUsageStore.ts');
    const owner = useUsageStore.getState(); const boundary = structuredClone(owner.boundary);
    boundary.rules.dailyLimitMinutes = 1; boundary.rules.continuousLimitMinutes = 1;
    boundary.rules.lateNightBoundary = { startMinute: 0, endMinute: 1439 };
    boundary.breakState = { required: true, startedAt: Date.now(), until: Date.now() + 900000 };
    boundary.pendingRuleChange = { rules: { ...boundary.rules, dailyLimitMinutes: 120 }, requestedAt: Date.now(), effectiveLocalDate: '2099-01-01' };
    useUsageStore.setState({ boundary }); return JSON.stringify(boundary);
  });
  await begin(page, key); await type(page, 'star-rhythm');
  expect(await surface(page).locator('.rec-stars button').first().evaluate(node => getComputedStyle(node).transitionDuration)).toMatch(/0\.00001s|0s/);
  await page.getByTestId('entry-alternative').scrollIntoViewIfNeeded(); await expect(page.getByTestId('entry-alternative')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await completeEntryChallenge(page);
  await expect(page.getByTestId('rune-login-gate')).toHaveCount(0);
  expect(await page.evaluate(async before => {
    const { useUsageStore } = await import('/src/store/useUsageStore.ts'); const current = useUsageStore.getState().boundary;
    // Enforcement may stamp its evaluation clock; rules, required break and pending relaxation cannot relax.
    const old = JSON.parse(before);
    return JSON.stringify(current.rules) === JSON.stringify(old.rules) && JSON.stringify(current.breakState) === JSON.stringify(old.breakState)
      && JSON.stringify(current.pendingRuleChange) === JSON.stringify(old.pendingRuleChange) && current.extension === null;
  }, before)).toBe(true); await clean();
});
