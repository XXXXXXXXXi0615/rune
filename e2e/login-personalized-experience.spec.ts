import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { completeEntryChallenge } from './helpers/entryChallenge';
import { decodePng } from './helpers/png';

/**
 * Rune Login — personalized identity & minimal glass.
 *
 * Covers the Owner phase: display-name login field (existing profile owner),
 * random but session-stable greeting, fixed (non-draggable) panel, light glass
 * with an accessible local plate, and the preserved auth / pet / wallpaper
 * contracts.
 */

const EVIDENCE = path.resolve('docs/reports/evidence/rune-login-personalized-experience');
mkdirSync(EVIDENCE, { recursive: true });

const LEGACY_HASH = '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d';

async function seedReturning(page: Page, theme: 'light' | 'dark' = 'dark', displayName = 'Shuri') {
  await page.addInitScript(({ hash, theme: t, name }) => {
    if (sessionStorage.getItem('__personal_seeded')) return;
    sessionStorage.setItem('__personal_seeded', '1');
    localStorage.clear();
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        theme: t,
        profile: { displayName: name, status: '', bio: '', avatarInitial: 'S', avatarColor: 'user' },
        auth: { authEnabled: true, onboardingComplete: true, username: 'QA', passwordHash: hash, isUnlocked: false },
      },
      version: 3,
    }));
  }, { hash: LEGACY_HASH, theme, name: displayName });
}

async function seedFresh(page: Page, theme: 'light' | 'dark' = 'dark') {
  await page.addInitScript(({ theme: t }) => {
    if (sessionStorage.getItem('__personal_seeded')) return;
    sessionStorage.setItem('__personal_seeded', '1');
    localStorage.clear();
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { theme: t }, version: 3 }));
  }, { theme });
}

async function openGate(page: Page, theme: 'light' | 'dark' = 'dark') {
  await page.goto('/login');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  if (await page.locator('html').getAttribute('data-theme') !== theme) {
    await page.getByTestId('rune-login-theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  }
}

async function setGateTheme(page: Page, theme: 'light' | 'dark') {
  if (await page.locator('html').getAttribute('data-theme') !== theme) {
    await page.getByTestId('rune-login-theme-toggle').click();
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await page.waitForTimeout(420);
}

async function ensureHome(page: Page) {
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('home-greeting')).toBeVisible();
}

async function lock(page: Page) {
  await page.evaluate(() => (window as unknown as { __store: { getState: () => { lockAuth: () => void } } }).__store.getState().lockAuth());
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
}

async function createFirstRun(page: Page, name: string) {
  const field = page.getByTestId('rune-name-input');
  if (name) await field.fill(name);
  const secret = (await page.getByTestId('rune-access-key').innerText()).match(/RUNE-[0-9A-Z-]+/)?.[0];
  expect(secret).toBeTruthy();
  await page.getByTestId('rune-create').click();
  await completeEntryChallenge(page);
  await ensureHome(page);
  return secret!;
}

async function loginReturning(page: Page, accessKey: string, name?: string) {
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  if (name !== undefined) await page.getByTestId('rune-name-input').fill(name);
  await page.getByTestId('rune-access-input').fill(accessKey);
  await page.getByTestId('rune-enter').click();
  await completeEntryChallenge(page);
  await ensureHome(page);
}

async function greetingText(page: Page) {
  return (await page.getByTestId('home-greeting').innerText()).trim();
}

/* ── Contrast: hide the panel copy, keep the local plate, sample pixels. ── */
function srgb(v: number) { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }
function luminance(r: number, g: number, b: number) { return 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b); }
function ratio(a: number, b: number) { return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }
function parseColor(css: string): [number, number, number] {
  if (css.startsWith('#')) {
    const hex = css.slice(1);
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  }
  const m = css.match(/[\d.]+/g)!.map(Number);
  return [m[0], m[1], m[2]];
}

async function textContrast(page: Page, selector: string) {
  const box = (await page.locator(selector).first().boundingBox())!;
  // Transparent ink keeps layout and the plate intact while removing text pixels
  // (WebKit drops nested translucent layers from element screenshots).
  await page.evaluate((sel) => {
    const node = document.querySelector<HTMLElement>(sel)!;
    node.dataset.contrastColor = node.style.color;
    node.style.setProperty('color', 'transparent', 'important');
  }, selector);
  const shot = await page.screenshot();
  await page.evaluate((sel) => {
    const node = document.querySelector<HTMLElement>(sel)!;
    node.style.removeProperty('color');
    if (node.dataset.contrastColor) node.style.color = node.dataset.contrastColor;
    delete node.dataset.contrastColor;
  }, selector);
  const color = await page.locator(selector).first().evaluate((n) => getComputedStyle(n).color);
  const img = decodePng(shot);
  let min = 1;
  let max = 0;
  const x0 = Math.max(1, Math.floor(box.x));
  const x1 = Math.min(img.width - 2, Math.ceil(box.x + box.width));
  const y0 = Math.max(1, Math.floor(box.y));
  const y1 = Math.min(img.height - 2, Math.ceil(box.y + box.height));
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const i = (y * img.width + x) * img.channels;
      const l = luminance(img.data[i], img.data[i + 1], img.data[i + 2]);
      if (l < min) min = l;
      if (l > max) max = l;
    }
  }
  const ink = luminance(...parseColor(color));
  return Math.min(ratio(ink, min), ratio(ink, max));
}

test('A · returning field is prefilled, above the Access Key, and no drag surface exists', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedReturning(page, 'dark', 'Shuri');
  await openGate(page);

  const name = page.getByTestId('rune-name-input');
  await expect(name).toHaveValue('Shuri');
  await expect(name).toHaveAttribute('maxlength', '24');
  await expect(name).toHaveAttribute('placeholder', '希望 Rune 怎麼稱呼你？');
  await expect(page.locator('label[for="rune-name-input"]')).toContainText('你的名字');
  const nameBox = (await name.boundingBox())!;
  const keyBox = (await page.getByTestId('rune-access-input').boundingBox())!;
  expect(nameBox.y + nameBox.height).toBeLessThan(keyBox.y);

  await expect(page.getByTestId('rune-login-drag-controls')).toHaveCount(0);
  await expect(page.getByTestId('rune-login-drag-handle')).toHaveCount(0);
  await expect(page.getByTestId('rune-login-drag-reset')).toHaveCount(0);
  await expect(page.locator('.rlg-panel')).not.toHaveAttribute('data-drag-enabled', /.+/);
  await expect(page.getByTestId('login-greeting')).not.toHaveText(/Welcome back|Master/);
});

test('B · a wrong Access Key never writes the name', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedReturning(page, 'dark', 'Shuri');
  await openGate(page);
  await page.getByTestId('rune-name-input').fill('小月');
  await page.getByTestId('rune-access-input').fill('RUNE-WRONG-WRONG-WRONG-WRONG');
  await page.getByTestId('rune-enter').click();
  await completeEntryChallenge(page);
  await expect(page.getByRole('alert')).toContainText(/Access Key 不正確|舊版憑證不正確/);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.profile?.displayName);
  expect(stored).toBe('Shuri');
  await expect(page.getByTestId('home-greeting')).toHaveCount(0);
});

test('C · first run writes the name only after creation and greets on Home', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedFresh(page);
  await openGate(page);
  await expect(page.getByTestId('rune-name-input')).toHaveValue('');
  const secret = await createFirstRun(page, '小月');

  // The identity commit resolves just after Home mounts; the greeting and the
  // persisted profile converge on the chosen name.
  await expect(page.getByTestId('home-greeting')).toContainText('小月', { timeout: 8_000 });
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.profile?.displayName)).toBe('小月');

  await lock(page);
  await expect(page.getByTestId('rune-name-input')).toHaveValue('小月');
  const accessValue = await page.getByTestId('rune-access-input').inputValue();
  expect(accessValue).toBe('');

  // The generated secret is never persisted.
  expect(await page.evaluate((s) => (localStorage.getItem('lunartide_data') || '').includes(s), secret)).toBe(false);
});

test('D · greeting stays stable in-session and differs on the next login', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedFresh(page);
  await openGate(page);
  const secret = await createFirstRun(page, 'Shuri');
  await expect(page.getByTestId('home-greeting')).toContainText('Shuri', { timeout: 8_000 });
  const first = await greetingText(page);
  await page.screenshot({ path: path.join(EVIDENCE, `D-home-dark-${test.info().project.name}.png`) });

  await page.evaluate(() => (window as unknown as { __store: { getState: () => { setTheme: (t: string) => void } } }).__store.getState().setTheme('light'));
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.waitForTimeout(1200);
  expect(await greetingText(page)).toBe(first);
  await page.screenshot({ path: path.join(EVIDENCE, `D-home-light-${test.info().project.name}.png`) });
  await page.evaluate(() => (window as unknown as { __store: { getState: () => { setTheme: (t: string) => void } } }).__store.getState().setTheme('dark'));
  await page.waitForTimeout(600);
  expect(await greetingText(page)).toBe(first);

  // In-app route change (no reload): Home unmounts and remounts, the phrase holds.
  await page.getByRole('button', { name: '與 Rune 對話' }).click();
  await expect(page).toHaveURL(/\/chat$/, { timeout: 10_000 });
  await page.goBack();
  await expect(page).toHaveURL(/\/$/, { timeout: 10_000 });
  await expect(page.getByTestId('home-greeting')).toBeVisible();
  expect(await greetingText(page)).toBe(first);

  await lock(page);
  const gatePhrase = (await page.getByTestId('login-greeting').innerText()).trim();
  expect(gatePhrase).not.toBe(first);
  await loginReturning(page, secret);
  await expect.poll(() => greetingText(page), { timeout: 8_000 }).toBe(gatePhrase);
});

test('E · an empty name yields a generic greeting without the legacy seed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedFresh(page);
  await openGate(page);
  await expect(page.getByTestId('rune-name-input')).toHaveValue('');
  await createFirstRun(page, '');
  const text = await greetingText(page);
  expect(text).not.toContain('shuri');
  expect(text).not.toContain('Shuri');
  expect(text).not.toContain('，');
  expect(text.endsWith('。')).toBe(true);
});

test('F · the panel is fixed, the glass is minimal and text contrast passes', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedReturning(page, 'dark', 'Shuri');
  await openGate(page, 'dark');
  for (const [w, h] of [[1440, 900], [390, 844]] as const) {
    for (const theme of ['light', 'dark'] as const) {
      await page.setViewportSize({ width: w, height: h });
      await setGateTheme(page, theme);
      await page.evaluate(() => {
        document.querySelector<HTMLElement>('.rune-login-gate')?.scrollTo(0, 0);
        window.scrollTo(0, 0);
      });
      const panel = page.locator('.rlg-panel');
      const box = (await panel.boundingBox())!;

      // Pointer drag from the wordmark area must not move the panel.
      await page.mouse.move(box.x + box.width / 2, box.y + 12);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 - 90, box.y + 90, { steps: 6 });
      await page.mouse.up();
      const after = (await panel.boundingBox())!;
      expect(Math.abs(after.x - box.x)).toBeLessThan(1);
      expect(Math.abs(after.y - box.y)).toBeLessThan(1);

      if (w >= 900) {
        expect(box.x).toBeGreaterThan(w / 2);
        expect(Math.abs((box.y + box.height / 2) - h / 2)).toBeLessThan(60);
      } else {
        expect(box.y).toBeGreaterThan(h * 0.45);
      }

      const style = await panel.evaluate((node) => {
        const s = getComputedStyle(node);
        const plate = node.querySelector<HTMLElement>('.rlg-entry-underlay');
        return {
          bg: s.backgroundColor,
          blur: s.backdropFilter,
          border: s.borderTopWidth,
          plate: plate ? getComputedStyle(plate).backgroundColor : null,
        };
      });
      expect(style.bg).toMatch(/rgba?\(.*0\.1\)$/);
      expect(style.blur).toContain('blur(14px)');
      expect(Number.parseFloat(style.border)).toBeLessThanOrEqual(1);
      expect(style.plate).toBeTruthy();

      for (const sel of ['[data-testid="login-greeting"]', '.rlg-returning-support', '.rlg-name-field > span', 'label[for="rune-access-input"] > span']) {
        const value = await textContrast(page, sel);
        expect(value, `${theme} ${w} ${sel}`).toBeGreaterThanOrEqual(4.5);
      }
      await page.screenshot({ path: path.join(EVIDENCE, `F-${w}-${theme}-${testInfo.project.name}.png`) });
    }
  }
});

test('G · reduced-transparency and forced-colors keep an opaque fallback', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedReturning(page, 'dark', 'Shuri');
  await openGate(page);

  await page.emulateMedia({ forcedColors: 'active' });
  const forcedBg = await page.locator('.rlg-panel').evaluate((n) => getComputedStyle(n).backgroundColor);
  expect(['rgb(255, 255, 255)', 'rgb(30, 30, 30)']).toContain(forcedBg);
  await page.emulateMedia({ forcedColors: 'none' });

  const transition = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="login-wallpaper-light"]')!).transitionDuration);
  expect(transition).toBe('0.35s');
  await expect(page.getByTestId('login-wallpaper-light')).toHaveCount(1);
});

test('H · responsive matrix, wallpaper and preserved pet / lounge / visibility controls', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await seedReturning(page, 'dark', 'Shuri');
  await openGate(page, 'dark');
  for (const [w, h] of [[320, 720], [360, 800], [390, 844], [430, 932], [1440, 900]] as const) {
    for (const theme of ['light', 'dark'] as const) {
      await page.setViewportSize({ width: w, height: h });
      await setGateTheme(page, theme);
      const panel = page.locator('.rlg-panel');
      const box = (await panel.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(w + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      await expect(page.getByTestId('rune-name-input')).toBeVisible();
      await expect(page.getByTestId('rune-name-input')).toHaveCSS('height', '50px');
      const cta = page.getByTestId('rune-enter');
      await cta.scrollIntoViewIfNeeded();
      await expect(cta).toBeInViewport();
      await page.screenshot({ path: path.join(EVIDENCE, `H-${w}-${theme}-${testInfo.project.name}.png`) });
    }
  }

  // Preserved surfaces on a normal frame.
  await page.setViewportSize({ width: 390, height: 844 });
  await setGateTheme(page, 'dark');
  await page.getByTestId('rune-access-visibility').click();
  await expect(page.getByTestId('rune-access-input')).toHaveAttribute('type', 'text');
  await page.getByTestId('guest-lounge-trigger').click();
  await expect(page.getByTestId('login-message-board')).toBeVisible();
  await page.getByRole('button', { name: '關閉留言板' }).click();
  await expect(page.getByTestId('login-message-board')).toHaveCount(0);
  const hit = (await page.getByTestId('login-pet-hit').boundingBox())!;
  await page.mouse.click(hit.x + hit.width / 2, hit.y + hit.height / 2, { button: 'right' });
  await expect(page.getByTestId('login-pet-menu')).toBeVisible();
  await page.getByTestId('login-pet-action-yawn').click();
  await expect(page.getByTestId('login-pet-video-action')).toHaveAttribute('data-clip', 'yawn');

  expect(errors).toEqual([]);
});

test('I · no new storage key and no Access Key in evidence data', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedReturning(page, 'dark', 'Shuri');
  await openGate(page);
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys.filter((key) => /greeting|display-name|personal|welcome/i.test(key))).toEqual([]);
  const access = await page.evaluate(() => (localStorage.getItem('lunartide_data') || '').match(/RUNE-[0-9A-Z]{5}-/g) ?? []);
  expect(access).toEqual([]);
});
