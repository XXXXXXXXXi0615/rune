import { completeEntryChallenge } from './helpers/entryChallenge';
/**
 * Rune Auth Simplification — Phase S1B: Single-User Login Experience
 *
 * Acceptance matrix (1:1 with the phase brief):
 *   A. fresh profile has no Invitation Code step            B. Account ID auto-generated
 *   C. Access Key auto-generated (RUNE-XXXXX-…)             D. Copy works
 *   E/F. Regenerate before commit works / changes the key   G. no plaintext key persisted
 *   H. reload does not regenerate the identity              I. legacy sha256 key PASS
 *   J. new PBKDF2 key PASS                                  K. wrong key FAIL, nothing modified
 *   L. Guest Lounge secondary entry remains                 M–Q. responsive geometry
 *   R/S. translator-mutated CTA labels cannot crash the gate (DOM-mutation resilience)
 */
import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { isEnvironmentalNoise } from './helpers/unlock';

const EVIDENCE_DIR = path.resolve('docs/reports/evidence/rune-auth-s1b');
const STORAGE_KEY = 'lunartide_data';
const UPDATE_SEEN = '2026.06.15';
const LEGACY_PASSWORD = 'moon1234';
const LEGACY_HASH = '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d';
const KEY_PATTERN = /^RUNE(-[0-9A-HJKMNP-TV-Z]{5}){4}$/;
const KEY_BODY_PATTERN = /^[0-9A-HJKMNP-TV-Z]{20}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function collectErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (isEnvironmentalNoise(message.text())) return;
    consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => {
    if (isEnvironmentalNoise(error.message)) return;
    pageErrors.push(error.message);
  });
  return { consoleErrors, pageErrors };
}

async function seedFresh(page: Page) {
  await page.addInitScript((seen) => {
    if (sessionStorage.getItem('__s1bFreshSeeded')) return;
    sessionStorage.clear();
    sessionStorage.setItem('__s1bFreshSeeded', '1');
    localStorage.removeItem('lunartide_data');
    localStorage.setItem('lunartide_update_seen_version_v1', seen);
  }, UPDATE_SEEN);
}

async function seedLegacyReturning(page: Page, options: { unlocked?: boolean } = {}) {
  await page.addInitScript(({ seen, hash, unlocked }) => {
    if (sessionStorage.getItem('__s1bReturningSeeded')) return;
    sessionStorage.setItem('__s1bReturningSeeded', '1');
    sessionStorage.removeItem('lunartide_auth_unlocked');
    sessionStorage.removeItem('lunartide_session');
    if (unlocked) sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: {
          authEnabled: true, onboardingComplete: true, username: 'QA',
          passwordHash: hash, accessString: 'moon1234', isUnlocked: false,
        },
        todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [],
        agentTools: [], chatContacts: [], providers: [], aiPrompting: { worldBookEntries: [] },
      },
      version: 3,
    }));
    localStorage.setItem('lunartide_update_seen_version_v1', seen);
  }, { seen: UPDATE_SEEN, hash: LEGACY_HASH, unlocked: !!options.unlocked });
}

async function openGate(page: Page, url = '/login') {
  await page.goto(url);
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  const gate = page.getByTestId('rune-login-gate');
  await expect(gate).toBeVisible({ timeout: 20000 });
  await settlePanel(page);
  return gate;
}

async function settlePanel(page: Page) {
  await page.locator('.rlg-panel').evaluate(async (node) => {
    await Promise.all(node.getAnimations().map((animation) => animation.finished.catch(() => undefined)));
  });
}

async function ensureTheme(page: Page, theme: 'light' | 'dark') {
  if (await page.locator('html').getAttribute('data-theme') !== theme) {
    await page.getByTestId('rune-login-theme-toggle').click();
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

async function readAuth(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate((key) => {
    const parsed = JSON.parse(localStorage.getItem(key) ?? '{}') as { state?: { auth?: Record<string, unknown> } };
    return parsed.state?.auth ?? {};
  }, STORAGE_KEY);
}

async function readAccessKey(page: Page): Promise<string> {
  return (await page.getByTestId('rune-access-key').innerText()).trim();
}

/* ── A/B/C: First Run identity preview ── */

test('A. fresh profile has no Invitation Code step; the identity preview is shown', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seedFresh(page);
  const gate = await openGate(page);

  await expect(gate).toHaveAttribute('data-rune-mode', 'first_run');
  await expect(gate).toHaveAttribute('data-rune-gate-state', 'preview');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('[data-testid="rune-invitation-input"], [data-testid="rune-continue"]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '建立你的 Rune' })).toBeVisible();
  await expect(page.getByTestId('rune-wordmark')).toBeVisible();
  await expect(page.getByTestId('rune-login-portrait')).toHaveAttribute('data-portrait-state', 'neutral');
  await expect(page.getByTestId('rune-account-id')).toBeVisible();
  await expect(page.getByTestId('rune-access-key')).toBeVisible();
  await expect(page.getByTestId('rune-copy')).toBeVisible();
  await expect(page.getByTestId('rune-regenerate')).toBeVisible();
  await expect(page.getByTestId('rune-create')).toBeVisible();

  await page.screenshot({ path: path.join(EVIDENCE_DIR, 'A-390x844-dark-first-run.png'), fullPage: true, mask: [page.getByTestId('rune-access-key'), page.getByTestId('rune-access-input')] });
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('B. Account ID is auto-generated and matches the committed identity', async ({ page }) => {
  await seedFresh(page);
  await openGate(page);

  const fullId = await page.getByTestId('rune-account-id').getAttribute('data-account-id');
  expect(fullId).toMatch(UUID_PATTERN);
  const display = (await page.getByTestId('rune-account-id').innerText()).trim();
  expect(display).toMatch(/^RUNE · [0-9A-F]{8}$/);
  expect(display.slice('RUNE · '.length)).toBe(fullId!.replace(/-/g, '').slice(0, 8).toUpperCase());
});

test('C. Access Key is auto-generated in the human-readable format', async ({ page }) => {
  await seedFresh(page);
  await openGate(page);

  const key = await readAccessKey(page);
  expect(key).toMatch(KEY_PATTERN);
  const body = key.slice('RUNE-'.length).replace(/-/g, '');
  expect(body).toMatch(KEY_BODY_PATTERN);
  expect(body).not.toMatch(/[ILOU]/);
  expect(body).toHaveLength(20);
});

/* ── D/E/F: Copy + Regenerate (pre-commit only) ── */

test('D. Copy works and gives non-color feedback', async ({ page, context, browserName }) => {
  await seedFresh(page);
  await openGate(page);
  const key = await readAccessKey(page);
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:5173' });
  }

  const copy = page.getByTestId('rune-copy');
  await copy.click();
  await expect(copy).toContainText('已複製');
  await expect(page.getByTestId('rune-copy-status')).toHaveText('Access Key 已複製');
  if (browserName === 'chromium') {
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(key);
  }
  await expect(copy).toContainText('複製', { timeout: 4000 });
});

test('E/F. Regenerate re-rolls the Access Key before commit and touches no persistence', async ({ page }) => {
  await seedFresh(page);
  await openGate(page);

  const firstKey = await readAccessKey(page);
  const accountId = await page.getByTestId('rune-account-id').getAttribute('data-account-id');
  const storedBefore = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);

  await page.getByTestId('rune-regenerate').click();
  const secondKey = await readAccessKey(page);
  expect(secondKey).toMatch(KEY_PATTERN);
  expect(secondKey).not.toBe(firstKey);
  expect(await page.getByTestId('rune-account-id').getAttribute('data-account-id')).toBe(accountId);
  expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe(storedBefore);
  await expect(page.getByTestId('rune-login-gate')).toHaveAttribute('data-rune-gate-state', 'preview');
});

/* ── G/H: commit + persistence ── */

test('G. 建立 Rune commits the previewed identity with no plaintext Access Key', async ({ page }) => {
  const errors = collectErrors(page);
  await seedFresh(page);
  await openGate(page);

  const key = await readAccessKey(page);
  const accountId = await page.getByTestId('rune-account-id').getAttribute('data-account-id');

  await page.getByTestId('rune-create').click();
  await completeEntryChallenge(page);

  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL(/\/$/);

  const auth = await readAuth(page);
  expect(auth.onboardingComplete).toBe(true);
  expect(auth.accessString).toBe('');
  const identity = auth.localIdentity as Record<string, string>;
  expect(identity.accountId).toBe(accountId);
  expect(identity.verifierScheme).toBe('pbkdf2-sha256-v1');
  expect(identity.credentialVerifier.length).toBeGreaterThan(0);
  expect(identity.credentialVerifier).not.toBe(key);
  expect(auth.passwordHash).toBe(identity.credentialVerifier);

  const raw = await page.evaluate((storageKey) => localStorage.getItem(storageKey) ?? '', STORAGE_KEY);
  expect(raw).not.toContain(key);
  expect(raw).not.toContain(key.replace(/-/g, ''));
  expect(await page.evaluate(() => sessionStorage.getItem('lunartide_session'))).toBe('true');

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('H. reload does not regenerate the committed identity', async ({ page }) => {
  await seedFresh(page);
  await openGate(page);
  const accountId = await page.getByTestId('rune-account-id').getAttribute('data-account-id');
  await page.getByTestId('rune-create').click();
  await completeEntryChallenge(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  const verifierBefore = (await readAuth(page)).localIdentity as Record<string, string>;

  await page.reload();
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  expect(await page.getByTestId('rune-login-gate').count()).toBe(0);

  const after = (await readAuth(page)).localIdentity as Record<string, string>;
  expect(after.accountId).toBe(accountId);
  expect(after.credentialVerifier).toBe(verifierBefore.credentialVerifier);
  expect(after.createdAt).toBe(verifierBefore.createdAt);
});

/* ── I/J/K: Returning ── */

test('I. legacy sha256 Access String unlocks and survives reload', async ({ page }) => {
  const errors = collectErrors(page);
  await seedLegacyReturning(page);
  const gate = await openGate(page);
  await expect(gate).toHaveAttribute('data-rune-mode', 'returning');
  await expect(page.getByTestId('rune-invitation-input')).toHaveCount(0);

  const input = page.getByTestId('rune-access-input');
  await input.click();
  await input.pressSequentially(LEGACY_PASSWORD, { delay: 5 });
  await page.getByTestId('rune-enter').click();
  await completeEntryChallenge(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });

  await page.reload();
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  expect(await page.getByTestId('rune-login-gate').count()).toBe(0);
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('J. the committed PBKDF2 Access Key unlocks the Returning flow', async ({ page }) => {
  await seedFresh(page);
  await openGate(page);
  const key = await readAccessKey(page);
  await page.getByTestId('rune-create').click();
  await completeEntryChallenge(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });

  await page.evaluate(() => {
    sessionStorage.removeItem('lunartide_auth_unlocked');
    sessionStorage.removeItem('lunartide_session');
  });
  await page.reload();
  const gate = page.getByTestId('rune-login-gate');
  await expect(gate).toBeVisible({ timeout: 20000 });
  await expect(gate).toHaveAttribute('data-rune-mode', 'returning');

  const input = page.getByTestId('rune-access-input');
  await input.click();
  await input.pressSequentially(key.toLowerCase(), { delay: 4 });
  await page.getByTestId('rune-enter').click();
  await completeEntryChallenge(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL(/\/$/);
});

test('K. a wrong key is rejected without modifying identity, data or storage', async ({ page }) => {
  await seedLegacyReturning(page);
  const gate = await openGate(page);

  const storedBefore = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  const input = page.getByTestId('rune-access-input');
  await input.click();
  await input.pressSequentially('RUNE-WRONG-WRONG-WRONG-WRONG', { delay: 3 });
  await page.getByTestId('rune-enter').click();
  await completeEntryChallenge(page);

  await expect(gate).toHaveAttribute('data-rune-gate-state', 'returning_invalid');
  await expect(page.getByRole('alert')).toContainText('舊版憑證不正確');
  await expect(input).toBeFocused();
  await expect(page.getByTestId('rune-account-id')).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe(storedBefore);

  await input.fill('');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

/* ── L: Guest Lounge secondary entry ── */

test('L. the Guest Lounge secondary entry remains on both flows', async ({ page }) => {
  await seedFresh(page);
  await openGate(page);
  const trigger = page.getByTestId('guest-lounge-trigger');
  await expect(trigger).toHaveText('進入待客廳');
  await trigger.click();
  await expect(page.getByTestId('guest-lounge-panel')).toContainText('Rune · 待客廳');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('guest-lounge-panel')).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await seedLegacyReturning(page);
  await page.reload();
  await expect(page.getByTestId('rune-login-gate')).toHaveAttribute('data-rune-mode', 'returning');
  await expect(page.getByTestId('guest-lounge-trigger')).toBeVisible();
});

/* ── M–Q: responsive geometry contract ── */

async function assertSafeGeometry(page: Page, frame: { width: number; height: number }) {
  await settlePanel(page);
  const m = await page.evaluate(({ width, height }) => {
    const rect = (selector: string) => {
      const node = document.querySelector<HTMLElement>(selector);
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
    };
    const scroller = document.scrollingElement as HTMLElement;
    const gate = document.querySelector<HTMLElement>('.rune-login-gate')!;
    return {
      viewport: { width, height },
      panel: rect('.rlg-panel'),
      input: rect('[data-testid="rune-access-input"]'),
      cta: rect('[data-testid="rune-create"], [data-testid="rune-enter"]'),
      lounge: rect('[data-testid="guest-lounge-trigger"]'),
      hOverflow: document.documentElement.scrollWidth - innerWidth,
      docOverflow: scroller.scrollHeight - scroller.clientHeight,
      gateOverflow: gate.scrollHeight - gate.clientHeight,
      scrollY: window.scrollY,
    };
  }, frame);

  expect(m.panel).not.toBeNull();
  expect(m.cta).not.toBeNull();
  expect(m.lounge).not.toBeNull();
  expect(m.hOverflow).toBeLessThanOrEqual(1);
  expect(m.panel!.top).toBeGreaterThanOrEqual(8);
  expect(m.panel!.left).toBeGreaterThanOrEqual(8);
  expect(m.panel!.right).toBeLessThanOrEqual(m.viewport.width - 8);
  expect(m.panel!.bottom).toBeLessThanOrEqual(m.viewport.height - 8);
  expect(m.cta!.bottom).toBeLessThanOrEqual(m.viewport.height - 8);
  if (m.input) expect(m.input.bottom).toBeLessThanOrEqual(m.viewport.height - 8);
  expect(m.lounge!.top).toBeGreaterThanOrEqual(8);
  expect(m.lounge!.bottom).toBeLessThanOrEqual(m.viewport.height - 8);
  expect(m.scrollY).toBeLessThanOrEqual(1);
  expect(m.docOverflow).toBeLessThanOrEqual(1);
  expect(m.gateOverflow).toBeLessThanOrEqual(1);
}

async function assertSingleLineKey(page: Page, minWidth: number) {
  if (minWidth < 360) return;
  const lines = await page.evaluate(() => {
    const code = document.querySelector('[data-testid="rune-access-key"] code');
    if (!code) return 0;
    const range = document.createRange();
    range.selectNodeContents(code);
    return range.getClientRects().length;
  });
  expect(lines).toBe(1);
}

const GEOMETRY_FRAMES = [
  { name: 'M', width: 1440, height: 900, shots: true },
  { name: 'N', width: 390, height: 844, shots: true },
  { name: 'O', width: 430, height: 932, shots: false },
  { name: 'extra-360', width: 360, height: 800, shots: false },
  { name: 'P', width: 390, height: 500, shots: true },
  { name: 'Q', width: 430, height: 560, shots: false },
] as const;

for (const frame of GEOMETRY_FRAMES) {
  test(`${frame.name}. ${frame.width}×${frame.height} keeps the Login Surface in the safe area`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: frame.width, height: frame.height });

    await seedFresh(page);
    await openGate(page);
    await assertSafeGeometry(page, frame);
    await assertSingleLineKey(page, frame.width);
    if (frame.shots) {
      await ensureTheme(page, 'dark');
      await page.screenshot({ path: path.join(EVIDENCE_DIR, `${frame.name}-${frame.width}x${frame.height}-dark-first-run.png`), fullPage: true, mask: [page.getByTestId('rune-access-key'), page.getByTestId('rune-access-input')] });
      await ensureTheme(page, 'light');
      await page.screenshot({ path: path.join(EVIDENCE_DIR, `${frame.name}-${frame.width}x${frame.height}-light-first-run.png`), fullPage: true, mask: [page.getByTestId('rune-access-key'), page.getByTestId('rune-access-input')] });
      await ensureTheme(page, 'dark');
    }

    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await seedLegacyReturning(page);
    await page.reload();
    await expect(page.getByTestId('rune-login-gate')).toHaveAttribute('data-rune-mode', 'returning');
    await assertSafeGeometry(page, frame);
    await expect(page.getByTestId('rune-access-input')).toBeVisible();
    if (frame.shots) {
      await page.screenshot({ path: path.join(EVIDENCE_DIR, `${frame.name}-${frame.width}x${frame.height}-dark-returning.png`), fullPage: true, mask: [page.getByTestId('rune-access-key'), page.getByTestId('rune-access-input')] });
    }

    expect(errors.pageErrors).toEqual([]);
    expect(errors.consoleErrors).toEqual([]);
  });
}

test('P2. keyboard-equivalent focus keeps the Access Key input and CTA reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedLegacyReturning(page);
  await openGate(page);
  const input = page.getByTestId('rune-access-input');
  await input.focus();
  await page.setViewportSize({ width: 390, height: 500 });
  await expect(input).toBeFocused();
  await assertSafeGeometry(page, { width: 390, height: 500 });
  const box = await page.getByTestId('rune-enter').boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y + box!.height).toBeLessThanOrEqual(500 - 8);
  await page.screenshot({ path: path.join(EVIDENCE_DIR, 'P2-390x500-keyboard-returning.png'), fullPage: true, mask: [page.getByTestId('rune-access-key'), page.getByTestId('rune-access-input')] });
});

/* ── R/S: DOM-mutation resilience (browser translate replaces the CTA label text node) ── */

async function mutateCtaLabel(page: Page, testId: 'rune-enter' | 'rune-create') {
  await page.evaluate((id) => {
    const label = document.querySelector(`[data-testid="${id}"] .rlg-button-label`);
    const textNode = label ? Array.from(label.childNodes).find((node) => node.nodeType === Node.TEXT_NODE) : null;
    if (!label || !textNode) throw new Error(`CTA label text node not found for ${id}`);
    const font = document.createElement('font');
    font.className = 'goog-text-highlight';
    font.textContent = textNode.textContent;
    label.replaceChild(font, textNode);
  }, testId);
}

test('R. a translator-mutated returning CTA label cannot crash the gate', async ({ page }) => {
  const errors = collectErrors(page);
  await seedLegacyReturning(page);
  const gate = await openGate(page);

  await mutateCtaLabel(page, 'rune-enter');
  const input = page.getByTestId('rune-access-input');
  await input.click();
  await input.pressSequentially('WRONG-KEY', { delay: 3 });
  await page.getByTestId('rune-enter').click();
  await completeEntryChallenge(page);
  await expect(gate).toHaveAttribute('data-rune-gate-state', 'returning_invalid');
  await expect(page.getByText("Rune couldn't open just yet.")).toHaveCount(0);

  await input.click();
  await input.fill('');
  await input.pressSequentially('moon1234', { delay: 3 });
  await page.getByTestId('rune-enter').click();
  await completeEntryChallenge(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL(/\/$/);

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('S. a translator-mutated first-run CTA label cannot crash the gate', async ({ page }) => {
  const errors = collectErrors(page);
  await seedFresh(page);
  await openGate(page);

  await mutateCtaLabel(page, 'rune-create');
  await page.getByTestId('rune-create').click();
  await completeEntryChallenge(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Rune couldn't open just yet.")).toHaveCount(0);

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});
