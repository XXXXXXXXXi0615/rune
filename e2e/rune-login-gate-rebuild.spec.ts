import { expect, test, type Page } from '@playwright/test';
import { completeEntryChallenge } from './helpers/entryChallenge';

test.beforeEach(async ({ page }) => {
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' }));
});

/**
 * Rune Login Gate rebuild — canonical auth spec (replaces moon-gate-* specs).
 *
 * Contract covered:
 *   A. Fresh profile: identity preview (Account ID + Access Key) → 建立 Rune → Home (persisted)
 *   B. Returning: Access Key only, wrong credential blocked, legacy migration
 *   C. Settings Exit Rune: last row, Cancel keeps session, Confirm → /login, data persists
 *   D. Runtime errors = 0, responsive frames (390/430/desktop)
 */

const LEGACY_PASSWORD = 'moon1234';
const LEGACY_PASSWORD_HASH = '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d';
const UPDATE_SEEN = '2026.06.15';
const KEY_PATTERN = /^RUNE(-[0-9A-HJKMNP-TV-Z]{5}){4}$/;

function collectErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  return { consoleErrors, pageErrors };
}

/**
 * Playwright re-runs `addInitScript` on every navigation (including reload),
 * which would wipe our seed on reload. Gate seeding with a sessionStorage flag
 * so it runs only once per tab — letting same-tab reloads preserve client state
 * and genuinely test persistence.
 */
async function seedFresh(page: Page) {
  await page.addInitScript((seen) => {
    if (sessionStorage.getItem('__runeSeeded')) return;
    sessionStorage.setItem('__runeSeeded', '1');
    sessionStorage.removeItem('lunartide_auth_unlocked');
    sessionStorage.removeItem('lunartide_session');
    localStorage.removeItem('lunartide_data');
    localStorage.setItem('lunartide_update_seen_version_v1', seen);
  }, UPDATE_SEEN);
}

async function seedReturning(
  page: Page,
  options: { unlocked?: boolean; seedMarker?: boolean } = {},
) {
  const markerEntries = options.seedMarker
    ? [{ id: 'gate-marker', content: 'PERSISTED_MARKER' }]
    : [];
  await page.addInitScript(
    ({ seen, unlocked, hash, markerEntries }) => {
      if (sessionStorage.getItem('__runeSeededReturning')) return;
      sessionStorage.setItem('__runeSeededReturning', '1');
      sessionStorage.removeItem('lunartide_auth_unlocked');
      sessionStorage.removeItem('lunartide_session');
      if (unlocked) sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      localStorage.setItem('lunartide_data', JSON.stringify({
        state: {
          auth: { authEnabled: true, username: 'QA', passwordHash: hash, isUnlocked: false },
          memoryEntries: markerEntries,
          todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [],
          agentTools: [], chatContacts: [], providers: [], aiPrompting: { worldBookEntries: [] },
        },
        version: 0,
      }));
      localStorage.setItem('lunartide_update_seen_version_v1', seen);
    },
    { seen: UPDATE_SEEN, unlocked: !!options.unlocked, hash: LEGACY_PASSWORD_HASH, markerEntries },
  );
}

async function enterFieldValue(page: Page, locatorKey: 'rune-access-input', value: string) {
  const input = page.getByTestId(locatorKey);
  await input.evaluate((el, nextValue) => {
    const field = el as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(field, nextValue);
    field.dispatchEvent(new InputEvent('input', { bubbles: true, data: nextValue, inputType: 'insertFromPaste' }));
  }, value);
  return input;
}

/** Boot splash must fully clear before interacting with the gate. */
async function waitGateReady(page: Page, url = '/login') {
  await page.goto(url);
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  await expect(page.locator('#pre-splash')).toHaveCount(0);
}

/** Authed profile: wait for boot splash + app shell before interacting. */
async function waitAppReady(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
}

async function readStoredAuth(page: Page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem('lunartide_data');
    const parsed = raw ? JSON.parse(raw) : null;
    return {
      raw: raw ?? '',
      onboardingComplete: parsed?.state?.auth?.onboardingComplete,
      accessString: parsed?.state?.auth?.accessString,
      passwordHashLength: (parsed?.state?.auth?.passwordHash ?? '').length,
      accountId: parsed?.state?.auth?.localIdentity?.accountId,
      verifierScheme: parsed?.state?.auth?.localIdentity?.verifierScheme,
    };
  });
}

/* ═══════════════════════════════════════════
   A — First run: identity preview → Access Key → Home
   ═══════════════════════════════════════════ */

test('A1. Fresh profile lands on /login with the identity preview (no Invitation Code)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedFresh(page);
  await waitGateReady(page, '/');

  await expect(page).toHaveURL(/\/login$/);
  const gate = page.getByTestId('rune-login-gate');
  await expect(gate).toBeVisible();
  await expect(gate).toHaveAttribute('data-rune-gate-state', 'preview');
  await expect(gate).toHaveAttribute('data-rune-mode', 'first_run');
  await expect(page.getByRole('heading', { name: '建立你的 Rune' })).toBeVisible();
  await expect(page.getByTestId('rune-login-portrait')).toBeVisible();
  await expect(page.locator('.rlg-brand-wordmark svg, .rlg-brand-wordmark')).toBeVisible();
  await expect(page.getByTestId('rune-invitation-input')).toHaveCount(0);
  await expect(page.getByTestId('rune-account-id')).toBeVisible();
  await expect(page.getByTestId('rune-access-key')).toBeVisible();
  await expect(page.locator('#pre-splash')).toHaveCount(0);
});

test('A2. The draft stays unpersisted; Regenerate re-rolls the Access Key', async ({ page }) => {
  await seedFresh(page);
  await waitGateReady(page, '/login');

  const firstKey = (await page.getByTestId('rune-access-key').innerText()).trim();
  const before = await readStoredAuth(page);
  expect(before.onboardingComplete).toBe(false);
  expect(before.passwordHashLength).toBe(0);
  expect(before.raw).not.toContain(firstKey);

  await page.getByTestId('rune-regenerate').click();
  const secondKey = (await page.getByTestId('rune-access-key').innerText()).trim();
  expect(secondKey).toMatch(KEY_PATTERN);
  expect(secondKey).not.toBe(firstKey);
  const after = await readStoredAuth(page);
  expect(after.onboardingComplete).toBe(false);
  expect(after.raw).not.toContain(secondKey);
});

test('A3. The generated Access Key is a safe RUNE-XXXXX key and Copy gives feedback', async ({ page }) => {
  await seedFresh(page);
  await waitGateReady(page, '/login');

  const value = (await page.getByTestId('rune-access-key').innerText()).trim();
  expect(value).toMatch(KEY_PATTERN);
  const body = value.slice('RUNE-'.length).replace(/-/g, '');
  expect(body).not.toMatch(/[ILOU]/);
  expect(body).toHaveLength(20);

  await page.getByTestId('rune-copy').click();
  await expect(page.getByTestId('rune-copy')).toContainText('已複製');
  await expect(page.getByTestId('rune-regenerate')).toBeVisible();
  await expect(page.getByTestId('rune-create')).toContainText('建立 Rune');
});

test('A4. 建立 Rune commits the credential, opens Home and persists across reload', async ({ page }) => {
  const errors = collectErrors(page);
  await seedFresh(page);
  await waitGateReady(page, '/login');

  const accessKey = (await page.getByTestId('rune-access-key').innerText()).trim();
  const accountId = await page.getByTestId('rune-account-id').getAttribute('data-account-id');
  expect(accountId).toBeTruthy();

  const verifying = expect(page.getByTestId('rune-login-gate')).toHaveAttribute('data-rune-gate-state', 'verifying');
  const busyLabel = expect(page.getByTestId('rune-create')).toContainText('建立中…');
  await page.getByTestId('rune-create').click();
  await completeEntryChallenge(page);
  await verifying;
  await busyLabel;
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL(/\/$/);
  expect(await page.getByTestId('rune-login-gate').count()).toBe(0);

  const stored = await readStoredAuth(page);
  expect(stored.onboardingComplete).toBe(true);
  expect(stored.accessString).toBe('');
  expect(stored.accountId).toBe(accountId);
  expect(stored.verifierScheme).toBe('pbkdf2-sha256-v1');
  expect(stored.passwordHashLength).toBeGreaterThan(0);
  expect(stored.raw).not.toContain(accessKey);
  expect(stored.raw).not.toContain(accessKey.replace(/-/g, ''));

  const typedAccess = await page.evaluate(() => sessionStorage.getItem('lunartide_auth_unlocked'));
  expect(typedAccess).toBe('true');

  await page.reload();
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  expect(await page.getByTestId('rune-login-gate').count()).toBe(0);

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

/* ═══════════════════════════════════════════
   B — Returning: Access String only (+ legacy migration)
   ═══════════════════════════════════════════ */

test('B1. Legacy credential migrates to Returning mode with a fresh setup option', async ({ page }) => {
  await seedReturning(page);
  await waitGateReady(page, '/');

  await expect(page).toHaveURL(/\/login$/);
  const gate = page.getByTestId('rune-login-gate');
  await expect(gate).toBeVisible();
  await expect(gate).toHaveAttribute('data-rune-mode', 'returning');
  await expect(page.getByTestId('login-greeting')).toBeVisible();
  await expect(page.getByTestId('login-greeting')).not.toContainText(/Welcome back|Master/);
  await expect(page.getByText(/這是保留舊版憑證的本機身份。|以 Access Key 解鎖目前會話。/)).toBeVisible();

  await expect(page.getByTestId('rune-access-input')).toBeVisible();
  await expect(page.getByTestId('rune-invitation-input')).toHaveCount(0);
  await expect(page.getByTestId('rune-access-key')).toHaveCount(0);
  await expect(page.locator('#pre-splash')).toHaveCount(0);

  const migrated = await page.evaluate(() => {
    const parsed = JSON.parse(localStorage.getItem('lunartide_data') ?? '{}');
    return parsed?.state?.auth?.onboardingComplete;
  });
  expect(migrated).toBe(true);
});

test('B2. Wrong Access Key is blocked and focus returns to the field', async ({ page }) => {
  await seedReturning(page);
  await waitGateReady(page, '/login');

  const panelBefore = await page.locator('.rlg-panel').boundingBox();
  const ctaBefore = await page.getByTestId('rune-enter').boundingBox();
  const input = await enterFieldValue(page, 'rune-access-input', 'WRONG-ACCESS');
  await page.getByTestId('rune-enter').click();
  await completeEntryChallenge(page);

  const gate = page.getByTestId('rune-login-gate');
  await expect(gate).toHaveAttribute('data-rune-gate-state', 'returning_invalid');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText(/Access Key 不正確|舊版憑證不正確/);
  await expect(input).toBeFocused();
  await expect(page).toHaveURL(/\/login$/);

  const panelAfter = await page.locator('.rlg-panel').boundingBox();
  const ctaAfter = await page.getByTestId('rune-enter').boundingBox();
  expect(panelBefore).not.toBeNull();
  expect(panelAfter).not.toBeNull();
  expect(ctaBefore).not.toBeNull();
  expect(ctaAfter).not.toBeNull();
  expect(Math.abs(panelAfter!.height - panelBefore!.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(ctaAfter!.y - ctaBefore!.y)).toBeLessThanOrEqual(1);
  const returningFeedback = await page.locator('.rlg-validation-slot').evaluate((node) => ({
    clientHeight: node.clientHeight,
    scrollHeight: node.scrollHeight,
  }));
  expect(returningFeedback.scrollHeight).toBeLessThanOrEqual(returningFeedback.clientHeight + 1);
});

test('B3. Correct Access String unlocks and navigates to Home', async ({ page }) => {
  const errors = collectErrors(page);
  await seedReturning(page);
  await waitGateReady(page, '/login');

  await enterFieldValue(page, 'rune-access-input', LEGACY_PASSWORD);
  await page.getByTestId('rune-enter').click();
  await completeEntryChallenge(page);

  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL(/\/$/);
  expect(await page.getByTestId('rune-login-gate').count()).toBe(0);

  await page.reload();
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  expect(await page.getByTestId('rune-login-gate').count()).toBe(0);

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

/* ═══════════════════════════════════════════
   C — Settings Exit Rune
   ═══════════════════════════════════════════ */

test('C1. Exit Rune row is the last settings row with a divider', async ({ page }) => {
  await seedReturning(page, { unlocked: true });
  await waitAppReady(page, '/settings');

  const row = page.getByTestId('exit-rune-row');
  await expect(row).toBeVisible();
  await expect(row).toContainText('退出 Rune');

  const wrap = page.locator('.settings-exit-wrap');
  const footer = page.locator('.settings-grid-footer');
  await expect(wrap).toBeVisible();

  // Exit Rune sits between the entry grid and footer in DOM order
  const order = await page.evaluate(() => {
    const grid = document.querySelector('.settings-inset-groups');
    const wrap = document.querySelector('.settings-exit-wrap');
    const footer = document.querySelector('.settings-grid-footer');
    return {
      gridBeforeWrap: Boolean(grid && wrap && grid.compareDocumentPosition(wrap) & Node.DOCUMENT_POSITION_FOLLOWING),
      wrapBeforeFooter: Boolean(wrap && footer && wrap.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING),
    };
  });
  expect(order.gridBeforeWrap).toBe(true);
  expect(order.wrapBeforeFooter).toBe(true);

  // subtle danger style — uses a translucent danger surface
  const rowColor = await row.evaluate((el) => getComputedStyle(el).color);
  expect(rowColor).not.toBe('rgb(0, 0, 0)');
});

test('C2. Cancel keeps the session and data', async ({ page }) => {
  await seedReturning(page, { unlocked: true, seedMarker: true });
  await waitAppReady(page, '/settings');

  await page.getByTestId('exit-rune-row').click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('你的資料與設定會保留在此裝置');

  await page.getByTestId('exit-rune-cancel').click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings$/);

  const session = await page.evaluate(() => sessionStorage.getItem('lunartide_auth_unlocked'));
  expect(session).toBe('true');
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
});

test('C3. Confirm locks the session, returns to /login and preserves data', async ({ page }) => {
  const errors = collectErrors(page);
  await seedReturning(page, { unlocked: true, seedMarker: true });
  await waitAppReady(page, '/settings');

  await page.getByTestId('exit-rune-row').click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByTestId('exit-rune-confirm').click();

  await expect(page).toHaveURL(/\/login$/);
  const gate = page.getByTestId('rune-login-gate');
  await expect(gate).toBeVisible();
  await expect(gate).toHaveAttribute('data-rune-mode', 'returning');

  const session = await page.evaluate(() => sessionStorage.getItem('lunartide_auth_unlocked'));
  expect(session).toBeNull();

  const data = await page.evaluate(() => localStorage.getItem('lunartide_data') ?? '');
  expect(data).toContain('gate-marker');
  expect(data).toContain('PERSISTED_MARKER');

  const bodyText = await page.textContent('body');
  expect(bodyText).not.toContain('PERSISTED_MARKER');

  await page.reload();
  await expect(page.getByTestId('rune-login-gate')).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.getByTestId('app-shell-ready').count()).toBe(0);

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

/* ═══════════════════════════════════════════
   D — No overflow, no runtime errors
   ═══════════════════════════════════════════ */

for (const frame of [{ width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
  test(`D-${frame.width}px. No horizontal overflow on the gate`, async ({ page }) => {
    const { width, height } = frame;
    await page.setViewportSize({ width, height });
    await seedFresh(page);
    await waitGateReady(page, '/');

    const gate = page.getByTestId('rune-login-gate');
    await expect(gate).toBeVisible();
    await expect(page.locator('#pre-splash')).toHaveCount(0);
    await expect(gate).toHaveAttribute('data-rune-gate-state', 'preview');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);

    const panel = await gate.locator('.rlg-panel').boundingBox();
    expect(panel).not.toBeNull();
    expect(panel!.x).toBeGreaterThanOrEqual(8);
    expect(panel!.x + panel!.width).toBeLessThanOrEqual(width);

    const portrait = await gate.getByTestId('rune-login-portrait').boundingBox();
    expect(portrait).not.toBeNull();
    expect(Math.abs((panel!.x + panel!.width / 2) - (portrait!.x + portrait!.width / 2))).toBeLessThanOrEqual(2);
    expect(panel!.y).toBeGreaterThan(portrait!.y + portrait!.height * .1);
    expect(panel!.y).toBeLessThan(portrait!.y + portrait!.height);

    await page.getByTestId('rune-regenerate').click();
    await expect(page.getByTestId('rune-access-key')).toBeVisible();

    const overflowGenerated = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflowGenerated).toBeLessThanOrEqual(1);
  });
}

test('D4. Zero runtime errors across the whole gate lifecycle', async ({ page }) => {
  const errors = collectErrors(page);
  await seedFresh(page);
  await waitGateReady(page, '/login');

  await page.getByTestId('rune-regenerate').click();
  await page.getByTestId('rune-copy').click();
  await expect(page.getByTestId('rune-copy')).toContainText('已複製');

  await page.getByTestId('rune-create').click();
  await completeEntryChallenge(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });

  await waitAppReady(page, '/settings');
  await expect(page.getByTestId('exit-rune-row')).toBeVisible();

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});
