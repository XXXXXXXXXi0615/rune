import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Calendar Typography P0 — empty-state eyebrow/title collision.
 *
 * The empty widgets stacked an absolutely-positioned `.calendar-widget-kicker`
 * over a top-aligned title, so the English eyebrow and the Chinese title shared
 * the same baseline. These tests assert the real geometry contract: the three
 * text lines must never intersect, at any card height, theme or font scale.
 */

const CASES = [
  { name: '390x844', width: 390, height: 844, scale: 1, shell: null },
  { name: '360x800', width: 360, height: 800, scale: 1, shell: null },
  { name: '430x932', width: 430, height: 932, scale: 1, shell: null },
  { name: '390x844-scale125', width: 390, height: 844, scale: 1.25, shell: null },
  { name: '390x844-scale085', width: 390, height: 844, scale: 0.85, shell: null },
  { name: '1440-narrow-shell', width: 1440, height: 900, scale: 1, shell: 430 },
] as const;

async function openCalendar(page: Page, testCase: (typeof CASES)[number], theme: 'light' | 'dark') {
  await page.setViewportSize({ width: testCase.width, height: testCase.height });
  await unlockWithDefaults(page);
  await page.goto('/calendar');
  await prepareInteractiveApp(page);
  await page.evaluate(({ t, s, shell }) => {
    document.documentElement.dataset.theme = t;
    document.documentElement.style.setProperty('--font-scale', String(s));
    const app = document.querySelector<HTMLElement>('#app');
    if (shell && app) {
      app.style.width = `${shell}px`;
      app.style.marginInline = 'auto';
    }
  }, { t: theme, s: testCase.scale, shell: testCase.shell });
}

interface WidgetGeometry {
  found: boolean;
  kickerPosition: string;
  kickerFontSize: number;
  overlaps: Array<{ pair: string; y: number; x: number }>;
  overflow: boolean;
}

async function measureWidget(page: Page, testId: string): Promise<WidgetGeometry> {
  return page.evaluate((id) => {
    const root = document.querySelector(`[data-testid="${id}"]`);
    if (!root) return { found: false, kickerPosition: '', kickerFontSize: 0, overlaps: [], overflow: false };
    const kicker = root.querySelector('.calendar-widget-kicker');
    const title = root.querySelector('strong');
    const caption = root.querySelector('small');
    const box = root.getBoundingClientRect();

    const overlap = (a: Element | null, b: Element | null, pair: string) => {
      if (!a || !b) return null;
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return {
        pair,
        y: Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top),
        x: Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left),
      };
    };

    const all = [
      overlap(kicker, title, 'kicker/title'),
      overlap(kicker, caption, 'kicker/caption'),
      overlap(title, caption, 'title/caption'),
    ].filter((entry): entry is { pair: string; y: number; x: number } => entry !== null);

    // A positive overlap on both axes means the glyph boxes intersect.
    const overlaps = all.filter((entry) => entry.y > 0 && entry.x > 0);
    const kickerRect = kicker?.getBoundingClientRect();
    const captionRect = caption?.getBoundingClientRect();
    const overflow = !!kickerRect && !!captionRect
      && (kickerRect.top < box.top - 0.5 || captionRect.bottom > box.bottom + 0.5);

    return {
      found: true,
      kickerPosition: kicker ? getComputedStyle(kicker).position : '',
      kickerFontSize: kicker ? Number.parseFloat(getComputedStyle(kicker).fontSize) : 0,
      overlaps,
      overflow,
    };
  }, testId);
}

for (const testCase of CASES) {
  test(`empty widgets keep eyebrow, title and caption separate — ${testCase.name}`, async ({ page }) => {
    for (const theme of ['light', 'dark'] as const) {
      await openCalendar(page, testCase, theme);

      for (const [testId, label] of [
        ['calendar-widget-month-summary', 'month summary'],
        ['calendar-widget-upcoming', 'upcoming anniversary'],
      ] as const) {
        const geometry = await measureWidget(page, testId);
        if (!geometry.found) continue; // widget not in the current layout preset

        const where = `${testCase.name}/${theme}/${label}`;
        expect(geometry.kickerPosition, `${where}: eyebrow must stay in flow`).toBe('static');
        expect(geometry.overlaps, `${where}: text lines must not intersect`).toEqual([]);
        expect(geometry.overflow, `${where}: text must stay inside the card`).toBe(false);
      }
    }
  });
}

test('empty-state eyebrow follows the font scale instead of a fixed offset', async ({ page }) => {
  const fonts: number[] = [];
  for (const scale of [0.85, 1, 1.25]) {
    await openCalendar(page, { ...CASES[0], scale }, 'light');
    const geometry = await measureWidget(page, 'calendar-widget-month-summary');
    expect(geometry.found).toBe(true);
    expect(geometry.overlaps).toEqual([]);
    fonts.push(geometry.kickerFontSize);
  }
  // Monotonic scaling proves the layout is driven by typography, not by a
  // hardcoded pixel offset that would drift once the user changes font size.
  expect(fonts[0]).toBeLessThan(fonts[1]);
  expect(fonts[1]).toBeLessThan(fonts[2]);
});

test('calendar widget text content is unchanged by the typography fix', async ({ page }) => {
  await openCalendar(page, CASES[0], 'light');
  const month = page.getByTestId('calendar-widget-month-summary');
  await expect(month).toContainText('SUMMARY');
  await expect(month.locator('strong')).toHaveText('本月尚無已確認的重要日期');
  await expect(month.locator('small')).toHaveText('資料缺失或規則未確認的項目不會被計為 0');

  const upcoming = page.getByTestId('calendar-widget-upcoming');
  if (await upcoming.count()) {
    await expect(upcoming.locator('.calendar-widget-kicker')).toHaveText('NEXT');
    await expect(upcoming.locator('strong')).toHaveText('尚無即將到來的紀念日');
  }
});
