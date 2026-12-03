import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * M2B — Music Island production motion.
 *
 * The contract under test is geometric, not stylistic: height, radius and
 * artwork must advance on the same frame (one scalar), the shape must never
 * overshoot, and reduced motion must land without displacement or scale.
 */

declare global {
  interface Window {
    __e2e_musicAudio: HTMLAudioElement;
    __e2e_musicStore: { getState: () => { currentTrackId: string | null; tracks: Array<{ id: string; fileName: string }> } };
    __m2bAudio?: HTMLAudioElement;
    __m2bContexts?: number;
  }
}

const evidenceDir = fileURLToPath(new URL('../docs/reports/evidence/rune-music-island-m2b/', import.meta.url));

const COMPACT_HEIGHT = 56;
const EXPANDED_HEIGHT = 156;
const COMPACT_RADIUS = 25;
const EXPANDED_RADIUS = 28;
const DURATION_MS = 280;

function wav(hz = 440, seconds = 40) {
  const rate = 44_100;
  const size = rate * seconds * 2;
  const buffer = Buffer.alloc(44 + size);
  buffer.write('RIFF');
  buffer.writeUInt32LE(36 + size, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(size, 40);
  for (let index = 0; index < size / 2; index += 1) {
    buffer.writeInt16LE(Math.round(Math.sin(index * hz * Math.PI * 2 / rate) * 3000), 44 + index * 2);
  }
  return buffer;
}

async function isolateTidewatchEventSource(page: Page) {
  await page.addInitScript(() => {
    const NativeEventSource = window.EventSource;
    class IsolatedEventSource extends EventTarget {
      static readonly CONNECTING = 0;
      static readonly OPEN = 1;
      static readonly CLOSED = 2;
      readonly CONNECTING = 0;
      readonly OPEN = 1;
      readonly CLOSED = 2;
      readonly url: string;
      readonly withCredentials = false;
      readyState = 0;
      onopen: ((event: Event) => unknown) | null = null;
      onmessage: ((event: MessageEvent) => unknown) | null = null;
      onerror: ((event: Event) => unknown) | null = null;
      private readonly native?: EventSource;
      constructor(url: string | URL, options?: EventSourceInit) {
        super();
        this.url = String(url);
        if (!this.url.includes('127.0.0.1:47832')) this.native = new NativeEventSource(url, options);
      }
      close() { this.readyState = 2; this.native?.close(); }
    }
    window.EventSource = IsolatedEventSource as unknown as typeof EventSource;
  });
}

/** Count AudioContext constructions so a second context can never slip in. */
async function countAudioContexts(page: Page) {
  await page.addInitScript(() => {
    window.__m2bContexts = 0;
    const Native = window.AudioContext;
    if (!Native) return;
    window.AudioContext = new Proxy(Native, {
      construct(target, args) {
        window.__m2bContexts = (window.__m2bContexts ?? 0) + 1;
        return new target(...(args as []));
      },
    });
  });
}

async function bootWithPlayingTrack(page: Page, viewport: { width: number; height: number }, firstTrackName = 'm2b-alpha.wav') {
  await page.setViewportSize(viewport);
  await isolateTidewatchEventSource(page);
  await unlockWithDefaults(page);
  await page.goto('/music/library');
  await prepareInteractiveApp(page);
  await page.locator('input[accept*="audio"]').setInputFiles([
    { name: firstTrackName, mimeType: 'audio/wav', buffer: wav(440) },
    { name: 'm2b-beta.wav', mimeType: 'audio/wav', buffer: wav(550) },
  ]);
  await page.locator('.rune-library__track').filter({ hasText: firstTrackName.replace(/\.wav$/i, '') }).last().click();
  await expect(page.locator('.mc-seek')).toBeEnabled();
  await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => window.__e2e_musicAudio.paused)).toBe(false);
  await expect.poll(() => page.evaluate(() => window.__e2e_musicAudio.currentTime)).toBeGreaterThan(0.3);
  await page.evaluate(() => { window.__m2bAudio = window.__e2e_musicAudio; });
  const returnHome = page.getByRole('link', { name: '返回首頁', exact: true });
  if (await returnHome.count()) await returnHome.click();
  else await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.music-island')).toBeVisible();
  await page.waitForTimeout(300);
}

type Frames = {
  h0: number; r0: number; w0: number;
  frames: Array<{ t: number; h: number; r: number; w: number; s: number; late: number }>;
};

async function sampleToggle(page: Page, expand: boolean): Promise<Frames> {
  return page.evaluate((wantExpand) => new Promise<Frames>((resolve) => {
    const el = document.querySelector('.music-island') as HTMLElement;
    const button = el.querySelector('.music-island__expand') as HTMLButtonElement;
    const style = getComputedStyle(el);
    const h0 = parseFloat(style.height);
    const r0 = parseFloat(style.borderRadius);
    const w0 = el.getBoundingClientRect().width;
    const frames: Frames['frames'] = [];
    const started = performance.now();
    if (button.getAttribute('aria-expanded') !== String(wantExpand)) button.click();
    const tick = () => {
      const cs = getComputedStyle(el);
      frames.push({
        t: performance.now() - started,
        h: parseFloat(cs.height),
        r: parseFloat(cs.borderRadius),
        w: el.getBoundingClientRect().width,
        s: cs.scale === 'none' ? 1 : parseFloat(cs.scale.split(' ')[0]),
        late: parseFloat(cs.getPropertyValue('--island-late')) || 0,
      });
      if (performance.now() - started < 620) requestAnimationFrame(tick);
      else resolve({ h0, r0, w0, frames });
    };
    requestAnimationFrame(tick);
  }), expand);
}

function settleMs(frames: Frames['frames'], target: number) {
  for (let index = 1; index < frames.length; index += 1) {
    if (Math.abs(frames[index].h - target) < 0.6 && Math.abs(frames[index - 1].h - target) < 0.6) {
      return Math.round(frames[index].t);
    }
  }
  return null;
}

for (const viewport of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
]) {
  test(`one scalar drives the shape ${viewport.width}px`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    mkdirSync(evidenceDir, { recursive: true });
    const { consoleErrors, pageErrors } = collectErrors(page);
    await bootWithPlayingTrack(page, viewport);

    const island = page.locator('.music-island');
    const closed = await island.boundingBox();
    expect(closed!.height).toBeCloseTo(COMPACT_HEIGHT, 1);

    const opening = await sampleToggle(page, true);
    const openingEnd = opening.frames[opening.frames.length - 1];

    /* Height, radius and width all read off --island-p, so their normalised
       progress must agree on every frame — this is what M1 failed (its corner
       was at 0.84 while the box was at 0.25). */
    const drift = opening.frames
      .filter((frame) => {
        const hp = (frame.h - opening.h0) / (EXPANDED_HEIGHT - opening.h0);
        return hp > 0.05 && hp < 0.95;
      })
      .map((frame) => {
        const hp = (frame.h - opening.h0) / (EXPANDED_HEIGHT - opening.h0);
        const rp = (frame.r - opening.r0) / (EXPANDED_RADIUS - opening.r0);
        return Math.abs(hp - rp);
      });
    expect(drift.length).toBeGreaterThan(3);
    expect(Math.max(...drift)).toBeLessThan(0.06);

    /* No overshoot in either dimension. */
    expect(Math.max(...opening.frames.map((frame) => frame.h))).toBeLessThanOrEqual(EXPANDED_HEIGHT + 0.5);
    expect(Math.min(...opening.frames.map((frame) => frame.r))).toBeGreaterThanOrEqual(COMPACT_RADIUS);
    expect(openingEnd.h).toBeCloseTo(EXPANDED_HEIGHT, 1);
    expect(openingEnd.r).toBeCloseTo(EXPANDED_RADIUS, 1);

    /* Width holds: the shell clamps the old 360 → 380 delta to ~10px at 390,
       and the island no longer asks for it at all. */
    for (const frame of opening.frames) expect(Math.abs(frame.w - opening.w0)).toBeLessThanOrEqual(1);

    /* Content is held back to the last 35%. */
    const lateStart = opening.frames.find((frame) => frame.late > 0.02);
    expect(lateStart).toBeTruthy();
    expect((lateStart!.h - opening.h0) / (EXPANDED_HEIGHT - opening.h0)).toBeGreaterThan(0.6);

    const opened = settleMs(opening.frames, EXPANDED_HEIGHT);
    expect(opened).not.toBeNull();
    expect(opened!).toBeGreaterThan(DURATION_MS * 0.55);
    expect(opened!).toBeLessThan(DURATION_MS * 1.35);

    /* Collapse: monotonic, and the swell never lifts the box back up. */
    const closing = await sampleToggle(page, false);
    const heights = closing.frames.map((frame) => frame.h);
    for (let index = 1; index < heights.length; index += 1) {
      expect(heights[index]).toBeLessThanOrEqual(heights[index - 1] + 0.6);
    }
    expect(Math.min(...closing.frames.map((frame) => frame.s))).toBeLessThan(0.99);
    expect(Math.min(...closing.frames.map((frame) => frame.s))).toBeGreaterThan(0.94);
    const closedAgain = settleMs(closing.frames, COMPACT_HEIGHT);
    expect(closedAgain).not.toBeNull();
    const finalBox = await island.boundingBox();
    expect(finalBox!.height).toBeCloseTo(COMPACT_HEIGHT, 1);
    expect(await island.evaluate((element) => getComputedStyle(element).borderRadius)).toBe(`${COMPACT_RADIUS}px`);

    writeFileSync(
      `${evidenceDir}${testInfo.project.name}-${viewport.width}-motion.json`,
      JSON.stringify({ opening, closing }, null, 2),
    );
    expectClean(pageErrors, consoleErrors);
  });
}

test('press feedback and mark morph', async ({ page }) => {
  test.setTimeout(90_000);
  const { consoleErrors, pageErrors } = collectErrors(page);
  await bootWithPlayingTrack(page, { width: 390, height: 844 });

  const play = page.locator('.music-island__play');
  const box = (await play.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(80);
  const pressed = await page.evaluate(() => {
    const island = document.querySelector('.music-island')!;
    return {
      button: getComputedStyle(island.querySelector('.music-island__play')!).scale,
      artwork: getComputedStyle(island.querySelector('.music-island__artwork')!).scale,
    };
  });
  expect(parseFloat(pressed.button)).toBeGreaterThan(0.955);
  expect(parseFloat(pressed.button)).toBeLessThan(0.985);
  expect(parseFloat(pressed.artwork)).toBeGreaterThan(0.97);
  expect(parseFloat(pressed.artwork)).toBeLessThan(0.99);
  await page.mouse.up();
  await page.waitForTimeout(220);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.music-island__play')!).scale)).toMatch(/^(1|none)$/);

  /* The mark is a shape change, not an icon swap: both halves keep two paths
     and the `d` values move through intermediate geometry. */
  const before = await page.evaluate(() => Array.from(document.querySelectorAll('.music-island__play path')).map((path) => path.getAttribute('d')));
  expect(before).toHaveLength(2);
  await play.click();
  await page.waitForTimeout(90);
  const during = await page.evaluate(() => Array.from(document.querySelectorAll('.music-island__play path')).map((path) => path.getAttribute('d')));
  await page.waitForTimeout(320);
  const after = await page.evaluate(() => Array.from(document.querySelectorAll('.music-island__play path')).map((path) => path.getAttribute('d')));
  expect(after).not.toEqual(before);
  expect(during).not.toEqual(before);
  expect(during).not.toEqual(after);
  expect(await page.locator('.music-island__play path').count()).toBe(2);
  expectClean(pageErrors, consoleErrors);
});

test('expanded header is symmetric and exposes one playback control', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  mkdirSync(`${evidenceDir}visual-p0/`, { recursive: true });
  const { consoleErrors, pageErrors } = collectErrors(page);
  const longName = 'm2b-a-very-long-song-title-that-must-stay-on-one-line.wav';
  await bootWithPlayingTrack(page, { width: 390, height: 844 }, longName);

  const island = page.locator('.music-island');
  const compactPlay = island.locator('.music-island__play');
  const expandedPlay = island.locator('.music-island__controls .is-primary');
  await expect(compactPlay).toBeVisible();
  await expect(compactPlay).toBeEnabled();
  await expect(expandedPlay).toHaveCount(1);

  await island.locator('.music-island__expand').click();
  await expect(compactPlay).toBeHidden();
  await expect(compactPlay).toBeDisabled();
  await expect(compactPlay).toHaveAttribute('aria-hidden', 'true');
  await expect(compactPlay).toHaveAttribute('tabindex', '-1');
  await expect(expandedPlay).toBeVisible();
  await expect(expandedPlay).toBeEnabled();
  await page.waitForTimeout(360);

  const geometry = await island.evaluate((element) => {
    const root = element.getBoundingClientRect();
    const artwork = element.querySelector('.music-island__artwork')!.getBoundingClientRect();
    const collapse = element.querySelector('.music-island__expand')!.getBoundingClientRect();
    const title = element.querySelector('.music-island__meta strong') as HTMLElement;
    const meta = element.querySelector('.music-island__meta')!.getBoundingClientRect();
    return {
      artworkInset: artwork.left - root.left,
      collapseInset: root.right - collapse.right,
      artworkWidth: artwork.width,
      artworkHeight: artwork.height,
      titleOverflow: title.scrollWidth > title.clientWidth,
      title: title.textContent,
      titleAttribute: title.getAttribute('title'),
      metaCenterDelta: Math.abs((meta.left + meta.width / 2) - (root.left + root.width / 2)),
      fallbackVisible: Boolean(element.querySelector('[data-artwork-slot="album"] > svg')),
    };
  });
  expect(Math.abs(geometry.artworkInset - geometry.collapseInset)).toBeLessThanOrEqual(2);
  expect(geometry.artworkWidth).toBeCloseTo(geometry.artworkHeight, 1);
  expect(geometry.artworkWidth).toBeCloseTo(44, 1);
  expect(geometry.metaCenterDelta).toBeLessThanOrEqual(3);
  expect(geometry.titleOverflow).toBe(true);
  expect(geometry.titleAttribute).toBe(geometry.title);
  expect(geometry.fallbackVisible).toBe(true);

  await island.screenshot({ path: `${evidenceDir}visual-p0/${testInfo.project.name}-390-expanded.png`, animations: 'disabled' });

  await island.locator('.music-island__expand').click();
  await expect(compactPlay).toBeVisible();
  await expect(compactPlay).toBeEnabled();
  await expect(island.locator('.music-island__expanded-content')).toHaveAttribute('aria-hidden', 'true');
  await expect(island.locator('.music-island__expanded-content')).toHaveAttribute('inert', '');
  await expect(island.locator('.music-island__expanded-content')).toHaveCSS('pointer-events', 'none');
  expectClean(pageErrors, consoleErrors);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('lands on the target with no displacement or scale', async ({ page }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await bootWithPlayingTrack(page, { width: 390, height: 844 });

    const island = page.locator('.music-island');
    expect(await island.evaluate((element) => getComputedStyle(element).transitionDuration)).toBe('0s');

    const frames = await sampleToggle(page, true);
    /* First sampled frame is already at the destination: no tween at all. */
    expect(frames.frames[0].h).toBeCloseTo(EXPANDED_HEIGHT, 1);
    expect(new Set(frames.frames.map((frame) => Math.round(frame.h))).size).toBe(1);
    expect(frames.frames.every((frame) => frame.s === 1)).toBe(true);

    const content = await page.locator('.music-island__expanded-content').evaluate((element) => {
      const style = getComputedStyle(element);
      return { translate: style.translate, opacity: style.opacity };
    });
    expect(content.translate === 'none' || content.translate === '0px').toBe(true);
    expect(parseFloat(content.opacity)).toBe(1);

    /* Press feedback is dropped under reduced motion too. */
    const play = page.locator('.music-island__play');
    const box = (await play.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(80);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.music-island__play')!).scale)).toMatch(/^(1|none)$/);
    await page.mouse.up();
  });
});

test('rapid toggles settle exactly and never stack frames', async ({ page }) => {
  test.setTimeout(90_000);
  const { consoleErrors, pageErrors } = collectErrors(page);
  await bootWithPlayingTrack(page, { width: 390, height: 500 });
  const island = page.locator('.music-island');
  const expand = page.locator('.music-island__expand');

  for (let index = 0; index < 12; index += 1) {
    await expand.click();
    await page.waitForTimeout(25);
  }
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await page.waitForTimeout(500);

  const state = await island.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      height: parseFloat(style.height),
      radius: style.borderRadius,
      p: element.style.getPropertyValue('--island-p'),
      late: element.style.getPropertyValue('--island-late'),
      swell: element.style.getPropertyValue('--island-swell'),
      scale: style.scale,
    };
  });
  expect(state.height).toBeCloseTo(COMPACT_HEIGHT, 1);
  expect(state.radius).toBe(`${COMPACT_RADIUS}px`);
  expect(parseFloat(state.p)).toBe(0);
  expect(parseFloat(state.late)).toBe(0);
  expect(state.swell).toBe('1.0000');
  expect(state.scale).toBe('1');
  expect(await page.locator('.music-island').count()).toBe(1);
  expect(await page.locator('.rune-top-island-mount').count()).toBe(1);
  expectClean(pageErrors, consoleErrors);
});

test('track change settles the artwork instead of cutting', async ({ page }) => {
  test.setTimeout(90_000);
  const { consoleErrors, pageErrors } = collectErrors(page);
  await bootWithPlayingTrack(page, { width: 390, height: 844 });
  await page.locator('.music-island__expand').click();
  await page.waitForTimeout(400);

  const before = await page.evaluate(() => window.__e2e_musicStore.getState().currentTrackId);
  await page.locator('.music-island__controls button[aria-label="下一首"]').click();
  await expect.poll(() => page.evaluate(() => window.__e2e_musicStore.getState().currentTrackId)).not.toBe(before);
  /* next() resets playback, so hasMusicSession goes false and the island leaves.
     That is the M1 visibility contract and M2B must not have changed it. */
  await expect(page.locator('.music-island')).toHaveCount(0);

  /* Record WAAPI calls so the settle is observed without racing a 240ms window. */
  await page.evaluate(() => {
    (window as unknown as { __m2bSettle: string[] }).__m2bSettle = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function patched(this: Element, ...args: unknown[]) {
      (window as unknown as { __m2bSettle: string[] }).__m2bSettle.push(String(this.className));
      return original.apply(this, args as [Keyframe[] | PropertyIndexedKeyframes | null, KeyframeAnimationOptions | number]);
    } as typeof Element.prototype.animate;
  });

  /* Resume the new track from the canonical music surface. */
  await page.locator('[data-tab-id="music"]').click();
  await page.locator('.lm-nav__btn:visible').filter({ hasText: '音樂庫' }).click();
  await page.locator('.rune-library__track').filter({ hasText: 'm2b-beta' }).last().click();
  await expect(page.locator('.mc-seek')).toBeEnabled();
  await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => window.__e2e_musicAudio.paused)).toBe(false);
  const returnHome = page.getByRole('link', { name: '返回首頁', exact: true });
  if (await returnHome.count()) await returnHome.click();
  else await page.locator('[data-tab-id="home"]').click();
  await expect(page.locator('.music-island')).toBeVisible();

  const settle = await page.evaluate(() => (window as unknown as { __m2bSettle: string[] }).__m2bSettle);
  expect(settle.some((name) => name.includes('music-island__artwork'))).toBe(true);
  expect(settle.some((name) => name.includes('music-island__meta'))).toBe(true);
  await expect(page.locator('.music-island__meta strong')).toContainText('m2b-beta');

  await page.waitForTimeout(420);
  const running = await page.evaluate(() => {
    const artwork = document.querySelector('.music-island__artwork')!;
    const meta = document.querySelector('.music-island__meta')!;
    return artwork.getAnimations().length + meta.getAnimations().length;
  });
  expect(running).toBe(0);
  expectClean(pageErrors, consoleErrors);
});

test('one audio element, one audio context, one island', async ({ page }) => {
  test.setTimeout(90_000);
  await countAudioContexts(page);
  await bootWithPlayingTrack(page, { width: 390, height: 844 });

  const contextsAfterBoot = await page.evaluate(() => window.__m2bContexts ?? 0);
  expect(contextsAfterBoot).toBeLessThanOrEqual(1);

  await page.locator('.music-island__expand').click();
  await page.waitForTimeout(350);
  /* Visual P0 retires the compact shortcut while expanded. Playback remains
     owned by the canonical lower transport; the hidden shortcut cannot fire. */
  const compactPlay = page.locator('.music-island__play');
  await expect(compactPlay).toBeHidden();
  await expect(compactPlay).toBeDisabled();
  await expect(compactPlay).toHaveAttribute('tabindex', '-1');
  await page.locator('.music-island__controls .is-primary').click();
  await page.locator('.music-island__controls .is-primary').click();
  await page.waitForTimeout(300);
  await page.locator('.music-island__expand').click();
  await page.waitForTimeout(350);

  expect(await page.evaluate(() => window.__m2bContexts ?? 0)).toBe(contextsAfterBoot);
  expect(await page.evaluate(() => window.__m2bAudio === window.__e2e_musicAudio)).toBe(true);
  expect(await page.locator('.music-island').count()).toBe(1);
  /* Two marks: the compact transport and the expanded primary control both keep
     the same two-path mark in the DOM (the expanded row is always rendered). */
  expect(await page.locator('.music-island__mark').count()).toBe(2);

  /* Cross-route continuity: the island hides on /music and comes back intact.
     Music routes own their bottom navigation, so leave through the page link. */
  await page.locator('[data-tab-id="chat"]').click();
  await expect(page.locator('.music-island')).toBeVisible();
  await page.locator('[data-tab-id="music"]').click();
  await expect(page.locator('.music-island')).toHaveCount(0);
  /* Return through history: the music surface owns its own navigation and its
     header re-renders under the cursor, which makes a link click racy. */
  await page.goBack({ waitUntil: 'commit' }).catch(() => {});
  await expect(page.locator('.music-island')).toBeVisible();
  expect(await page.evaluate(() => window.__m2bAudio === window.__e2e_musicAudio)).toBe(true);
  expect(await page.evaluate(() => window.__m2bContexts ?? 0)).toBe(contextsAfterBoot);
});

test('light and dark keep the island surface and geometry', async ({ page }) => {
  test.setTimeout(90_000);
  await bootWithPlayingTrack(page, { width: 390, height: 844 });
  const read = () => page.evaluate(() => {
    const island = document.querySelector('.music-island')!;
    const style = getComputedStyle(island);
    return {
      background: style.backgroundColor,
      color: style.color,
      height: parseFloat(style.height),
      radius: style.borderRadius,
      theme: document.documentElement.dataset.theme,
    };
  });

  const dark = await read();
  expect(dark.theme).toBe('dark');
  await page.getByRole('button', { name: '切換至淺色模式' }).first().click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
  await page.waitForTimeout(300);
  const light = await read();
  /* The island is a dark-glass surface in both themes by design; M2B must not
     have introduced a theme-dependent geometry. */
  expect(light.background).toBe(dark.background);
  expect(light.height).toBeCloseTo(dark.height, 1);
  expect(light.radius).toBe(dark.radius);

  await page.locator('.music-island__expand').click();
  await page.waitForTimeout(400);
  const lightOpen = await read();
  expect(lightOpen.height).toBeCloseTo(EXPANDED_HEIGHT, 1);
  expect(lightOpen.radius).toBe(`${EXPANDED_RADIUS}px`);
});
