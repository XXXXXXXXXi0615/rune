import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { prepareInteractiveApp, unlockPreservingModules } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/rune-glass-v1.1a';
const FIXTURE = '/e2e/fixtures/rune-glass-v1.1a-optical.html';
const schemes = ['current', 'transparent', 'layered'] as const;
const themes = ['light', 'dark'] as const;
const backgrounds = ['bright', 'dark', 'detail'] as const;

type Rgb = [number, number, number];
type Rgba = { rgb: Rgb; alpha: number };

function parseColor(value: string): Rgba {
  const parts = value.match(/[\d.]+/g)?.map(Number) ?? [];
  return { rgb: [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0], alpha: parts.length > 3 ? parts[3] : 1 };
}
function over(foreground: Rgba, background: Rgb): Rgb {
  return foreground.rgb.map((channel, index) => Math.round(channel * foreground.alpha + background[index] * (1 - foreground.alpha))) as Rgb;
}
function channel(value: number) { const v = value / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }
function luminance([r, g, b]: Rgb) { return .2126 * channel(r) + .7152 * channel(g) + .0722 * channel(b); }
function contrast(a: Rgb, b: Rgb) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }

async function openCurrentDock(page: Page, viewport: { width: number; height: number }, theme: 'light' | 'dark', state: 'expanded' | 'collapsed', wallpaper: 'ordinary' | 'detail') {
  await page.setViewportSize(viewport);
  await unlockPreservingModules(page);
  await page.addInitScript(() => localStorage.removeItem('lunartide-dock-preferences'));
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('mobile-dock-host').locator('.mobile-tab-bar')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(({ theme, wallpaper }) => {
    document.documentElement.dataset.theme = theme;
    if (wallpaper === 'detail') {
      const pattern = 'repeating-linear-gradient(125deg,rgba(56,136,190,.9) 0 12px,rgba(246,204,128,.9) 12px 24px,rgba(208,92,150,.88) 24px 36px)';
      document.body.style.background = pattern;
      const app = document.querySelector('#app') as HTMLElement | null;
      if (app) app.style.background = pattern;
    }
  }, { theme, wallpaper });
  await page.waitForTimeout(100);
  if (state === 'collapsed') {
    await page.getByRole('button', { name: '收合導覽列' }).click();
    await expect(page.getByRole('button', { name: '展開導覽列' })).toBeVisible();
  }
}

test('recaptures the current production Dock in an isolated context', async ({ page }, testInfo) => {
  await mkdir(EVIDENCE, { recursive: true });
  for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 932 }]) {
    for (const theme of themes) {
      for (const state of ['expanded', 'collapsed'] as const) {
        for (const wallpaper of ['ordinary', 'detail'] as const) {
          await openCurrentDock(page, viewport, theme, state, wallpaper);
          const target = state === 'expanded' ? page.locator('.mobile-tab-bar') : page.locator('.mobile-dock-reveal');
          await expect(target).toBeVisible();
          await page.screenshot({ path: `${EVIDENCE}/current-${viewport.width}x${viewport.height}-${theme}-${state}-${wallpaper}.png` });
        }
      }
    }
  }
  expect(testInfo.project.name).toMatch(/chromium|webkit/);
});

async function openFixture(page: Page, theme: 'light' | 'dark', background: 'bright' | 'dark' | 'detail', state: 'expanded' | 'collapsed') {
  await page.goto(FIXTURE);
  await page.evaluate(({ theme, background, state }) => {
    document.documentElement.dataset.theme = theme;
    document.body.dataset.background = background;
    document.body.dataset.state = state;
  }, { theme, background, state });
}

test('compares all optical candidates over identical live backgrounds', async ({ page }, testInfo) => {
  await mkdir(EVIDENCE, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  const hashes: Record<string, Record<string, string[]>> = {};
  for (const theme of themes) {
    hashes[theme] = {};
    for (const state of ['expanded', 'collapsed'] as const) {
      for (const background of backgrounds) {
        await openFixture(page, theme, background, state);
        await page.screenshot({ path: `${EVIDENCE}/comparison-${testInfo.project.name}-${theme}-${state}-${background}.png`, fullPage: true });
        for (const scheme of schemes) {
          const png = await page.locator(`[data-scheme='${scheme}'] .stage`).screenshot();
          (hashes[theme][scheme] ??= []).push(createHash('sha256').update(png).digest('hex'));
        }
      }
    }
  }
  for (const theme of themes) for (const scheme of schemes) {
    expect(new Set(hashes[theme][scheme]).size, `${theme} ${scheme} responds to live background/state`).toBe(6);
  }
});

test('quantifies shell transmission and worst-case navigation contrast', async ({ page }, testInfo) => {
  const rows: Array<Record<string, unknown>> = [];
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const theme of themes) {
    await openFixture(page, theme, 'detail', 'expanded');
    for (const scheme of schemes) {
      const values = await page.locator(`[data-scheme='${scheme}']`).evaluate((node) => {
        const shell = node.querySelector('.glass-shell')!;
        const item = node.querySelector('.nav-item')!;
        const shellStyle = getComputedStyle(shell);
        const itemStyle = getComputedStyle(item, '::before');
        return { shell: shellStyle.backgroundColor, safe: itemStyle.backgroundColor, label: getComputedStyle(item).color };
      });
      const shell = parseColor(values.shell);
      const safe = parseColor(values.safe);
      const label = parseColor(values.label).rgb;
      const extremes: Rgb[] = [[0, 0, 0], [255, 255, 255]];
      const ratios = extremes.map((base) => {
        const throughShell = over(shell, base);
        const behindLabel = safe.alpha > 0 ? over(safe, throughShell) : throughShell;
        return contrast(label, behindLabel);
      });
      const minContrast = Math.min(...ratios);
      rows.push({ browser: testInfo.project.name, theme, scheme, shellAlpha: shell.alpha, transmission: 1 - shell.alpha, minContrast });
      expect(minContrast, `${theme} ${scheme} body label`).toBeGreaterThanOrEqual(4.5);
      expect(minContrast, `${theme} ${scheme} important icon`).toBeGreaterThanOrEqual(3);
      if (scheme !== 'current') expect(1 - shell.alpha, `${theme} ${scheme} transmission`).toBeGreaterThanOrEqual(.3);
    }
  }
  await mkdir(EVIDENCE, { recursive: true });
  await writeFile(`${EVIDENCE}/optical-metrics-${testInfo.project.name}.json`, `${JSON.stringify(rows, null, 2)}\n`);
});

test('preserves identical geometry, focus, pointer and touch behavior', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openFixture(page, 'light', 'detail', 'expanded');
  const boxes = await page.locator('.dock').evaluateAll((nodes) => nodes.map((node) => {
    const box = node.getBoundingClientRect();
    return { width: box.width, height: box.height, bottom: innerHeight - box.bottom };
  }));
  expect(new Set(boxes.map((box) => JSON.stringify(box))).size).toBe(1);
  for (const scheme of schemes) {
    const button = page.locator(`[data-scheme='${scheme}'] .nav-item`).first();
    await button.focus();
    const outline = await button.evaluate((node) => getComputedStyle(node).outlineWidth);
    expect(Number.parseFloat(outline)).toBeGreaterThan(0);
    await button.click();
  }
  await page.getByRole('button', { name: 'Collapsed' }).click();
  const revealBoxes = await page.locator('.reveal').evaluateAll((nodes) => nodes.map((node) => {
    const box = node.getBoundingClientRect(); return { width: box.width, height: box.height };
  }));
  expect(new Set(revealBoxes.map((box) => JSON.stringify(box))).size).toBe(1);
  await page.locator("[data-scheme='layered'] .reveal").click();
  expect(await page.locator('header p').getAttribute('data-activations')).toBe('4');
  expect(await page.locator('.glass-shell').first().evaluate((node) => getComputedStyle(node).pointerEvents)).toBe('none');
});

test('touch context can activate controls without a synthetic cursor', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 430, height: 932 } });
  const page = await context.newPage();
  await openFixture(page, 'light', 'detail', 'expanded');
  await page.locator("[data-scheme='layered'] .nav-item").first().tap();
  expect(await page.locator('header p').getAttribute('data-activations')).toBe('1');
  await context.close();
});

test('uses an opaque safe fallback without changing controls', async ({ page }) => {
  await openFixture(page, 'dark', 'detail', 'expanded');
  await page.evaluate(() => { document.body.dataset.reducedTransparency = 'true'; });
  for (const scheme of schemes) {
    const shell = page.locator(`[data-scheme='${scheme}'] .glass-shell`).first();
    const values = await shell.evaluate((node) => {
      const style = getComputedStyle(node);
      return { backdrop: style.backdropFilter || style.getPropertyValue('-webkit-backdrop-filter'), background: style.backgroundColor, shadow: style.boxShadow };
    });
    expect(values.backdrop).toBe('none');
    expect(parseColor(values.background).alpha).toBe(1);
    expect(values.shadow).toBe('none');
    await page.locator(`[data-scheme='${scheme}'] .nav-item`).first().click();
  }
  expect(await page.locator('header p').getAttribute('data-activations')).toBe('3');
});

