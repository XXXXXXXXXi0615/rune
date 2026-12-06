import { mkdir, writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';
import { decodePng } from './helpers/png';

const EVIDENCE = 'docs/reports/evidence/home-clock-transparent-hero-phase1';

async function prepare(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  const closeDailyTide = page.locator('.dt-dock-close[aria-label="關閉"]');
  if (await closeDailyTide.isVisible().catch(() => false)) await closeDailyTide.click();
}

type Metrics = Awaited<ReturnType<typeof readClock>>;

async function readClock(page: Page) {
  return page.getByTestId('moon-glass-clock').evaluate((el) => {
    const style = getComputedStyle(el);
    const fontSize = (selector: string) => {
      const node = el.querySelector(selector);
      return node ? parseFloat(getComputedStyle(node).fontSize) : null;
    };
    const rect = el.getBoundingClientRect();
    const pillars = [...el.querySelectorAll('[data-pillar]')].map((node) => node.getBoundingClientRect());
    const shell = el.closest('[data-home-widget-shell]') as HTMLElement | null;
    const nextShell = shell?.parentElement?.nextElementSibling?.querySelector('[data-home-widget-shell]') as HTMLElement | null;
    const decor = el.querySelector('.fdc-decorative-layer img');
    return {
      background: {
        color: style.backgroundColor,
        image: style.backgroundImage,
        borderTopWidth: style.borderTopWidth,
        boxShadow: style.boxShadow,
        borderRadius: style.borderRadius,
      },
      rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
      fonts: {
        time: fontSize('.fdc-digital-clock'),
        secs: fontSize('.fdc-time-secs'),
        date: fontSize('.fdc-date-line'),
        char: fontSize('.fdc-char-text'),
        context: fontSize('.fdc-context-line'),
      },
      pillarTops: pillars.map((box) => Math.round(box.y)),
      pillarsHeight: pillars.length ? Math.round(Math.max(...pillars.map((box) => box.bottom)) - Math.min(...pillars.map((box) => box.top))) : null,
      clockBottom: Math.round(rect.bottom),
      nextShellTop: nextShell ? Math.round(nextShell.getBoundingClientRect().top) : null,
      decorOpacity: decor ? getComputedStyle(decor).opacity : null,
      docScrollWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
    };
  });
}

test.describe('Home Clock Transparent Hero Phase 1', () => {
  test('A — clock has no card shell at any viewport or theme', async ({ page }, testInfo) => {
    await prepare(page);
    const errors = collectErrors(page);
    const heights: Record<number, number> = {};
    const ledger: Array<Record<string, unknown>> = [];
    for (const [width, height] of [[390, 844], [430, 932], [1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await prepareInteractiveApp(page);
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
        const clock = page.getByTestId('moon-glass-clock');
        await clock.waitFor({ state: 'visible' });
        const m = await readClock(page);
        ledger.push({ width, theme, engine: testInfo.project.name, rect: m.rect, background: m.background, fonts: m.fonts, pillarsHeight: m.pillarsHeight, nextShellTop: m.nextShellTop, decorOpacity: m.decorOpacity });
        // No card shell: no fill, no border, no shadow, no radius.
        expect(m.background.color, 'fill').toBe('rgba(0, 0, 0, 0)');
        expect(m.background.image).toContain('radial-gradient');
        expect(m.background.image).toContain(theme === 'light' ? 'rgba(255, 250, 240, 0)' : 'rgba(16, 13, 11, 0)');
        expect(m.background.borderTopWidth).toBe('0px');
        expect(m.background.boxShadow).toBe('none');
        expect(m.background.borderRadius).toBe('0px');
        // Celestial Clock V1 adds one lunar line and one inline transit entry,
        // while remaining a compact transparent hero rather than a dashboard.
        const ceiling = width === 1440 ? 210 : 190;
        expect(m.rect.h).toBeLessThanOrEqual(ceiling);
        heights[width] = m.rect.h;
        // Hero time is dominant: bigger than before (46.8 / 50 / 52) and ≥ 3.5× the date.
        const timeFloor = width === 1440 ? 64 : width === 430 ? 56 : 52;
        expect(m.fonts.time!).toBeGreaterThanOrEqual(timeFloor);
        expect(m.fonts.time! / m.fonts.date!).toBeGreaterThanOrEqual(3.5);
        // Seconds drop to an auxiliary weight; context is the lowest.
        expect(m.fonts.secs! / m.fonts.time!).toBeLessThanOrEqual(0.28);
        expect(m.fonts.context!).toBeLessThanOrEqual(12);
        // Pillars strip stays one compact row.
        expect(new Set(m.pillarTops).size).toBe(1);
        expect(m.pillarsHeight!).toBeLessThanOrEqual(30);
        // Decor never outshines the time.
        expect(parseFloat(m.decorOpacity!)).toBeLessThanOrEqual(0.2);
        // No overflow and no collision with the next widget.
        expect(m.docScrollWidth - m.viewportWidth).toBe(0);
        if (m.nextShellTop !== null) expect(m.clockBottom).toBeLessThanOrEqual(m.nextShellTop);
        await page.screenshot({ path: `${EVIDENCE}/after-${width}-${theme}-${testInfo.project.name}.png`, fullPage: true });
        const clip = { x: Math.max(0, m.rect.x - 24), y: Math.max(0, m.rect.y - 24), width: m.rect.w + 48, height: m.rect.h + 48 };
        await page.screenshot({ path: `${EVIDENCE}/hero-${width}-${theme}-${testInfo.project.name}.png`, clip });
      }
    }
    await mkdir(EVIDENCE, { recursive: true });
    await writeFile(`${EVIDENCE}/after-metrics-${testInfo.project.name}.json`, JSON.stringify(ledger, null, 2));
    testInfo.annotations.push({ type: 'metrics', description: JSON.stringify(heights) });
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('B — pixel proof: no recognizable card edge around the hero', async ({ page }, testInfo) => {
    await prepare(page);
    const edgeLedger: Array<Record<string, unknown>> = [];
    for (const [width, height] of [[390, 844], [1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await prepareInteractiveApp(page);
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
        const clock = page.getByTestId('moon-glass-clock');
        await clock.waitFor({ state: 'visible' });
        const rect = await clock.boundingBox();
        const clip = { x: Math.max(0, rect!.x - 24), y: Math.max(0, rect!.y - 24), width: rect!.width + 48, height: rect!.height + 48 };
        const png = decodePng(await page.screenshot({ clip }));
        const px = (x: number, y: number) => {
          const o = (y * png.width + x) * png.channels;
          return [png.data[o], png.data[o + 1], png.data[o + 2]];
        };
        // Compare a ring 4px inside the clock rect against a ring 20px outside it.
        const insideX = Math.round(4);
        const outsideX = Math.round(20);
        let sum = 0;
        let n = 0;
        // Full-height sampling (edges included): before, the card painted a border + hairline top.
        for (let y = Math.round(clip.height * 0.08); y < clip.height * 0.92; y += 4) {
          for (const [xi, xo] of [[insideX, outsideX], [clip.width - 1 - insideX, clip.width - 1 - outsideX]] as const) {
            const a = px(xi, y);
            const b = px(xo, y);
            sum += Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
            n += 3;
          }
        }
        const edgeDelta = sum / n;
        // Before: light ≈ 9-11, dark ≈ 17-23 (visible card edge). Transparent hero must be near-invisible.
        expect(edgeDelta, `${width} ${theme} edge delta`).toBeLessThan(8);
        edgeLedger.push({ width, theme, engine: testInfo.project.name, edgeDelta: Number(edgeDelta.toFixed(2)) });
        testInfo.annotations.push({ type: 'metrics', description: `${width}/${theme} edge=${edgeDelta.toFixed(2)}` });
      }
    }
    await mkdir(EVIDENCE, { recursive: true });
    await writeFile(`${EVIDENCE}/after-edge-metrics-${testInfo.project.name}.json`, JSON.stringify(edgeLedger, null, 2));
  });

  test('C — clock logic unchanged: 24h tick, stable pillars, readable ink', async ({ page }) => {
    await prepare(page);
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    const clock = page.getByTestId('moon-glass-clock');
    const digital = page.getByTestId('flow-day-digital-clock');
    const beforeTime = await digital.textContent();
    const beforePillars = await clock.locator('[data-pillar]').allTextContents();
    await expect.poll(async () => digital.textContent(), { timeout: 3500 }).not.toBe(beforeTime);
    expect(await clock.locator('[data-pillar]').allTextContents()).toEqual(beforePillars);
    await expect(digital.locator('.fdc-time-hm')).toHaveText(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
    await expect(digital).not.toContainText(/上午|下午|AM|PM/i);
    await expect(clock.locator('.fdc-date-line')).toHaveText(/\d{4}\/\d{2}\/\d{2}/);
    await expect(clock.locator('.fdc-context-line')).toHaveText(/·.+時$/);
    // Ink readability: the time band must contain dark ink over a light scene (light theme).
    const rect = await digital.boundingBox();
    const png = decodePng(await page.screenshot({ clip: rect! }));
    let minL = 255 * 3;
    for (let y = 0; y < png.height; y += 2) {
      for (let x = 0; x < png.width; x += 2) {
        const o = (y * png.width + x) * png.channels;
        const lum = png.data[o] + png.data[o + 1] + png.data[o + 2];
        minL = Math.min(minL, lum);
      }
    }
    expect(minL, 'dark ink present on light scene').toBeLessThan(240);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });
});
