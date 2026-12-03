import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

const EVIDENCE_DIR = path.resolve('docs/reports/evidence/rune-login-portrait-closure');
const LEGACY_PASSWORD_HASH = '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d';

const frames = [
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '1440x900', width: 1440, height: 900 },
] as const;

async function collectRuntimeFailures(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    (window as Window & { __runeUnhandled?: string[] }).__runeUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as Window & { __runeUnhandled?: string[] }).__runeUnhandled?.push(String(event.reason));
    });
  });
  return {
    consoleErrors,
    pageErrors,
    unhandled: () => page.evaluate(() => (window as Window & { __runeUnhandled?: string[] }).__runeUnhandled ?? []),
  };
}

async function seedFresh(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.clear();
    localStorage.removeItem('lunartide_data');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
}

async function seedReturning(page: Page) {
  await page.addInitScript((hash) => {
    sessionStorage.clear();
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: true, onboardingComplete: true, username: 'QA', passwordHash: hash, isUnlocked: false },
        todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [],
      },
      version: 1,
    }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, LEGACY_PASSWORD_HASH);
}

async function openGate(page: Page) {
  await page.goto('/login');
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  await expect(page.getByTestId('rune-wordmark')).toHaveAttribute('src', /branding\/rune\/rune-wordmark\.svg$/);
}

async function ensureTheme(page: Page, theme: 'light' | 'dark') {
  if (await page.locator('html').getAttribute('data-theme') !== theme) {
    await page.getByTestId('rune-login-theme-toggle').click();
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

async function assertProductionGeometry(page: Page, frame: typeof frames[number]) {
  const portrait = page.getByTestId('rune-login-portrait');
  const panel = page.locator('.rlg-panel');
  const toggle = page.getByTestId('rune-login-theme-toggle');
  const cta = panel.locator('.rlg-cta').first();
  const input = panel.locator('input');
  const [portraitBox, panelBox, toggleBox, ctaBox] = await Promise.all([
    portrait.boundingBox(),
    panel.boundingBox(),
    toggle.boundingBox(),
    cta.boundingBox(),
  ]);
  const inputBox = (await input.count()) > 0 ? await input.first().boundingBox() : null;
  expect(portraitBox).not.toBeNull();
  expect(panelBox).not.toBeNull();
  expect(toggleBox).not.toBeNull();
  expect(ctaBox).not.toBeNull();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  expect(panelBox!.x).toBeGreaterThanOrEqual(8);
  expect(panelBox!.x + panelBox!.width).toBeLessThanOrEqual(frame.width);
  expect(panelBox!.bottom ?? panelBox!.y + panelBox!.height).toBeLessThanOrEqual(frame.height - 8);
  expect(toggleBox!.x).toBeGreaterThanOrEqual(8);
  expect(toggleBox!.x + toggleBox!.width).toBeLessThanOrEqual(frame.width - 8);
  expect(toggleBox!.y).toBeGreaterThanOrEqual(8);
  expect(ctaBox!.height).toBeGreaterThanOrEqual(44);
  if (inputBox) expect(inputBox.height).toBeGreaterThanOrEqual(44);

  const portraitCenter = portraitBox!.x + portraitBox!.width / 2;
  const panelCenter = panelBox!.x + panelBox!.width / 2;
  if (frame.width >= 900) {
    expect(portraitBox!.x + portraitBox!.width).toBeLessThanOrEqual(panelBox!.x + 12);
    expect(panelBox!.x).toBeGreaterThan(portraitCenter);
  } else {
    expect(Math.abs(portraitCenter - panelCenter)).toBeLessThanOrEqual(2);
    expect(panelBox!.y).toBeGreaterThan(portraitBox!.y + portraitBox!.height * .45);
    expect(panelBox!.y).toBeLessThan(portraitBox!.y + portraitBox!.height);
  }

  const assetTruth = await portrait.evaluate((node) => {
    const active = node.querySelector<HTMLImageElement>('.interactive-blur-reveal__art')!;
    return {
      active: [active.naturalWidth, active.naturalHeight],
      fit: getComputedStyle(active).objectFit,
      canvasCount: node.querySelectorAll('canvas.interactive-blur-reveal__canvas').length,
    };
  });
  expect(assetTruth).toEqual({ active: [1104, 1616], fit: 'contain', canvasCount: 1 });

  if (frame.width <= 430) {
    expect(Math.abs(panelBox!.width - Math.min(frame.width - 32, 390))).toBeLessThanOrEqual(1);
    expect(panelBox!.y).toBeGreaterThan(portraitBox!.y + portraitBox!.height * .72);
  }
}

for (const frame of frames) {
  for (const theme of ['light', 'dark'] as const) {
  test(`${frame.name} ${theme} first-run and returning production renders`, async ({ page }) => {
    const failures = await collectRuntimeFailures(page);
    await page.setViewportSize({ width: frame.width, height: frame.height });
    await seedFresh(page);
    await openGate(page);
    await ensureTheme(page, theme);
    await expect(page.getByTestId('rune-login-portrait')).toHaveAttribute('data-portrait-state', 'neutral');
    await assertProductionGeometry(page, frame);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, `${frame.name}-${theme}-first-run.png`), fullPage: true });

    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await seedReturning(page);
    await page.reload();
    await expect(page.locator('#pre-splash')).toHaveCount(0);
    await ensureTheme(page, theme);
    await expect(page.getByTestId('rune-login-gate')).toHaveAttribute('data-rune-mode', 'returning');
    await expect(page.getByTestId('rune-access-input')).toBeVisible();
    await expect(page.getByTestId('rune-invitation-input')).toHaveCount(0);
    await assertProductionGeometry(page, frame);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, `${frame.name}-${theme}-returning.png`), fullPage: true });

    expect(failures.consoleErrors).toEqual([]);
    expect(failures.pageErrors).toEqual([]);
    expect(await failures.unhandled()).toEqual([]);
  });
  }
}

test('copying the Access Key switches neutral to soft artwork and keeps the CTA reachable', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedFresh(page);
  await openGate(page);
  const portrait = page.getByTestId('rune-login-portrait');
  await expect(portrait).toHaveAttribute('data-portrait-state', 'neutral');

  // keyboard reachability of the copy control + visible focus treatment.
  // Playwright WebKit follows Safari's default tab order (text fields only), so
  // there the control is focused directly before the same focus-ring assertions.
  const copy = page.getByTestId('rune-copy');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  if (browserName === 'chromium') {
    for (let step = 0; step < 6 && !(await copy.evaluate((node) => node === document.activeElement)); step += 1) {
      await page.keyboard.press('Tab');
    }
  } else {
    await copy.evaluate((node) => (node as HTMLButtonElement).focus());
  }
  await expect(copy).toBeFocused();
  const focusStyle = await copy.evaluate((node) => {
    const style = getComputedStyle(node);
    return { outlineWidth: style.outlineWidth, outlineStyle: style.outlineStyle, boxShadow: style.boxShadow };
  });
  expect(focusStyle.outlineWidth).toBe('1px');
  expect(focusStyle.outlineStyle).toBe('solid');
  expect(focusStyle.boxShadow).not.toBe('none');
  await copy.click();

  await expect(portrait).toHaveAttribute('data-portrait-state', 'soft');
  const readTransition = () => portrait.evaluate((node) => {
    const active = node.querySelector<HTMLImageElement>('.interactive-blur-reveal__art')!;
    const reveal = node.querySelector<HTMLElement>('[data-testid="interactive-blur-reveal"]')!;
    return {
      source: active.getAttribute('src'),
      dimensions: [active.naturalWidth, active.naturalHeight],
      runtime: reveal.dataset.runtimeState,
    };
  });
  await expect.poll(readTransition).toEqual({
    source: '/branding/rune/rune-login-hero-fullbody-v1-clean.png',
    dimensions: [1104, 1616],
    runtime: 'webgl',
  });
  const transition = await readTransition();
  expect(transition).toEqual({
    source: '/branding/rune/rune-login-hero-fullbody-v1-clean.png',
    dimensions: [1104, 1616],
    runtime: 'webgl',
  });
  await page.screenshot({ path: path.join(EVIDENCE_DIR, '390x844-dark-first-run-soft.png'), fullPage: true });

  await page.setViewportSize({ width: 390, height: 500 });
  const create = page.getByTestId('rune-create');
  await create.scrollIntoViewIfNeeded();
  const createBox = await create.boundingBox();
  expect(createBox).not.toBeNull();
  expect(createBox!.y + createBox!.height).toBeLessThanOrEqual(500);
});
