import { completeEntryChallenge } from './helpers/entryChallenge';
/**
 * Rune Auth — S1C.1 Recovery UI Final Acceptance.
 *
 * 1. confirmation safety      2. draft Access Key      3. copy
 * 4. re-entry gate            5. Recovery Kit export   6. commit preconditions + post state
 * 7. post-recovery flow       8. responsive            9. runtime error counters
 *
 * Seed profile is synthetic (never a real credential).
 */
import { expect, test, type Page } from '@playwright/test';
import { isEnvironmentalNoise } from './helpers/unlock';

const STORAGE_KEY = 'lunartide_data';
const LEGACY_ACCESS = 'moon1234';
const LEGACY_HASH = '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d';
const KEY_PATTERN = /^RUNE(-[0-9A-HJKMNP-TV-Z]{5}){4}$/;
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
  void page.addInitScript(() => {
    window.addEventListener('unhandledrejection', (event) => {
      const w = window as unknown as { __rejections?: string[] };
      w.__rejections ??= [];
      w.__rejections.push(String(event.reason));
    });
  });
  return {
    consoleErrors,
    pageErrors,
    async rejections() {
      return page.evaluate(() => (window as unknown as { __rejections?: string[] }).__rejections ?? []);
    },
  };
}

async function seedLegacyProfile(page: Page) {
  await page.addInitScript(({ hash, access }) => {
    /* Seed once per context: addInitScript re-runs on every navigation, and an
       unconditional re-seed would revert the recovery under test. */
    if (sessionStorage.getItem('__s1cSeeded')) return;
    sessionStorage.setItem('__s1cSeeded', '1');
    sessionStorage.removeItem('lunartide_session');
    sessionStorage.removeItem('lunartide_auth_unlocked');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: {
          authEnabled: true,
          username: 'shuri',
          passwordHash: hash,
          isUnlocked: false,
          accessString: access,
          onboardingComplete: true,
          legacyOnboarded: false,
        },
        userName: 'shuri',
        conversations: [{ id: 'c1', title: 'keep me', messages: [] }],
        calendarEvents: [{ id: 'e1', title: 'keep me too' }],
        stash: [{ id: 's1', title: 'keep me three' }],
      },
      version: 3,
    }));
  }, { hash: LEGACY_HASH, access: LEGACY_ACCESS });
}

async function readAuth(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}').state.auth, STORAGE_KEY);
}

async function readNonAuth(page: Page) {
  return page.evaluate((key) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { auth, ...rest } = JSON.parse(localStorage.getItem(key) ?? '{}').state;
    return JSON.stringify(rest);
  }, STORAGE_KEY);
}

async function openRecovery(page: Page) {
  await page.goto('/recovery', { waitUntil: 'domcontentloaded' });
  const shell = page.locator('[data-testid="rune-recovery-page"]');
  await expect(shell).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(500);
  return shell;
}

async function generate(page: Page) {
  await page.getByTestId('rune-recovery-generate').click();
  await expect(page.getByTestId('rune-recovery-access-key')).toBeVisible();
  return (await page.getByTestId('rune-recovery-access-key').innerText()).trim();
}

/* ══ 1. CONFIRMATION SAFETY ══ */

test('1a — the retirement checkbox is unchecked by default', async ({ page }) => {
  await seedLegacyProfile(page);
  await openRecovery(page);
  await expect(page.getByTestId('rune-recovery-acknowledge')).not.toBeChecked();
  await generate(page);
  await expect(page.getByTestId('rune-recovery-acknowledge')).not.toBeChecked();
});

test('1b — reload never auto-checks it', async ({ page }) => {
  await seedLegacyProfile(page);
  await openRecovery(page);
  await page.getByTestId('rune-recovery-acknowledge').check();
  await expect(page.getByTestId('rune-recovery-acknowledge')).toBeChecked();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-testid="rune-recovery-page"]')).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('rune-recovery-acknowledge')).not.toBeChecked();
});

test('1c — regenerate drops the acknowledgement back to false', async ({ page }) => {
  await seedLegacyProfile(page);
  await openRecovery(page);
  await generate(page);
  await page.getByTestId('rune-recovery-acknowledge').check();
  await expect(page.getByTestId('rune-recovery-acknowledge')).toBeChecked();

  await page.getByTestId('rune-recovery-generate').click();
  await expect(page.getByTestId('rune-recovery-acknowledge')).not.toBeChecked();
});

/* ══ 2. DRAFT ACCESS KEY ══ */

test('2a — generate produces a canonical key; regenerate produces a different one', async ({ page }) => {
  await seedLegacyProfile(page);
  await openRecovery(page);

  const first = await generate(page);
  expect(first).toMatch(KEY_PATTERN);

  await page.getByTestId('rune-recovery-generate').click();
  const second = (await page.getByTestId('rune-recovery-access-key').innerText()).trim();
  expect(second).toMatch(KEY_PATTERN);
  expect(second).not.toBe(first);
});

test('2b — regenerate clears the re-entry and makes the previous draft uncommittable', async ({ page }) => {
  await seedLegacyProfile(page);
  await openRecovery(page);
  const first = await generate(page);
  await page.getByTestId('rune-recovery-confirm-input').fill(first);
  await page.getByTestId('rune-recovery-acknowledge').check();
  await expect(page.getByTestId('rune-recovery-submit')).toBeEnabled();

  await page.getByTestId('rune-recovery-generate').click();
  await expect(page.getByTestId('rune-recovery-confirm-input')).toHaveValue('');
  await expect(page.getByTestId('rune-recovery-submit')).toBeDisabled();

  /* the superseded draft is no longer the draft, so it cannot unlock the commit */
  await page.getByTestId('rune-recovery-confirm-input').fill(first);
  await page.getByTestId('rune-recovery-acknowledge').check();
  await expect(page.getByTestId('rune-recovery-submit')).toBeDisabled();
});

test('2c — the draft key is never persisted before commit', async ({ page }) => {
  await seedLegacyProfile(page);
  await openRecovery(page);
  const key = await generate(page);
  await page.getByTestId('rune-recovery-confirm-input').fill(key);
  await page.getByTestId('rune-recovery-acknowledge').check();

  const serialized = await page.evaluate((k) => localStorage.getItem(k) ?? '', STORAGE_KEY);
  expect(serialized).not.toContain(key);
  expect(serialized).not.toContain(key.replace(/-/g, '').replace(/^RUNE/, ''));
});

/* ══ 3. COPY ══ */

test('3a — copy gives textual (non colour-only) feedback', async ({ page }) => {
  await seedLegacyProfile(page);
  await openRecovery(page);
  await generate(page);

  await expect(page.getByTestId('rune-recovery-copy-label')).toHaveText('複製');
  await page.getByTestId('rune-recovery-copy').click();
  await expect(page.getByTestId('rune-recovery-copy-label')).toHaveText('已複製');
  await expect(page.getByTestId('rune-recovery-copy-status')).toHaveText('已複製');
});

test('3b — clipboard failure falls back gracefully without touching credential state', async ({ page }) => {
  await seedLegacyProfile(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error('clipboard denied')) },
    });
    document.execCommand = () => false;
  });
  await openRecovery(page);
  const key = await generate(page);
  const before = await readAuth(page);

  await page.getByTestId('rune-recovery-copy').click();
  await expect(page.getByTestId('rune-recovery-copy-label')).toHaveText('複製失敗');
  await expect(page.getByTestId('rune-recovery-copy-fallback')).toBeVisible();

  const after = await readAuth(page);
  expect(after.passwordHash).toBe(before.passwordHash);
  expect(after.accessString).toBe(before.accessString);
  expect(after.localIdentity?.credentialVerifier).toBe(before.localIdentity?.credentialVerifier);
  /* the draft is still intact and committable */
  await page.getByTestId('rune-recovery-confirm-input').fill(key);
  await page.getByTestId('rune-recovery-acknowledge').check();
  await expect(page.getByTestId('rune-recovery-submit')).toBeEnabled();
});

/* ══ 4. RE-ENTRY GATE ══ */

test('4 — only a normalized match of the draft key unlocks the commit', async ({ page }) => {
  await seedLegacyProfile(page);
  await openRecovery(page);
  const key = await generate(page);
  const submit = page.getByTestId('rune-recovery-submit');
  const input = page.getByTestId('rune-recovery-confirm-input');

  await page.getByTestId('rune-recovery-acknowledge').check();
  await expect(submit).toBeDisabled();                                   // empty
  await input.fill(LEGACY_ACCESS);
  await expect(submit).toBeDisabled();                                   // old key
  await input.fill('RUNE-00000-00000-00000-00000');
  await expect(submit).toBeDisabled();                                   // mismatch
  await input.fill(key.slice(0, -1));
  await expect(submit).toBeDisabled();                                   // truncated
  await input.fill(key.toLowerCase().replace(/-/g, ''));
  await expect(submit).toBeEnabled();                                    // normalized match
});

test('4b — the checkbox alone can never commit', async ({ page }) => {
  await seedLegacyProfile(page);
  await openRecovery(page);
  await generate(page);
  await page.getByTestId('rune-recovery-acknowledge').check();
  await expect(page.getByTestId('rune-recovery-submit')).toBeDisabled();

  const before = await readAuth(page);
  expect(before.localIdentity?.verifierScheme).toBe('sha256-legacy');
});

/* ══ 5. RECOVERY KIT EXPORT ══ */

test('5 — exported Kit has the required shape, the stable filename, and no credential material', async ({ page }) => {
  await seedLegacyProfile(page);
  await openRecovery(page);
  const key = await generate(page);

  const download = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.getByTestId('rune-recovery-export').click(),
  ]).then(([d]) => d);

  const auth = await readAuth(page);
  const short = auth.localIdentity.accountId.replace(/-/g, '').slice(0, 8);
  const today = new Date();
  const stamp = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  expect(download.suggestedFilename()).toBe(`rune-recovery-kit-${short}-${stamp}.json`);

  const file = await download.path();
  expect(file).toBeTruthy();
  if (!file) return;
  const { readFileSync } = await import('node:fs');
  const json = JSON.parse(readFileSync(file, 'utf8'));

  expect(json.format).toBe('rune-recovery-kit');
  expect(json.version).toBe(1);
  expect(json.accountId).toMatch(UUID_PATTERN);
  expect(json.profileId).toMatch(UUID_PATTERN);
  expect(json.verifierScheme).toBe('sha256-legacy');
  expect(json.createdAt).toBeTruthy();
  expect(json.recovery.issuedAt).toBeTruthy();
  expect(json.recovery.reason).toBe('access-key-recovery');
  expect(json.recovery.sequence).toBeGreaterThanOrEqual(1);
  expect(json.recovery.fingerprint).toBeTruthy();
  expect(json.recovery.limitations).toMatch(/cannot unlock Rune/i);

  const serialized = JSON.stringify(json);
  expect(serialized).not.toContain(key);
  expect(serialized).not.toContain(key.replace(/-/g, '').replace(/^RUNE/, ''));
  expect(serialized).not.toContain('passwordHash');
  expect(serialized).not.toContain('credentialVerifier');
  expect(serialized).not.toContain('credentialSalt');
  expect(serialized).not.toContain(auth.localIdentity.credentialVerifier);
  expect(serialized).not.toContain(LEGACY_ACCESS);
});

/* ══ 6. COMMIT ══ */

test('6 — commit lands the documented state and preserves identity + unrelated data', async ({ page }) => {
  await seedLegacyProfile(page);
  await openRecovery(page);
  const before = await readAuth(page);
  const nonAuthBefore = await readNonAuth(page);
  const key = await generate(page);

  await page.getByTestId('rune-recovery-confirm-input').fill(key);
  await page.getByTestId('rune-recovery-acknowledge').check();
  await page.getByTestId('rune-recovery-submit').click();
  await expect(page.getByTestId('rune-recovery-done')).toBeVisible({ timeout: 20000 });

  const after = await readAuth(page);
  expect(after.localIdentity.accountId).toBe(before.localIdentity.accountId);
  expect(after.localIdentity.profileId).toBe(before.localIdentity.profileId);
  expect(after.localIdentity.verifierScheme).toBe('pbkdf2-sha256-v1');
  expect(after.localIdentity.credentialSalt.length).toBeGreaterThan(0);
  expect(after.passwordHash).toBe(after.localIdentity.credentialVerifier);
  expect(after.accessString).toBe('');
  expect(after.identityHistory).toHaveLength(1);
  expect(after.identityHistory[0].verifierScheme).toBe('sha256-legacy');
  expect(after.identityHistory[0].credentialVerifier).toBe(before.passwordHash);
  expect(after.isUnlocked).toBe(false);

  const session = await page.evaluate(() => ({
    session: sessionStorage.getItem('lunartide_session'),
    legacy: sessionStorage.getItem('lunartide_auth_unlocked'),
  }));
  expect(session.session).toBeNull();
  expect(session.legacy).toBeNull();

  const serialized = await page.evaluate((k) => localStorage.getItem(k) ?? '', STORAGE_KEY);
  expect(serialized).not.toContain(key);
  expect(serialized).not.toContain(LEGACY_ACCESS);
  expect(await readNonAuth(page)).toBe(nonAuthBefore);
});

/* ══ 7. POST-RECOVERY FLOW ══ */

test('7 — success stays on the recovery surface, then the new key unlocks and the old one stays gated', async ({ page }) => {
  await seedLegacyProfile(page);
  const shell = await openRecovery(page);
  const key = await generate(page);
  await page.getByTestId('rune-recovery-confirm-input').fill(key);
  await page.getByTestId('rune-recovery-acknowledge').check();
  await page.getByTestId('rune-recovery-submit').click();

  await expect(shell).toHaveAttribute('data-recovery-stage', 'done', { timeout: 20000 });
  await expect(page.getByTestId('rune-recovery-done-message')).toHaveText('新的 Rune Access Key 已建立。請保存後，使用新 key 登入。');
  /* never auto-enters Rune */
  expect(page.url()).toContain('/recovery');
  await expect(page.locator('[data-testid="rune-login-gate"]')).toHaveCount(0);

  await page.getByTestId('rune-recovery-goto-login').click();
  await expect(page.locator('[data-testid="rune-login-gate"]')).toBeVisible({ timeout: 20000 });

  /* old credential stays gated */
  await page.getByTestId('rune-access-input').fill(LEGACY_ACCESS);
  await page.getByTestId('rune-enter').click();
  await completeEntryChallenge(page);
  await expect(page.locator('[data-testid="rune-login-gate"]')).toBeVisible();
  await expect(page.locator('#rune-gate-feedback')).toContainText('Access Key 不正確');

  /* new credential unlocks */
  await page.getByTestId('rune-access-input').fill(key);
  await page.getByTestId('rune-enter').click();
  await completeEntryChallenge(page);
  await expect(page.locator('[data-testid="rune-login-gate"]')).toHaveCount(0, { timeout: 20000 });

  /* reload keeps the recovered identity */
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  await expect(page.locator('[data-testid="rune-login-gate"]')).toHaveCount(0);
  const auth = await readAuth(page);
  expect(auth.localIdentity.verifierScheme).toBe('pbkdf2-sha256-v1');
  expect(auth.identityHistory).toHaveLength(1);
});

/* ══ 8. RESPONSIVE ══ */

const FRAMES = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
];

for (const frame of FRAMES) {
  test(`8 — ${frame.width}×${frame.height} keeps the recovery surface usable`, async ({ page }) => {
    await seedLegacyProfile(page);
    await page.setViewportSize(frame);
    await openRecovery(page);
    await generate(page);
    await page.getByTestId('rune-recovery-confirm-input').fill('x');
    await page.waitForTimeout(300);

    const m = await page.evaluate(() => {
      const rect = (sel: string) => document.querySelector(sel)?.getBoundingClientRect() ?? null;
      const key = document.querySelector('[data-testid="rune-recovery-access-key"]') as HTMLElement | null;
      const copy = rect('[data-testid="rune-recovery-copy"]');
      const label = rect('#rrp-access-key-label');
      const panel = rect('.rrp-panel');
      const cta = rect('[data-testid="rune-recovery-submit"]');
      const footer = rect('.rrp-limit');
      return {
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        panelTop: panel ? Math.round(panel.top) : null,
        panelBottom: panel ? Math.round(panel.bottom) : null,
        keyClipped: key ? key.scrollWidth - key.clientWidth : null,
        copyOverlapsLabel: copy && label ? copy.left < label.right : null,
        ctaVisible: cta ? cta.top >= 0 && cta.bottom <= window.innerHeight + 1 : false,
        footerVisible: footer ? footer.height > 0 : false,
      };
    });

    expect(m.overflowX).toBeLessThanOrEqual(0);
    expect(m.panelTop).not.toBeNull();
    expect(m.panelTop!).toBeGreaterThanOrEqual(0);
    expect(m.panelBottom!).toBeLessThanOrEqual(frame.height + 1);
    expect(m.keyClipped!).toBeLessThanOrEqual(1);
    expect(m.copyOverlapsLabel).toBe(false);
    expect(m.ctaVisible).toBe(true);
    expect(m.footerVisible).toBe(true);
  });
}

/* ══ 9. RUNTIME ERROR COUNTERS ══ */

test('9 — console.error / pageerror / unhandledrejection = 0 across the whole flow', async ({ page }) => {
  const errors = collectErrors(page);
  await seedLegacyProfile(page);
  const shell = await openRecovery(page);

  await generate(page);
  await page.getByTestId('rune-recovery-copy').click();
  await page.getByTestId('rune-recovery-generate').click();
  const key = (await page.getByTestId('rune-recovery-access-key').innerText()).trim();
  await page.getByTestId('rune-recovery-confirm-input').fill(key);
  await page.getByTestId('rune-recovery-acknowledge').check();
  await page.getByTestId('rune-recovery-submit').click();
  await expect(shell).toHaveAttribute('data-recovery-stage', 'done', { timeout: 20000 });

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  expect(await errors.rejections()).toEqual([]);
});

/* ══ extras ══ */

test('X — no local identity reports that recovery is impossible', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.clear();
    localStorage.removeItem('lunartide_data');
  });
  const shell = await openRecovery(page);
  await expect(shell).toHaveAttribute('data-recovery-stage', 'unavailable');
  await expect(page.getByText('本機偵測不到 Rune 身份')).toBeVisible();
});

test('Y — the login gate exposes the recovery entry link', async ({ page }) => {
  await seedLegacyProfile(page);
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-testid="rune-login-gate"]')).toBeVisible({ timeout: 20000 });
  const link = page.getByTestId('rune-login-recovery-link');
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.locator('[data-testid="rune-recovery-page"]')).toBeVisible({ timeout: 20000 });
});
