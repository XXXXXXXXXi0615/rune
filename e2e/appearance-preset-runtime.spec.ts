import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors, expectClean } from './helpers/unlock';

interface ErrorBag { consoleErrors: string[]; pageErrors: string[]; }

async function seed(page: Page, opts?: { colorScheme?: 'dark' | 'light' }): Promise<ErrorBag> {
  const bag = collectErrors(page);
  await unlockWithDefaults(page);
  await page.emulateMedia({ colorScheme: (opts?.colorScheme) ?? 'dark' });
  await page.route('**://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', (r) => r.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
  return bag;
}

async function openAppearance(page: Page) {
  await page.goto('/settings/appearance/wallpaper', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.documentElement.classList.contains('boot-lock'), undefined, { timeout: 20000 }).catch(() => {});
  await page.waitForSelector('[data-testid="appearance-settings-page"]', { timeout: 10000 });
  await page.waitForSelector('[role="tablist"][aria-label="外觀設定分類"]', { timeout: 10000 });
}

function appearancePreset(page: Page) {
  return page.evaluate(() => document.documentElement.getAttribute('data-appearance-preset'));
}
function theme(page: Page) {
  return page.evaluate(() => document.documentElement.getAttribute('data-theme'));
}
function seedThemePreset(page: Page, state: { presetId: string; accentOverride: string | null }) {
  return page.addInitScript((value) => {
    localStorage.setItem('lunartide-theme-preset', JSON.stringify({ state: value, version: 0 }));
  }, state);
}

test.describe('Appearance Preset Runtime', () => {
  let bag: ErrorBag;
  test.beforeEach(async ({ page }) => { bag = await seed(page); });
  test.afterEach(async () => { expectClean(bag.pageErrors, bag.consoleErrors); });

  test('default preset is lunar-tide, theme follows colorScheme', async ({ page }) => {
    await page.goto('/settings', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !document.documentElement.classList.contains('boot-lock'), undefined, { timeout: 20000 }).catch(() => {});
    expect(await appearancePreset(page)).toBe('lunar-tide');
    expect(await theme(page)).toBe('dark');
  });

  // T1 closure: the approved shell keeps all five categories. This replaces the
  // earlier "background + text only" assertion set, which encoded the trimmed
  // two-tab build rather than a product decision.
  test('appearance page exposes all five categories', async ({ page }) => {
    await openAppearance(page);

    expect(await page.getByRole('tablist', { name: '外觀設定分類' }).getByRole('tab').allTextContents())
      .toEqual(['主題', '背景', '色彩', '動效', '文字']);

    // 主題 is the default panel: mode, dock size and the five preset cards.
    await expect(page.getByText('外觀模式', { exact: true })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: '底部導覽列大小' })).toBeVisible();
    await expect(page.locator('.appearance-theme-card')).toHaveCount(5);
    await expect(page.getByTestId('wallpaper-settings')).toHaveCount(0);

    await page.getByRole('tab', { name: '背景', exact: true }).click();
    await expect(page.getByTestId('wallpaper-settings')).toBeVisible();

    await page.getByRole('tab', { name: '文字', exact: true }).click();
    await expect(page.getByTestId('appearance-type-panel')).toBeVisible();
    await expect(page.getByTestId('font-scale-slider')).toBeVisible();

    await page.getByRole('tab', { name: '色彩', exact: true }).click();
    await expect(page.getByText('強調色', { exact: true })).toBeVisible();

    await page.getByRole('tab', { name: '動效', exact: true }).click();
    await expect(page.getByText('月暈回饋', { exact: true })).toBeVisible();
  });

  // T1 closure (decision b): the five appearance presets are live again, so a
  // stored preset preference must restyle the app instead of being pinned to
  // lunar-tide. Kept as a round-trip assertion, not a retirement guard.
  test('stored preset preference is applied on load', async ({ page }) => {
    await seedThemePreset(page, { presetId: 'rosy-mist', accentOverride: null });
    await openAppearance(page);

    expect(await appearancePreset(page)).toBe('rosy-mist');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-theme-preset')!).state.presetId)).toBe('rosy-mist');
  });

  test('persisted accent override still applies and derives readable foreground', async ({ page }) => {
    await seedThemePreset(page, { presetId: 'lunar-tide', accentOverride: '#ad6f31' });
    await openAppearance(page);

    const readAccent = () => page.evaluate(() => ({
      accent: getComputedStyle(document.documentElement).getPropertyValue('--theme-accent-override').trim(),
      onAccent: getComputedStyle(document.documentElement).getPropertyValue('--theme-on-accent').trim(),
    }));

    const first = await readAccent();
    expect(first.accent).toBe('#ad6f31');
    expect(['#ffffff', '#17211f']).toContain(first.onAccent);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="appearance-settings-page"]', { timeout: 10000 });
    const afterReload = await readAccent();
    expect(afterReload).toEqual(first);
  });

  test('system mode follows prefers-color-scheme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/settings', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      try {
        const raw = localStorage.getItem('lunartide_data');
        const d = raw ? JSON.parse(raw) : { state: {} };
        d.state.theme = 'system';
        localStorage.setItem('lunartide_data', JSON.stringify(d));
      } catch {}
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    expect(await theme(page)).toBe('light');
  });

  test('390px viewport no horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAppearance(page);
    const noOverflow = () => page.evaluate(() => ({
      doc: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      frame: document.querySelector('#app')!.scrollWidth <= document.querySelector('#app')!.clientWidth,
    }));
    expect(await noOverflow()).toEqual({ doc: true, frame: true });
    await page.getByRole('tab', { name: '文字', exact: true }).click();
    expect(await noOverflow()).toEqual({ doc: true, frame: true });
  });

  test('moon ripple stays pointer transparent and honors reduced motion', async ({ page }) => {
    await openAppearance(page);
    const readRipple = () => page.evaluate(() => {
      const button = document.querySelector<HTMLElement>('.appearance-tabs button');
      if (!button) throw new Error('appearance tab missing');
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
      const ripples = Array.from(document.querySelectorAll<HTMLElement>('.moon-ripple'));
      const ripple = ripples[ripples.length - 1];
      if (!ripple) throw new Error('moon ripple missing');
      const style = getComputedStyle(ripple);
      return { pointerEvents: style.pointerEvents, animationName: style.animationName };
    });

    const normal = await readRipple();
    expect(normal.pointerEvents).toBe('none');
    expect(normal.animationName).toBe('moon-ripple');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reduced = await readRipple();
    expect(reduced.pointerEvents).toBe('none');
    expect(reduced.animationName).toBe('moon-ripple-reduced');
  });
});
