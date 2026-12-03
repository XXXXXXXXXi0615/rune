/**
 * Rune First-Run Bootstrap — Runtime Check
 *
 * Scope: verify the EXISTING first-run flow end to end against the live dev server.
 * No schema change, no invite-code change, no second auth store, no hardcoded profile.
 *
 * Flow verified:
 *   invitation -> validation -> Access String generation -> establishRuneAccess
 *   -> Enter Rune -> persisted auth state -> reload -> returning branch
 *   -> returning login with the new Access String -> Enter Rune
 *
 * Origin under test: http://localhost:5173 (the user's canonical origin).
 *
 * NOTE (harness): Playwright `locator.fill()` is a NO-OP on
 * `[data-testid="rune-invitation-input"]` (React controlled input reverts the
 * programmatic value). Real keystrokes via `pressSequentially()` work, and that
 * matches actual human input. This spec therefore types instead of filling.
 */
import { test, expect, type Page } from '@playwright/test';

const ORIGIN = 'http://localhost:5173';
const INVITE = 'LUNARIDE';
const STORAGE_KEY = 'lunartide_data';

type AuthState = Record<string, unknown>;

async function readAuth(page: Page): Promise<AuthState> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    if (!raw) return { __missing: true };
    try {
      const parsed = JSON.parse(raw) as { state?: { auth?: AuthState } };
      return (parsed.state?.auth ?? {}) as AuthState;
    } catch (err) {
      return { __parseError: String(err) };
    }
  }, STORAGE_KEY);
}

async function sha256Hex(page: Page, value: string): Promise<string> {
  return page.evaluate(async (input) => {
    const bytes = new TextEncoder().encode(input.normalize('NFKC'));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }, value);
}

async function readSessionFlags(page: Page): Promise<Record<string, string | null>> {
  return page.evaluate(() => ({
    lunartide_session: sessionStorage.getItem('lunartide_session'),
    lunartide_auth_unlocked: sessionStorage.getItem('lunartide_auth_unlocked'),
  }));
}

async function blockFonts(page: Page) {
  await page.route('**://fonts.googleapis.com/**', (route) => route.abort());
  await page.route('**://fonts.gstatic.com/**', (route) => route.abort());
}

/** Type real keystrokes into the invitation field and submit via the CTA button. */
async function submitInvitation(page: Page, value: string, mode: 'cta' | 'enter') {
  const input = page.getByTestId('rune-invitation-input');
  await input.click();
  await input.pressSequentially(value, { delay: 15 });
  await expect(input, 'invitation field holds the typed value').toHaveValue(value);
  if (mode === 'enter') await input.press('Enter');
  else await page.getByTestId('rune-continue').click();
}

test.describe('Rune First-Run Bootstrap Runtime Check', () => {
  test('bootstrap closure: first-run -> persisted auth -> returning login', async ({ page }) => {
    const diagnostics: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (/ERR_(FAILED|CONNECTION_CLOSED)|net::ERR_/.test(text)) return;
      diagnostics.push(`[console.error] ${text}`);
    });
    page.on('pageerror', (err) => diagnostics.push(`[pageerror] ${err.message}`));
    await blockFonts(page);

    /* ── Preflight: canonical origin, gate in first-run branch ── */
    const response = await page.goto(`${ORIGIN}/`, { waitUntil: 'domcontentloaded' });
    expect(response?.status(), 'root document status').toBe(200);

    const gate = page.getByTestId('rune-login-gate');
    await expect(gate).toBeVisible({ timeout: 20000 });
    await expect(gate).toHaveAttribute('data-rune-mode', 'first_run');
    await expect(gate).toHaveAttribute('data-rune-gate-state', 'invitation');

    console.log('[preflight] url            =', page.url());
    console.log('[preflight] auth           =', JSON.stringify(await readAuth(page)));
    console.log('[preflight] session flags  =', JSON.stringify(await readSessionFlags(page)));
    console.log('[preflight] store          =', JSON.stringify(await page.evaluate((key) => {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { state?: Record<string, unknown>; version?: number };
      const st = parsed.state ?? {};
      return {
        version: parsed.version,
        userName: st.userName,
        auth: st.auth,
        nonEmptyArrays: Object.entries(st)
          .filter(([, v]) => Array.isArray(v) && (v as unknown[]).length > 0)
          .map(([k, v]) => `${k}=${(v as unknown[]).length}`),
      };
    }, STORAGE_KEY)));

    await page.screenshot({ path: 'docs/reports/evidence/rune-first-run-bootstrap/01-first-run.png' });

    /* ── Step 1-2: invitation validation succeeds ── */
    await submitInvitation(page, INVITE, 'cta');
    await expect(gate).toHaveAttribute('data-invitation-state', 'accepted', { timeout: 10000 });
    await expect(gate).toHaveAttribute('data-rune-gate-state', 'generated');
    await expect(page.locator('#rune-gate-feedback .rlg-error')).toHaveCount(0);
    await expect(page.locator('#rune-gate-feedback')).not.toContainText('邀請碼不正確');

    /* ── Step 3: Access String generated ── */
    const accessStringOutput = page.getByTestId('rune-access-string');
    await expect(accessStringOutput).toBeVisible();
    const issuedAccessString = (await accessStringOutput.innerText()).trim();
    console.log('[step3] issued Access String =', issuedAccessString);
    expect(issuedAccessString, 'length').toHaveLength(20);
    expect(issuedAccessString, 'ambiguity-safe charset').not.toMatch(/[0O1lI]/);

    await page.screenshot({ path: 'docs/reports/evidence/rune-first-run-bootstrap/02-access-string.png' });

    /* ── Step 4-5: Enter Rune -> establishRuneAccess ── */
    await page.getByTestId('rune-enter').click();
    await page.waitForURL(`${ORIGIN}/`, { timeout: 20000 });
    await expect(gate).toHaveCount(0, { timeout: 20000 });

    const postAuth = (await readAuth(page)) as {
      authEnabled?: boolean; username?: string; passwordHash?: string;
      accessString?: string; onboardingComplete?: boolean; legacyOnboarded?: boolean; isUnlocked?: boolean;
    };
    const expectedHash = await sha256Hex(page, issuedAccessString);
    console.log('[step4] auth           =', JSON.stringify(postAuth));
    console.log('[step4] expected hash  =', expectedHash);
    console.log('[step4] session flags  =', JSON.stringify(await readSessionFlags(page)));

    expect(postAuth.authEnabled).toBe(true);
    expect(postAuth.onboardingComplete).toBe(true);
    expect(postAuth.legacyOnboarded).toBe(false);
    expect(postAuth.accessString).toBe(issuedAccessString);
    expect(postAuth.passwordHash).toBe(expectedHash);
    expect(postAuth.isUnlocked).toBe(false); // persist.partialize always writes false
    expect(postAuth.username, 'username is a non-empty string').toBeTruthy();

    await page.screenshot({ path: 'docs/reports/evidence/rune-first-run-bootstrap/03-entered-rune.png' });

    /* ── Step 6a: plain reload in the same session stays unlocked ── */
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(gate).toHaveCount(0, { timeout: 20000 });
    console.log('[step6a] reload url =', page.url(), '| gate present =', (await gate.count()) > 0);

    /* ── Step 6b-7: new session (session flags cleared) -> returning branch ── */
    await page.evaluate(() => {
      sessionStorage.removeItem('lunartide_session');
      sessionStorage.removeItem('lunartide_auth_unlocked');
    });
    await page.reload({ waitUntil: 'domcontentloaded' });

    await expect(gate).toBeVisible({ timeout: 20000 });
    await expect(gate).toHaveAttribute('data-rune-mode', 'returning');
    await expect(gate).toHaveAttribute('data-rune-gate-state', 'returning');
    const returningInput = page.getByTestId('rune-access-input');
    await expect(returningInput).toBeVisible();

    const returningAuth = await readAuth(page);
    console.log('[step7] returning auth =', JSON.stringify(returningAuth));
    expect(returningAuth.passwordHash).toBe(expectedHash);
    expect(returningAuth.onboardingComplete).toBe(true);

    await page.screenshot({ path: 'docs/reports/evidence/rune-first-run-bootstrap/04-returning-branch.png' });

    /* ── Negative control: wrong Access String is rejected locally ── */
    const wrongValue = issuedAccessString.split('').reverse().join('');
    await returningInput.click();
    await returningInput.pressSequentially(wrongValue, { delay: 5 });
    await page.getByTestId('rune-enter').click();
    await expect(gate).toHaveAttribute('data-rune-gate-state', 'returning_invalid', { timeout: 10000 });
    console.log('[negative] wrong value rejected =', JSON.stringify((await page.locator('#rune-gate-feedback').innerText()).trim()));

    /* ── Step 8: returning login with the new Access String ── */
    await returningInput.click();
    await page.keyboard.press('Meta+A');
    await page.keyboard.press('Backspace');
    await returningInput.pressSequentially(issuedAccessString, { delay: 5 });
    await expect(returningInput).toHaveValue(issuedAccessString);
    await page.getByTestId('rune-enter').click();
    await page.waitForURL(`${ORIGIN}/`, { timeout: 20000 });
    await expect(gate).toHaveCount(0, { timeout: 20000 });

    const finalAuth = await readAuth(page);
    const finalFlags = await readSessionFlags(page);
    console.log('[step8] final url     =', page.url());
    console.log('[step8] session flags =', JSON.stringify(finalFlags));
    console.log('[step8] final auth    =', JSON.stringify(finalAuth));

    expect(finalAuth.accessString).toBe(issuedAccessString);
    expect(finalAuth.passwordHash).toBe(expectedHash);
    expect(finalFlags.lunartide_session).toBe('true');

    await page.screenshot({ path: 'docs/reports/evidence/rune-first-run-bootstrap/05-returning-success.png' });

    const fatal = diagnostics.filter((d) => /Rune couldn't open|ErrorBoundary|rune-login-gate/i.test(d));
    console.log('[diagnostics] total =', diagnostics.length, '| fatal =', fatal.length);
    for (const entry of diagnostics.slice(0, 20)) console.log('   ', entry);
    expect(fatal, 'no Rune gate error-boundary events').toHaveLength(0);
  });

  test('invitation also submits with the Enter key (real keystrokes)', async ({ page }) => {
    await blockFonts(page);
    await page.goto(`${ORIGIN}/login`, { waitUntil: 'domcontentloaded' });
    const gate = page.getByTestId('rune-login-gate');
    await expect(gate).toBeVisible({ timeout: 20000 });

    const input = page.getByTestId('rune-invitation-input');
    await input.click();
    await input.pressSequentially('lunaride  '.trim(), { delay: 10 }); // lowercase, must be normalized
    await input.press('Enter');
    await expect(gate).toHaveAttribute('data-invitation-state', 'accepted', { timeout: 10000 });
    await expect(gate).toHaveAttribute('data-rune-gate-state', 'generated');
    console.log('[enter-path] accepted, access string present =', await page.getByTestId('rune-access-string').isVisible());
  });
});
