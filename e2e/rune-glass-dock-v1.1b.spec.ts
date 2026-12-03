import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { prepareInteractiveApp, unlockPreservingModules } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/rune-glass-v1.1b';
const VIEWPORTS = [
  { name: '360x800', width: 360, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
  { name: '390x500', width: 390, height: 500 },
  { name: '1440x900', width: 1440, height: 900 },
] as const;

async function open(page: Page) {
  await unlockPreservingModules(page);
  await page.addInitScript(() => localStorage.removeItem('lunartide-dock-preferences'));
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.locator('.mobile-tab-bar')).toBeVisible({ timeout: 20_000 });
}

async function theme(page: Page, value: 'light' | 'dark') {
  await page.evaluate((next) => { document.documentElement.dataset.theme = next; }, value);
  await expect.poll(() => page.locator('.mobile-tab-bar__surface').evaluate((node) => getComputedStyle(node).backgroundColor))
    .toContain(value === 'dark' ? '12, 40, 70' : '207, 230, 250');
}

async function detailWallpaper(page: Page) {
  await page.evaluate(() => {
    const app = document.querySelector<HTMLElement>('#app')!;
    app.style.backgroundColor = '#6f7c98';
    app.style.backgroundImage = 'repeating-linear-gradient(117deg,#f9d9d0 0 9px,#384766 9px 18px,#eac25c 18px 27px,#263147 27px 36px)';
    app.style.backgroundSize = '72px 72px';
  });
}

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

test('V1.1B matrix: shell, narrow shell and reveal stay inside the visual safe area', async ({ page }, testInfo) => {
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await open(page);

    if (viewport.width === 1440) {
      await page.evaluate(() => {
        const app = document.querySelector<HTMLElement>('#app')!;
        app.style.width = '430px';
        app.style.marginInline = 'auto';
      });
    }

    for (const mode of ['light', 'dark'] as const) {
      await theme(page, mode);
      if (viewport.name === '390x844' || viewport.name === '430x932') await detailWallpaper(page);

      const dock = page.locator('.mobile-tab-bar');
      const glass = dock.locator('.rune-glass-surface');
      await expect(glass).toHaveAttribute('data-rune-glass-scrim', 'local');
      const styles = await glass.evaluate((node) => {
        const style = getComputedStyle(node);
        return { background: style.backgroundColor, blur: style.backdropFilter || style.getPropertyValue('-webkit-backdrop-filter') };
      });
      expect(styles.background).toContain(mode === 'dark' ? '0.56' : '0.48');
      expect(styles.blur).toContain('18px');

      const shell = await page.locator('#app').boundingBox();
      const box = await dock.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(shell!.x - 0.5);
      expect(box!.x + box!.width).toBeLessThanOrEqual(shell!.x + shell!.width + 0.5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

      if ((viewport.name === '390x844' || viewport.name === '430x932')) {
        await dock.screenshot({ path: `${EVIDENCE}/after-${testInfo.project.name}-${viewport.name}-${mode}-expanded-detail.png` });
      }

      await dock.getByRole('button', { name: '收合導覽列' }).click();
      const reveal = page.getByRole('button', { name: '展開導覽列' });
      await expect(reveal).toBeVisible();
      const revealBox = await reveal.boundingBox();
      expect(revealBox!.width).toBeGreaterThanOrEqual(44);
      expect(revealBox!.height).toBeGreaterThanOrEqual(44);
      expect(revealBox!.y).toBeGreaterThanOrEqual(0);
      expect(revealBox!.y + revealBox!.height).toBeLessThanOrEqual(viewport.height - 9);
      expect(revealBox!.x).toBeGreaterThanOrEqual(shell!.x);
      expect(revealBox!.x + revealBox!.width).toBeLessThanOrEqual(shell!.x + shell!.width);
      await expect(reveal.locator('.rune-glass-surface')).toHaveAttribute('data-rune-glass-scrim', 'local');

      if ((viewport.name === '390x844' || viewport.name === '430x932')) {
        await reveal.screenshot({ path: `${EVIDENCE}/after-${testInfo.project.name}-${viewport.name}-${mode}-collapsed-detail.png` });
      }
      await reveal.click();
    }
  }
});

test('V1.1B contrast envelope and fallback remain safe', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);

  for (const mode of ['light', 'dark'] as const) {
    await theme(page, mode);
    const result = await page.evaluate(() => {
      const item = document.querySelector<HTMLElement>('.mobile-tab-bar__item')!;
      const blurNodes = [...document.querySelectorAll<HTMLElement>('.mobile-tab-bar, .mobile-tab-bar *')]
        .filter((node) => {
          const value = getComputedStyle(node).backdropFilter || getComputedStyle(node).getPropertyValue('-webkit-backdrop-filter');
          return value && value !== 'none';
        });
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext('2d')!;
      context.fillStyle = getComputedStyle(item).color;
      context.fillRect(0, 0, 1, 1);
      const pixel = context.getImageData(0, 0, 1, 1).data;
      return { color: [pixel[0], pixel[1], pixel[2]], blurCount: blurNodes.length, canvas: document.querySelectorAll('canvas').length, filters: document.querySelectorAll('svg filter').length };
    });
    expect(result.blurCount).toBe(1);
    expect(result.canvas).toBe(0);
    expect(result.filters).toBe(0);

    const values = result.color;
    const lum = (rgb: number[]) => rgb.map((v) => { const c = v / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; })
      .reduce((sum, v, index) => sum + v * [0.2126, 0.7152, 0.0722][index], 0);
    const ratio = (a: number[], b: number[]) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
    const shell = mode === 'dark' ? { rgb: [12, 40, 70], a: .56 } : { rgb: [207, 230, 250], a: .48 };
    const veil = mode === 'dark' ? { rgb: [13, 38, 64], a: .70 } : { rgb: [238, 246, 253], a: .72 };
    for (const base of [[0, 0, 0], [255, 255, 255]]) {
      const afterShell = base.map((v, i) => shell.rgb[i] * shell.a + v * (1 - shell.a));
      const afterVeil = afterShell.map((v, i) => veil.rgb[i] * veil.a + v * (1 - veil.a));
      expect(ratio(values, afterVeil), `${mode} text=${values.join(',')} background=${afterVeil.map(Math.round).join(',')}`).toBeGreaterThanOrEqual(4.5);
    }
  }

});

test('V1.1B keyboard, touch and navigation semantics remain native', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const first = page.locator('.mobile-tab-bar button').first();
  await first.focus();
  const focused = page.locator('.mobile-tab-bar button:focus-visible');
  await expect(focused).toHaveCount(1);
  expect(await focused.evaluate((node) => getComputedStyle(node).outlineStyle)).not.toBe('none');
  const music = page.locator('.mobile-tab-bar').getByRole('button', { name: 'Music' });
  const target = await music.boundingBox();
  expect(target!.width).toBeGreaterThanOrEqual(44);
  expect(target!.height).toBeGreaterThanOrEqual(44);
  expect(await music.evaluate((node) => getComputedStyle(node).touchAction)).toBe('manipulation');
  await music.click();
  await expect(page).toHaveURL(/\/music/);
});
