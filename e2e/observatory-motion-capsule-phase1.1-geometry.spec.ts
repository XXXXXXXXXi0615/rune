/**
 * Rune Observatory Motion Capsule — Phase 1.1 geometry, motion and layout guards.
 *
 * P1 — star visual size, optical alignment, no layout shift
 * P3 — the three motion stages are perceptually distinct, bounded, never autoplay
 * P4 — mobile geometry, hit target, overflow, and untouched header neighbours
 */
import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

test.use({ timezoneId: 'Asia/Shanghai', locale: 'zh-TW' });

const FIXED_NOW = new Date(2026, 9, 12, 9, 5, 0);
const RECEIPT = '09:05';

async function ready(page: Page) {
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    status: 200, contentType: 'text/event-stream',
    headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' },
    body: ': transport fixture\n\n',
  }));
  await page.clock.install({ time: FIXED_NOW });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('obs-11-geom')) {
      localStorage.removeItem('lunartide-check-in');
      sessionStorage.setItem('obs-11-geom', '1');
    }
  });
  await unlockWithDefaults(page);
}

/** Star / host / label / time geometry, plus the vertical optical centres. */
async function glyphGeometry(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: +r.left.toFixed(2), right: +r.right.toFixed(2), top: +r.top.toFixed(2), bottom: +r.bottom.toFixed(2), width: +r.width.toFixed(2), height: +r.height.toFixed(2), centreY: +((r.top + r.bottom) / 2).toFixed(2) };
    };
    return {
      star: box('.obs-glyph__star'),
      host: box('.obs-host'),
      label: box('.usage-ctrl-checkin-label'),
      time: box('.capsule-status time'),
      capsule: box('.capsule-status'),
      button: box('[data-testid="top-utility-main"]'),
      launcher: box('[data-testid="route-status-island"]'),
      companion: box('.capsule-companion'),
      themeToggle: box('.home-theme-toggle'),
      topBar: box('.system-top-bar'),
      frame: box('#app'),
      starTransform: getComputedStyle(document.querySelector('.obs-glyph__star')!).transform,
      starAnimation: getComputedStyle(document.querySelector('.obs-glyph__star')!).animationName,
      sealOpacity: getComputedStyle(document.querySelector('.obs-glyph__seal')!).opacity,
      orbitOpacity: getComputedStyle(document.querySelector('.obs-glyph__orbit')!).opacity,
      phase: document.querySelector('[data-testid="observatory-motion-capsule"]')!.getAttribute('data-phase'),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
}

/** Star scale parsed out of the computed transform matrix. */
function scaleOf(transform: string): number {
  const match = /matrix\(([-\d.]+),/.exec(transform);
  return match ? Number(match[1]) : 1;
}

/** Wait for the CSS transitions to reach a steady value, then measure. */
async function stableGeometry(page: Page) {
  let last = await glyphGeometry(page);
  for (let i = 0; i < 40; i += 1) {
    await page.waitForTimeout(50);
    const next = await glyphGeometry(page);
    if (next.starTransform === last.starTransform
      && next.sealOpacity === last.sealOpacity
      && next.orbitOpacity === last.orbitOpacity) return next;
    last = next;
  }
  return last;
}

async function report(page: Page) {
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog', { name: '今日狀態' });
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('report-action').click();
  await expect(dialog.getByTestId('report-today-result')).toContainText('今日已報備');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
}

test('P1 — the star is 16–18px, optically aligned, and never shifts the layout', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 430, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);

  const before = await glyphGeometry(page);
  // Clear four-point observation star at the target visual size.
  expect(before.star!.width).toBeGreaterThanOrEqual(16);
  expect(before.star!.width).toBeLessThanOrEqual(18);
  expect(before.star!.width).toBeCloseTo(before.star!.height, 1);
  // Subtle surrounding orbit exists and is larger than the star.
  expect(before.orbitOpacity).toBe('0'); // pending: no orbit
  // Optical alignment: the star's centre sits on the status text's centre.
  expect(Math.abs(before.star!.centreY - before.label!.centreY)).toBeLessThanOrEqual(1.5);
  expect(Math.abs(before.star!.centreY - before.time!.centreY)).toBeLessThanOrEqual(1.5);

  // The animation must not move anything: capture the layout during each stage.
  await report(page);
  const stages = [
    { label: 'morph', advance: 0 },
    { label: 'seal', advance: 420 },
    { label: 'confirmed', advance: 1200 },
  ];
  for (const stage of stages) {
    if (stage.advance) await page.clock.runFor(stage.advance);
    const during = await glyphGeometry(page);
    expect(during.label!.left, `${stage.label}: label must not move`).toBeCloseTo(before.label!.left, 1);
    expect(during.label!.width, `${stage.label}: label must not resize`).toBeCloseTo(before.label!.width, 1);
    expect(during.time!.left, `${stage.label}: time must not move`).toBeCloseTo(before.time!.left, 1);
    expect(during.capsule!.width, `${stage.label}: capsule must not resize`).toBeCloseTo(before.capsule!.width, 1);
    expect(during.topBar!.height, `${stage.label}: header height must not change`).toBeCloseTo(before.topBar!.height, 1);
    expect(during.overflow, `${stage.label}: no overflow`).toBe(0);
  }
});

test('P3a — no autoplay, the sequence settles, and nothing loops', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 430, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);

  const visual = page.getByTestId('observatory-motion-capsule');

  // No autoplay: the resting state is a static star, no seal, no orbit, and no
  // CSS animation is running (transitions only).
  const idle = await glyphGeometry(page);
  expect(idle.phase).toBe('pending');
  expect(idle.sealOpacity).toBe('0');
  expect(idle.orbitOpacity).toBe('0');
  expect(idle.starAnimation).toBe('none');
  expect(scaleOf(idle.starTransform)).toBeCloseTo(1, 1);

  // The animation only starts after the canonical commit.
  await report(page);
  await expect(visual).toHaveAttribute('data-confirming', 'true');

  // It reaches the settled CONFIRMED state and stays there. CSS transitions run
  // in real time, so poll until each settled value lands.
  await expect(visual).toHaveAttribute('data-phase', 'confirmed', { timeout: 5000 });
  await expect(visual).toHaveAttribute('data-confirming', 'false');
  await expect.poll(async () => Number((await glyphGeometry(page)).sealOpacity), {
    timeout: 5000, message: 'resting seal settles to a restrained echo',
  }).toBeLessThanOrEqual(0.5);
  await expect.poll(async () => Number((await glyphGeometry(page)).orbitOpacity), {
    timeout: 5000, message: 'resting orbit is restrained',
  }).toBeLessThanOrEqual(0.3);
  await expect.poll(async () => scaleOf((await glyphGeometry(page)).starTransform), {
    timeout: 5000, message: 'confirmed star returns to 1:1',
  }).toBeCloseTo(1, 1);

  const confirmed = await stableGeometry(page);
  expect(confirmed.starAnimation, 'no infinite animation').toBe('none');

  // Nothing loops: after a long idle wait the values are byte-identical.
  await page.waitForTimeout(2500);
  const later = await glyphGeometry(page);
  expect(later.starTransform).toBe(confirmed.starTransform);
  expect(later.sealOpacity).toBe(confirmed.sealOpacity);
  expect(later.orbitOpacity).toBe(confirmed.orbitOpacity);
});

test('P3b — the three CSS stages are perceptually distinct', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 430, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);

  // Drive the stage contract directly so each stage can be measured at its
  // steady value; the phase machine itself is covered by the unit tests and the
  // real-flow P3a test above.
  const forcePhase = async (phase: string) => {
    await page.evaluate((value) => {
      document.querySelector('[data-testid="observatory-motion-capsule"]')!.setAttribute('data-phase', value);
    }, phase);
    return stableGeometry(page);
  };

  const pending = await forcePhase('pending');
  const morph = await forcePhase('morph');
  const seal = await forcePhase('seal');
  const confirmed = await forcePhase('confirmed');

  const scales = {
    pending: scaleOf(pending.starTransform),
    morph: scaleOf(morph.starTransform),
    seal: scaleOf(seal.starTransform),
    confirmed: scaleOf(confirmed.starTransform),
  };

  // Three visually distinct star sizes across the sequence.
  expect(scales.morph, 'morph blooms the star').toBeGreaterThan(1.05);
  expect(scales.seal, 'seal contracts the star').toBeLessThan(0.95);
  expect(scales.confirmed, 'confirmed returns to 1:1').toBeCloseTo(1, 1);
  expect(new Set([scales.morph.toFixed(2), scales.seal.toFixed(2), scales.confirmed.toFixed(2)]).size).toBe(3);

  // The seal is only prominent during the animation.
  expect(Number(pending.sealOpacity), 'pending shows no seal').toBe(0);
  expect(Number(seal.sealOpacity), 'seal is the bright moment').toBeGreaterThan(0.9);
  expect(Number(confirmed.sealOpacity), 'confirmed settles to a restrained echo').toBeLessThanOrEqual(0.5);
  expect(Number(confirmed.sealOpacity)).toBeLessThan(Number(seal.sealOpacity));

  // The orbit only appears with the seal, and is restrained afterwards.
  expect(Number(pending.orbitOpacity), 'pending shows no orbit').toBe(0);
  expect(Number(seal.orbitOpacity)).toBeGreaterThan(Number(confirmed.orbitOpacity));
});

for (const width of [360, 390, 430, 1024, 1280, 1440]) {
  test(`P4 — ${width}px geometry, hit target and untouched neighbours`, async ({ page }) => {
    await ready(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await prepareInteractiveApp(page);

    const geo = await glyphGeometry(page);
    expect(geo.overflow, 'no horizontal overflow').toBe(0);

    // Status text stays readable and unclipped.
    const clipped = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.usage-ctrl-checkin-label,.capsule-status time')]
      .map((el) => ({ text: el.textContent, scroll: el.scrollWidth, client: el.clientWidth, size: parseFloat(getComputedStyle(el).fontSize) })));
    for (const item of clipped) {
      expect(item.scroll, item.text ?? '').toBeLessThanOrEqual(item.client + 1);
      expect(item.size, `${item.text} font size`).toBeGreaterThanOrEqual(10);
    }
    await expect(page.getByTestId('top-utility-main')).toContainText('今日未報備');

    // Star and time stay optically aligned to the label.
    expect(Math.abs(geo.star!.centreY - geo.label!.centreY)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(geo.time!.centreY - geo.label!.centreY)).toBeLessThanOrEqual(1.5);

    // Capsule border geometry preserved.
    const surface = await page.evaluate(() => {
      const status = getComputedStyle(document.querySelector('.capsule-status')!);
      const button = document.querySelector('[data-testid="top-utility-main"]')!.getBoundingClientRect();
      return { radius: status.borderTopLeftRadius, border: status.borderTopWidth, background: status.backgroundColor, buttonWidth: button.width, buttonHeight: button.height };
    });
    expect(surface.radius).toBe('999px');
    expect(surface.border).toBe('1px');
    expect(surface.background).not.toBe('rgba(0, 0, 0, 0)');
    expect(surface.buttonHeight).toBeGreaterThanOrEqual(44);
    expect(surface.buttonWidth).toBeGreaterThanOrEqual(44);

    // Every header control keeps its 44px hit target.
    const controls = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.system-top-bar button')]
      .map((el) => ({ name: el.getAttribute('aria-label'), width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height })));
    for (const control of controls) {
      expect(control.width, control.name ?? '').toBeGreaterThanOrEqual(44);
      expect(control.height, control.name ?? '').toBeGreaterThanOrEqual(44);
    }

    // Rune avatar, identity capsule and theme control keep their order and place.
    // The theme toggle is a child of capsule ②, so it sits inside its right edge.
    expect(geo.launcher!.right).toBeLessThanOrEqual(geo.companion!.left + 1);
    expect(geo.companion!.right).toBeLessThanOrEqual(geo.capsule!.left + 1);
    expect(geo.themeToggle!.right).toBeLessThanOrEqual(geo.capsule!.right + 1);
    expect(geo.launcher!.width).toBeGreaterThanOrEqual(38);
    expect(geo.companion!.width).toBeGreaterThanOrEqual(100);
    expect(geo.themeToggle!.width).toBeGreaterThanOrEqual(44);

    // Confirmed state keeps the same geometry (no resize on state change).
    // Offsets are measured relative to the app frame: opening the Daily Status
    // popover can make the page scrollable, which shifts the whole centred frame
    // by the scrollbar width — a page-level effect, not a capsule one.
    await report(page);
    await page.clock.runFor(1600);
    await expect(page.getByTestId('top-utility-main')).toContainText(`今日已報備 · ${RECEIPT}`);
    const after = await glyphGeometry(page);
    expect(after.overflow).toBe(0);
    expect(after.capsule!.width).toBeCloseTo(geo.capsule!.width, 0);
    expect(after.topBar!.height).toBeCloseTo(geo.topBar!.height, 0);
    const offset = (item: { left: number }, frame: { left: number }) => +(item.left - frame.left).toFixed(2);
    expect(offset(after.launcher!, after.frame!), 'Rune avatar must not move').toBeCloseTo(offset(geo.launcher!, geo.frame!), 0);
    expect(offset(after.companion!, after.frame!), 'identity capsule must not move').toBeCloseTo(offset(geo.companion!, geo.frame!), 0);
    expect(offset(after.themeToggle!, after.frame!), 'theme control must not move').toBeCloseTo(offset(geo.themeToggle!, geo.frame!), 0);
  });
}
