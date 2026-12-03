import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const EVIDENCE = 'docs/reports/evidence/moon-gate-visual-p1b/acceptance';
const LEGACY_HASH = '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d';
const frames = [
  { name: '360x800', width: 360, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: '390x500', width: 390, height: 500 },
] as const;

async function seed(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript(({ hash, theme }) => {
    sessionStorage.clear();
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        theme,
        auth: { authEnabled: true, onboardingComplete: true, username: 'QA', passwordHash: hash, isUnlocked: false },
        memoryEntries: [], todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [],
        agentTools: [], chatContacts: [], providers: [], aiPrompting: { worldBookEntries: [] },
      },
      version: 3,
    }));
    document.documentElement.setAttribute('data-theme', theme);
  }, { hash: LEGACY_HASH, theme });
}

async function open(page: Page, frame: typeof frames[number], theme: 'light' | 'dark') {
  await page.setViewportSize({ width: frame.width, height: frame.height });
  await seed(page, theme);
  await page.goto('/login');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

for (const frame of frames) {
  test(`${frame.name} loads the accepted full-body asset and keeps the form usable`, async ({ page, browserName }) => {
    await open(page, frame, 'light');
    for (const theme of ['light', 'dark'] as const) {
      if (theme === 'dark') {
        await page.getByTestId('rune-login-theme-toggle').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      }
      const portrait = page.getByTestId('rune-login-portrait');
      const art = portrait.locator('.interactive-blur-reveal__art');
      const panel = page.locator('.rlg-panel');
      const frost = portrait.locator('.interactive-blur-reveal__static-frost');
      await expect(portrait).toHaveAttribute('data-hero-asset', 'fullbody-v1-clean');
      await expect(art).toHaveAttribute('src', /branding\/rune\/rune-login-hero-fullbody-v1-clean\.png$/);
      await expect.poll(() => art.evaluate((node) => [node.naturalWidth, node.naturalHeight])).toEqual([1104, 1616]);
      await expect(page.getByTestId('rune-access-input')).toBeEditable();
      await expect(page.getByTestId('rune-enter')).toBeVisible();
      await expect(page.getByTestId('guest-lounge-trigger')).toBeVisible();

      const geometry = await page.evaluate(() => {
        const rect = (selector: string) => document.querySelector<HTMLElement>(selector)!.getBoundingClientRect().toJSON();
        const frost = document.querySelector<HTMLElement>('.interactive-blur-reveal__static-frost')!;
        const art = document.querySelector<HTMLElement>('.interactive-blur-reveal__art')!;
        return {
          viewport: [innerWidth, innerHeight],
          doc: [document.documentElement.clientWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight],
          gateScroll: [document.querySelector('.rune-login-gate')!.clientHeight, document.querySelector('.rune-login-gate')!.scrollHeight],
          gate: rect('.rune-login-gate'),
          compositionDisplay: getComputedStyle(document.querySelector('.rlg-composition')!).display,
          portrait: rect('[data-testid="rune-login-portrait"]'), panel: rect('.rlg-panel'),
          artFit: getComputedStyle(art).objectFit,
          frostPointer: getComputedStyle(frost).pointerEvents,
          frostMask: getComputedStyle(frost).maskImage || getComputedStyle(frost).webkitMaskImage,
        };
      });
      expect(geometry.doc[1]).toBe(geometry.doc[0]);
      expect(geometry.artFit).toBe('contain');
      expect(geometry.frostPointer).toBe('none');
      expect(geometry.frostMask).toContain('radial-gradient');
      if (frame.width >= 900) {
        expect(geometry.compositionDisplay).toBe('grid');
        expect(geometry.portrait.right).toBeLessThanOrEqual(geometry.panel.left + 12);
        expect(geometry.portrait.top).toBeGreaterThanOrEqual(24);
        expect(geometry.portrait.bottom).toBeLessThanOrEqual(frame.height - 24);
      } else {
        expect(geometry.compositionDisplay).toBe('flex');
        expect(geometry.panel.top).toBeGreaterThan(geometry.portrait.top + 200);
      }
      if (frame.height === 500) {
        expect(geometry.gate.bottom).toBeGreaterThan(frame.height);
        await page.getByTestId('guest-lounge-trigger').scrollIntoViewIfNeeded();
        await expect(page.getByTestId('guest-lounge-trigger')).toBeInViewport();
      }

      await page.getByTestId('rune-access-input').fill('presentation-check');
      await expect(page.getByTestId('rune-access-input')).toHaveValue('presentation-check');
      await page.screenshot({ path: `${EVIDENCE}/${browserName}-${frame.name}-${theme}.png`, fullPage: true });
    }
  });
}

test('wide viewport with a 430px Rune shell uses the narrow composition', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, 'dark');
  await page.goto('/login');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await page.addStyleTag({ content: 'html,body,#root{width:430px!important;max-width:430px!important;margin-inline:auto!important}' });
  await expect(page.locator('.rlg-composition')).toHaveCSS('display', 'flex');
  expect(await page.evaluate(() => document.querySelector('.rune-login-gate')!.clientWidth)).toBe(430);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1440);
});

test('Reception entry opens its modal and does not unlock Rune', async ({ page }) => {
  await open(page, frames[1], 'dark');
  await page.getByTestId('guest-lounge-trigger').click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('reception-floating-panel')).toHaveJSProperty('open', true);
  await expect(page.getByTestId('moon-gate-reception')).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('lunartide_auth_unlocked'))).toBeNull();
});
