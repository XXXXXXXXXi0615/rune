import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import path from 'node:path';
import { completeEntryChallenge } from './helpers/entryChallenge';

test.beforeEach(async ({ page }) => {
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' }));
});

const EVIDENCE_DIR = path.resolve('docs/reports/evidence/rune-login-final-runtime');
const ACCESS_STRING = 'moon1234';
const ACCESS_HASH = '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d';
const UPDATE_SEEN = '2026.06.15';

async function collectRuntimeFailures(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    (window as Window & { __runeFinalUnhandled?: string[] }).__runeFinalUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as Window & { __runeFinalUnhandled?: string[] }).__runeFinalUnhandled?.push(String(event.reason));
    });
  });
  return {
    consoleErrors,
    pageErrors,
    unhandled: () => page.evaluate(() => (
      window as Window & { __runeFinalUnhandled?: string[] }
    ).__runeFinalUnhandled ?? []),
  };
}

async function seedFresh(page: Page) {
  await page.addInitScript((seen) => {
    if (sessionStorage.getItem('__runeFinalFreshSeeded')) return;
    sessionStorage.setItem('__runeFinalFreshSeeded', '1');
    sessionStorage.removeItem('lunartide_auth_unlocked');
    sessionStorage.removeItem('lunartide_session');
    localStorage.removeItem('lunartide_data');
    localStorage.setItem('lunartide_update_seen_version_v1', seen);
  }, UPDATE_SEEN);
}

async function seedReturning(page: Page) {
  await page.addInitScript(({ hash, seen, accessString }) => {
    if (sessionStorage.getItem('__runeFinalReturningSeeded')) return;
    sessionStorage.setItem('__runeFinalReturningSeeded', '1');
    sessionStorage.removeItem('lunartide_auth_unlocked');
    sessionStorage.removeItem('lunartide_session');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: {
          authEnabled: true,
          onboardingComplete: true,
          username: 'QA',
          passwordHash: hash,
          accessString,
          isUnlocked: false,
        },
        todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [],
        agentTools: [], chatContacts: [], providers: [], aiPrompting: { worldBookEntries: [] },
      },
      version: 3,
    }));
    localStorage.setItem('lunartide_update_seen_version_v1', seen);
  }, { hash: ACCESS_HASH, seen: UPDATE_SEEN, accessString: ACCESS_STRING });
}

async function openGate(page: Page, url = '/login') {
  await page.goto(url);
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
}

async function ensureTheme(page: Page, theme: 'light' | 'dark') {
  if (await page.locator('html').getAttribute('data-theme') !== theme) {
    await page.getByTestId('rune-login-theme-toggle').click();
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

async function grantClipboard(context: BrowserContext) {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: 'http://127.0.0.1:5173',
  });
}

async function assertSingleScrollerAndSafeGeometry(page: Page, frame: { width: number; height: number }) {
  const metrics = await page.evaluate(() => {
    const gate = document.querySelector<HTMLElement>('.rune-login-gate')!;
    const card = document.querySelector<HTMLElement>('.rlg-panel')!.getBoundingClientRect();
    const toggle = document.querySelector<HTMLElement>('[data-testid="rune-login-theme-toggle"]')!.getBoundingClientRect();
    const input = document.querySelector<HTMLInputElement>('.rlg-field input')!.getBoundingClientRect();
    const cta = document.querySelector<HTMLButtonElement>('.rlg-cta')!.getBoundingClientRect();
    const documentScroller = document.scrollingElement!;
    return {
      horizontalOverflow: document.documentElement.scrollWidth - innerWidth,
      documentOverflow: documentScroller.scrollHeight - documentScroller.clientHeight,
      gateOverflow: gate.scrollHeight - gate.clientHeight,
      windowScrollY: scrollY,
      card: { top: card.top, right: card.right, bottom: card.bottom, left: card.left },
      toggle: { top: toggle.top, right: toggle.right, bottom: toggle.bottom, left: toggle.left },
      input: { top: input.top, right: input.right, bottom: input.bottom, left: input.left },
      cta: { top: cta.top, right: cta.right, bottom: cta.bottom, left: cta.left },
    };
  });

  expect(metrics.horizontalOverflow).toBeLessThanOrEqual(1);
  expect(metrics.documentOverflow > 1 && metrics.gateOverflow > 1).toBe(false);
  expect(metrics.card.left).toBeGreaterThanOrEqual(8);
  expect(metrics.card.right).toBeLessThanOrEqual(frame.width - 8);
  expect(metrics.card.top).toBeGreaterThanOrEqual(0);
  expect(metrics.card.bottom).toBeLessThanOrEqual(frame.height - 8);
  expect(metrics.toggle.top).toBeGreaterThanOrEqual(8);
  expect(metrics.toggle.left).toBeGreaterThanOrEqual(8);
  expect(metrics.toggle.right).toBeLessThanOrEqual(frame.width - 8);
  expect(metrics.input.bottom).toBeLessThanOrEqual(frame.height - 8);
  expect(metrics.cta.bottom).toBeLessThanOrEqual(frame.height - 8);
  expect(metrics.windowScrollY).toBeLessThanOrEqual(1);
}

test('A/B/C. first-run issuance survives reload and becomes Returning flow', async ({ page }) => {
  const failures = await collectRuntimeFailures(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seedFresh(page);
  await openGate(page, '/');
  await ensureTheme(page, 'dark');

  await expect(page.getByTestId('rune-login-gate')).toHaveAttribute('data-rune-mode', 'first_run');
  await expect(page.getByTestId('rune-invitation-input')).toHaveCount(0);
  await expect(page.getByTestId('rune-access-key')).toBeVisible();
  await page.screenshot({ path: path.join(EVIDENCE_DIR, 'A-first-run-390x844-dark.png'), fullPage: true });

  const readKey = () => page.getByTestId('rune-access-key').innerText().then((value) => value.trim());
  const firstKey = await readKey();
  await page.getByTestId('rune-copy').click();
  await expect(page.getByTestId('rune-copy')).toContainText('已複製');
  await page.getByTestId('rune-regenerate').click();
  await expect.poll(readKey).not.toBe(firstKey);
  const accessKey = await readKey();
  await page.screenshot({ path: path.join(EVIDENCE_DIR, 'B-first-run-success-390x844-dark.png'), fullPage: true });

  await page.getByTestId('rune-create').click();
  await completeEntryChallenge(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  const persisted = await page.evaluate(() => {
    const parsed = JSON.parse(localStorage.getItem('lunartide_data') ?? '{}');
    return parsed?.state?.auth;
  });
  expect(persisted.onboardingComplete).toBe(true);
  expect(persisted.accessString).toBe('');
  expect(JSON.stringify(persisted)).not.toContain(accessKey);

  await page.evaluate(() => {
    sessionStorage.removeItem('lunartide_auth_unlocked');
    sessionStorage.removeItem('lunartide_session');
  });
  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  await expect(page.getByTestId('rune-login-gate')).toHaveAttribute('data-rune-mode', 'returning');
  await expect(page.getByTestId('rune-invitation-input')).toHaveCount(0);
  await expect(page.getByTestId('rune-access-input')).toBeVisible();
  await page.getByTestId('rune-access-input').evaluate((node) => (node as HTMLInputElement).blur());
  await page.screenshot({ path: path.join(EVIDENCE_DIR, 'C-returning-idle-390x844-dark.png'), fullPage: true });

  /* Negative control: a wrong key is rejected without leaving the gate. */
  await page.getByTestId('rune-access-input').fill('RUNE-WRONG-WRONG-WRONG-WRONG');
  await page.getByTestId('rune-enter').click();
  await completeEntryChallenge(page);
  await expect(page.getByTestId('rune-login-gate')).toHaveAttribute('data-rune-gate-state', 'returning_invalid');

  /* Positive: the committed PBKDF2 Access Key unlocks through the canonical seam. */
  await page.getByTestId('rune-access-input').fill(accessKey);
  await page.getByTestId('rune-enter').click();
  await completeEntryChallenge(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL(/\/$/);

  expect(failures.consoleErrors).toEqual([]);
  expect(failures.pageErrors).toEqual([]);
  expect(await failures.unhandled()).toEqual([]);
});

test('Returning accepts an OS clipboard paste', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright WebKit does not expose clipboard-write permission.');
  await page.setViewportSize({ width: 390, height: 844 });
  await grantClipboard(context);
  await seedReturning(page);
  await openGate(page);

  const input = page.getByTestId('rune-access-input');
  await page.evaluate((value) => navigator.clipboard.writeText(value), ACCESS_STRING);
  await input.focus();
  await input.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  await expect(input).toHaveValue(ACCESS_STRING);
  await expect(page.getByTestId('rune-enter')).toBeEnabled();
});

test('D/F. Returning supports show/hide, keyboard Enter, and deterministic verifying', async ({ page }) => {
  const failures = await collectRuntimeFailures(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seedReturning(page);
  await openGate(page);
  await ensureTheme(page, 'dark');

  const gate = page.getByTestId('rune-login-gate');
  const input = page.getByTestId('rune-access-input');
  const enter = page.getByTestId('rune-enter');
  const visibility = page.getByTestId('rune-access-visibility');

  await expect(input).toHaveAttribute('type', 'password');
  await expect(enter).toBeDisabled();
  await input.focus();
  await page.screenshot({ path: path.join(EVIDENCE_DIR, 'D-returning-focused-390x844-dark.png'), fullPage: true });

  await visibility.click();
  await expect(input).toHaveAttribute('type', 'text');
  await expect(visibility).toHaveAttribute('aria-pressed', 'true');
  await visibility.click();
  await expect(input).toHaveAttribute('type', 'password');

  await input.fill(ACCESS_STRING);
  await expect(input).toHaveValue(ACCESS_STRING);
  await expect(enter).toBeEnabled();

  await input.press('Enter');
  await completeEntryChallenge(page);
  await expect(gate).toHaveAttribute('data-rune-gate-state', 'verifying');
  // One in-page pass: force duplicate submissions and re-read the state, so the
  // duplicate-submit guard is proven without spending extra round trips inside the
  // fixed verifying hold.
  const verifying = await page.evaluate(() => {
    const stateBefore = document.querySelector('[data-testid="rune-login-gate"]')?.getAttribute('data-rune-gate-state');
    const form = document.querySelector('.rlg-form') as HTMLFormElement | null;
    form?.requestSubmit();
    form?.requestSubmit();
    return {
      stateBefore,
      stateAfter: document.querySelector('[data-testid="rune-login-gate"]')?.getAttribute('data-rune-gate-state'),
      inputDisabled: (document.querySelector('[data-testid="rune-access-input"]') as HTMLInputElement | null)?.disabled,
      buttonDisabled: (document.querySelector('[data-testid="rune-enter"]') as HTMLButtonElement | null)?.disabled,
      visibilityDisabled: (document.querySelector('[data-testid="rune-access-visibility"]') as HTMLButtonElement | null)?.disabled,
      buttonText: document.querySelector('[data-testid="rune-enter"]')?.textContent?.trim(),
    };
  });
  expect(verifying).toEqual({
    stateBefore: 'verifying',
    stateAfter: 'verifying',
    inputDisabled: true,
    buttonDisabled: true,
    visibilityDisabled: true,
    buttonText: 'Verifying…',
  });
  await page.screenshot({ path: path.join(EVIDENCE_DIR, 'F-verifying-390x844-dark.png'), fullPage: true });

  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL(/\/$/);
  expect(failures.consoleErrors).toEqual([]);
  expect(failures.pageErrors).toEqual([]);
  expect(await failures.unhandled()).toEqual([]);
});

test('E. invalid Access String is muted and does not move the card or CTA', async ({ page }) => {
  const failures = await collectRuntimeFailures(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seedReturning(page);
  await openGate(page);
  await ensureTheme(page, 'dark');

  const card = page.locator('.rlg-panel');
  const input = page.getByTestId('rune-access-input');
  const enter = page.getByTestId('rune-enter');
  const beforeCard = await card.boundingBox();
  const beforeCta = await enter.boundingBox();

  await input.fill('WRONG-ACCESS');
  await input.press('Enter');
  await completeEntryChallenge(page);
  await expect(page.getByTestId('rune-login-gate')).toHaveAttribute('data-rune-gate-state', 'returning_invalid');
  const error = page.getByRole('alert');
  await expect(error).toContainText('Access Key 不正確');
  await expect(input).toBeFocused();
  /* Phase 1.2 §5: the muted cold-rose token (`--rlg-danger`, dark) softened from
     #d58b92 to #d997a6. The assertion still pins an exact muted rose — the
     property under test (muted, not saturated) is unchanged. */
  await expect(error).toHaveCSS('color', 'rgb(217, 151, 166)');

  const invalidCard = await card.boundingBox();
  const invalidCta = await enter.boundingBox();
  expect(Math.abs(invalidCard!.height - beforeCard!.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(invalidCta!.y - beforeCta!.y)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: path.join(EVIDENCE_DIR, 'E-invalid-access-390x844-dark.png'), fullPage: true });

  await input.fill('NEXT-VALUE');
  await expect(page.getByRole('alert')).toHaveCount(0);
  const clearedCard = await card.boundingBox();
  const clearedCta = await enter.boundingBox();
  expect(Math.abs(clearedCard!.height - beforeCard!.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(clearedCta!.y - beforeCta!.y)).toBeLessThanOrEqual(1);
  expect(failures.consoleErrors).toEqual([]);
  expect(failures.pageErrors).toEqual([]);
  expect(await failures.unhandled()).toEqual([]);
});

for (const frame of [{ width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
  test(`${frame.width}×${frame.height} uses one safe scroller and keeps the full card usable`, async ({ page }) => {
    await page.setViewportSize(frame);
    await seedReturning(page);
    await openGate(page);
    await assertSingleScrollerAndSafeGeometry(page, frame);
    if (frame.width !== 390) {
      await page.screenshot({
        path: path.join(EVIDENCE_DIR, `responsive-returning-${frame.width}x${frame.height}.png`),
        fullPage: true,
      });
    }
  });
}

for (const frame of [{ width: 390, height: 500 }, { width: 430, height: 560 }]) {
  test(`${frame.width}px keyboard-equivalent visual viewport keeps input and CTA immediately reachable`, async ({ page }) => {
    await page.setViewportSize({ width: frame.width, height: frame.height === 500 ? 844 : 932 });
    await seedReturning(page);
    await openGate(page);
    const input = page.getByTestId('rune-access-input');
    await input.focus();
    await page.setViewportSize(frame);
    await expect(input).toBeFocused();
    await assertSingleScrollerAndSafeGeometry(page, frame);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, `keyboard-equivalent-${frame.width}x${frame.height}.png`),
      fullPage: true,
    });
  });
}
