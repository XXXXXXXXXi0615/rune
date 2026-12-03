import { expect, test, type Page } from '@playwright/test';
import { decodePng } from './helpers/png';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

/**
 * Login Pet Phase 1B — DSH animation pack (video).
 *
 * Contract: a fixed decorative layer above the wallpaper, draggable inside the
 * visible safe area, never over the form / inputs / primary CTA / dialogs, and
 * driven by the local WebM (Chromium/WebKit-test) or HEVC MOV (Safari) clips.
 * Pack licence + attribution: public/assets/login-pet/dsh/.
 */

const EVIDENCE_DIR = path.resolve('docs/reports/evidence/login-pet-phase1b');
mkdirSync(EVIDENCE_DIR, { recursive: true });

const VIEWPORTS = [
  { name: '320', width: 320, height: 700 },
  { name: '360', width: 360, height: 780 },
  { name: '390', width: 390, height: 844 },
  { name: '430', width: 430, height: 932 },
  { name: '1440', width: 1440, height: 900 },
] as const;

const LEGACY_PASSWORD_HASH = '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d';

type Rect = { x: number; y: number; width: number; height: number; right: number; bottom: number };

type Snapshot = {
  vw: number;
  vh: number;
  gateScrollTop: number;
  pet: Rect | null;
  char: Rect | null;
  petState: string | null;
  media: string | null;
  visibleClip: string | null;
  petSize: string | null;
  panel: Rect | null;
  theme: Rect | null;
  audio: Rect | null;
  cta: Rect | null;
  input: Rect | null;
  hit: Rect | null;
  credit: string | null;
  docOverflow: number;
};

async function boot(page: Page, options: { theme?: 'light' | 'dark'; returning?: boolean } = {}) {
  await page.addInitScript((config) => {
    // Seed once per tab, so reload assertions test product persistence rather
    // than re-applying the fixture.
    if (sessionStorage.getItem('__login_pet_1b_seeded')) return;
    sessionStorage.clear();
    sessionStorage.setItem('__login_pet_1b_seeded', '1');
    if (config.returning) {
      localStorage.setItem('lunartide_data', JSON.stringify({
        state: {
          auth: { authEnabled: true, onboardingComplete: true, username: 'QA', passwordHash: config.hash, isUnlocked: false },
          todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [],
        },
        version: 1,
      }));
    } else {
      localStorage.removeItem('lunartide_data');
    }
    localStorage.removeItem('lunartide-companion-pet-v1');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, { returning: Boolean(options.returning), hash: LEGACY_PASSWORD_HASH });
  await page.goto('/login');
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  if (options.theme) {
    if (await page.locator('html').getAttribute('data-theme') !== options.theme) {
      await page.getByTestId('rune-login-theme-toggle').click();
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme', options.theme);
  }
  await expect(page.getByTestId('login-pet')).toBeVisible();
  await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-state', 'idle');
}

async function snapshot(page: Page): Promise<Snapshot> {
  return page.evaluate(() => {
    const rect = (selector: string): Rect | null => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const box = element.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) return null;
      return {
        x: +box.x.toFixed(2), y: +box.y.toFixed(2), width: +box.width.toFixed(2), height: +box.height.toFixed(2),
        right: +box.right.toFixed(2), bottom: +box.bottom.toFixed(2),
      };
    };
    const pet = document.querySelector('[data-testid="login-pet"]');
    const charAttr = pet?.getAttribute('data-pet-char-rect');
    const char = charAttr
      ? (() => {
        const [x, y, width, height] = charAttr.split(',').map(Number);
        return { x, y, width, height, right: +(x + width).toFixed(2), bottom: +(y + height).toFixed(2) };
      })()
      : null;
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      gateScrollTop: Math.round(document.querySelector<HTMLElement>('.rune-login-gate')?.scrollTop ?? 0),
      pet: rect('[data-testid="login-pet"]'),
      char,
      petState: pet?.getAttribute('data-pet-state') ?? null,
      media: pet?.getAttribute('data-pet-media') ?? null,
      visibleClip: pet?.getAttribute('data-pet-visible-clip') ?? null,
      petSize: pet?.getAttribute('data-login-pet-size') ?? null,
      panel: rect('.rlg-panel'),
      theme: rect('.rlg-theme-toggle'),
      audio: rect('.rlg-audio-control'),
      cta: rect('.rlg-panel .rlg-cta'),
      input: rect('.rlg-panel input'),
      hit: rect('.login-pet__hit'),
      credit: document.querySelector('.rlg-pet-credit')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
      docOverflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
}

const overlaps = (a: Rect | null, b: Rect | null, pad = 0) => {
  if (!a || !b) return false;
  return a.x < b.right + pad && a.right > b.x - pad && a.y < b.bottom + pad && a.bottom > b.y - pad;
};

function assertPlacement(snap: Snapshot) {
  const char = snap.char!;
  expect(char).not.toBeNull();
  expect(char.x).toBeGreaterThanOrEqual(0);
  expect(char.y).toBeGreaterThanOrEqual(0);
  expect(char.right).toBeLessThanOrEqual(snap.vw + 0.5);
  expect(char.bottom).toBeLessThanOrEqual(snap.vh + 0.5);
  for (const surface of [snap.panel, snap.theme, snap.cta, snap.input, snap.audio]) {
    expect(overlaps(char, surface, 0), `pet overlaps ${JSON.stringify(surface)}`).toBe(false);
  }
  expect(snap.hit).not.toBeNull();
  const ratio = (snap.hit!.width * snap.hit!.height) / (snap.pet!.width * snap.pet!.height);
  expect(ratio).toBeLessThan(0.6);
}

async function charBox(page: Page) {
  const attr = await page.getByTestId('login-pet').getAttribute('data-pet-char-rect');
  expect(attr).toBeTruthy();
  const [x, y, width, height] = attr!.split(',').map(Number);
  return { x, y, width, height };
}

async function hitCenter(page: Page) {
  const box = await page.locator('.login-pet__hit').boundingBox();
  expect(box).not.toBeNull();
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
}

async function waitState(page: Page, state: string, timeout = 5_000) {
  await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-state', state, { timeout });
}

const pixelAt = (img: { width: number; channels: number; data: Buffer }, x: number, y: number) => {
  const index = (Math.round(y) * img.width + Math.round(x)) * img.channels;
  return [img.data[index], img.data[index + 1], img.data[index + 2]];
};

test.describe('Login Pet Phase 1B · DSH animation pack', () => {
  test('A · placement matrix never covers the login surfaces', async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    for (const viewport of VIEWPORTS) {
      for (const theme of ['light', 'dark'] as const) {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await boot(page, { theme });
        const snap = await snapshot(page);
        expect(snap.petSize).toBe(viewport.width < 768 ? '96' : '136');
        expect(snap.media).toBe('video');
        expect(snap.docOverflow).toBeLessThanOrEqual(1);
        assertPlacement(snap);
        await page.screenshot({
          path: path.join(EVIDENCE_DIR, `A-${viewport.name}-${theme}-${testInfo.project.name}.png`),
        });
        const cta = page.getByTestId('rune-create');
        await cta.scrollIntoViewIfNeeded();
        const ctaBox = await cta.boundingBox();
        const owned = await page.evaluate(({ x, y }) => {
          const element = document.elementFromPoint(x, y);
          return Boolean(element?.closest('[data-testid="rune-create"], .rlg-cta'));
        }, { x: ctaBox!.x + ctaBox!.width / 2, y: ctaBox!.y + ctaBox!.height / 2 });
        expect(owned).toBe(true);
        await page.evaluate(() => {
          document.querySelector<HTMLElement>('.rune-login-gate')?.scrollTo(0, 0);
        });
      }
    }
  });

  test('B · the clip is a real transparent animation in the right container', async ({ page, browserName }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page);
    const media = await page.evaluate(() => {
      const videos = [...document.querySelectorAll<HTMLVideoElement>('[data-testid="login-pet"] video')];
      const idle = videos.find(video => video.getAttribute('data-clip') === 'idle')!;
      return {
        count: videos.length,
        sources: videos.map(video => video.currentSrc.split('/').slice(-2).join('/')),
        idlePaused: idle.paused,
        idleReady: idle.readyState,
        idleSize: [idle.videoWidth, idle.videoHeight],
      };
    });
    // 4 system clips + 1 on-demand manual action clip (single active owner).
    expect(media.count).toBe(5);
    expect(media.idlePaused).toBe(false);
    expect(media.idleReady).toBeGreaterThanOrEqual(2);
    expect(media.idleSize).toEqual([640, 360]);
    const expected = browserName === 'webkit' ? 'mov/idle.mov' : 'webm/idle.webm';
    expect(media.sources[0]).toContain(expected);
    await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-visible-clip', 'idle');
    await expect(page.getByTestId('login-pet-video-idle')).toHaveCSS('opacity', '1');

    // Real motion: two frames of the character differ.
    const char = await charBox(page);
    const clip = { x: Math.round(char.x), y: Math.round(char.y), width: Math.round(char.width), height: Math.round(char.height) };
    const first = decodePng(await page.screenshot({ clip }));
    await page.waitForTimeout(700);
    const second = decodePng(await page.screenshot({ clip }));
    let changed = 0;
    for (let i = 0; i < first.data.length; i += 1) {
      if (Math.abs(first.data[i] - second.data[i]) > 6) changed += 1;
    }
    expect(changed).toBeGreaterThan(0.02 * first.data.length);

    // Real alpha: over a magenta page the frame corners stay magenta.
    await page.addStyleTag({ content: '.rlg-curious-wallpaper{display:none !important}.rune-login-gate{background:#ff00ff !important}' });
    await page.waitForTimeout(500);
    const shot = decodePng(await page.screenshot());
    const petBox = (await page.getByTestId('login-pet').boundingBox())!;
    const corner = pixelAt(shot, petBox.x + 4, petBox.y + 4);
    const lower = pixelAt(shot, petBox.x + 4, petBox.y + petBox.height - 5);
    const centre = pixelAt(shot, char.x + char.width / 2, char.y + char.height * 0.62);
    expect(corner[0]).toBeGreaterThan(240);
    expect(corner[2]).toBeGreaterThan(240);
    expect(corner[1]).toBeLessThan(20);
    expect(lower[0]).toBeGreaterThan(240);
    expect(lower[1]).toBeLessThan(20);
    const centreDist = Math.abs(centre[0] - 255) + Math.abs(centre[1]) + Math.abs(centre[2] - 255);
    expect(centreDist).toBeGreaterThan(60);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, `B-alpha-${testInfo.project.name}.png`) });
  });

  test('C · click plays the one-shot reaction and returns to idle', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page);
    const centre = await hitCenter(page);
    await page.mouse.click(centre.x, centre.y);
    await waitState(page, 'react', 3_000);
    await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-visible-clip', 'react', { timeout: 4_000 });
    const playing = await page.evaluate(() => {
      const video = document.querySelector<HTMLVideoElement>('[data-testid="login-pet-video-react"]')!;
      return { paused: video.paused, time: video.currentTime };
    });
    expect(playing.paused).toBe(false);
    expect(playing.time).toBeGreaterThanOrEqual(5);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, `C-react-${testInfo.project.name}.png`) });
    await waitState(page, 'idle', 6_000);
    await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-visible-clip', 'idle', { timeout: 4_000 });
    const idlePlaying = await page.evaluate(() => {
      const video = document.querySelector<HTMLVideoElement>('[data-testid="login-pet-video-idle"]')!;
      return !video.paused;
    });
    expect(idlePlaying).toBe(true);
  });

  test('D · drag threshold, drag clip, bounds, persistence', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page);
    const before = await charBox(page);
    const centre = await hitCenter(page);

    await page.mouse.move(centre.x, centre.y);
    await page.mouse.down();
    await page.mouse.move(centre.x + 3, centre.y + 2);
    await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-state', 'idle');
    await page.mouse.up();
    await waitState(page, 'react', 3_000);
    await waitState(page, 'idle', 6_000);
    const afterSmall = await charBox(page);
    expect(Math.abs(afterSmall.x - before.x)).toBeLessThan(3);
    expect(Math.abs(afterSmall.y - before.y)).toBeLessThan(3);

    await page.mouse.move(centre.x, centre.y);
    await page.mouse.down();
    await page.mouse.move(centre.x - 20, centre.y + 40, { steps: 4 });
    await waitState(page, 'drag', 3_000);
    await page.mouse.move(centre.x - 150, centre.y + 200, { steps: 10 });
    await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-visible-clip', 'drag', { timeout: 4_000 });
    const dragPlaying = await page.evaluate(() => {
      const video = document.querySelector<HTMLVideoElement>('[data-testid="login-pet-video-drag"]')!;
      return { paused: video.paused, time: video.currentTime };
    });
    expect(dragPlaying.paused).toBe(false);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, `D-drag-${testInfo.project.name}.png`) });
    await page.mouse.up();
    await waitState(page, 'idle', 3_000);
    const afterDrag = await charBox(page);
    expect(Math.abs(afterDrag.x - before.x) + Math.abs(afterDrag.y - before.y)).toBeGreaterThan(60);

    const snap = await snapshot(page);
    assertPlacement(snap);
    const stored = await page.evaluate(() => localStorage.getItem('lunartide-companion-pet-v1'));
    expect(stored).not.toBeNull();
    expect(JSON.parse(stored!).state.preferences.position.mobile).toBeTruthy();

    const far = await hitCenter(page);
    await page.mouse.move(far.x, far.y);
    await page.mouse.down();
    await page.mouse.move(far.x + 900, far.y + 900, { steps: 10 });
    await page.mouse.up();
    await waitState(page, 'idle', 3_000);
    const clamped = await snapshot(page);
    expect(clamped.char!.right).toBeLessThanOrEqual(clamped.vw - 7);
    expect(clamped.char!.bottom).toBeLessThanOrEqual(clamped.vh - 7);
    assertPlacement(clamped);

    const persisted = await charBox(page);
    await page.reload();
    await expect(page.getByTestId('login-pet')).toBeVisible();
    const restored = await charBox(page);
    expect(Math.abs(restored.x - persisted.x)).toBeLessThan(5);
    expect(Math.abs(restored.y - persisted.y)).toBeLessThan(5);
  });

  test('E · resize keeps the pet inside the frame', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await boot(page);
    expect((await snapshot(page)).petSize).toBe('136');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('login-pet')).toHaveAttribute('data-login-pet-size', '96');
    await page.waitForTimeout(200);
    assertPlacement(await snapshot(page));
    await page.setViewportSize({ width: 320, height: 700 });
    await page.waitForTimeout(200);
    assertPlacement(await snapshot(page));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(200);
    assertPlacement(await snapshot(page));
  });

  test('F · paw entry hides, shows, resets, and carries the pack attribution', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page);
    const initial = await charBox(page);

    // The old large settings panel is replaced by the paw entry + context menu.
    await page.getByTestId('login-pet-trigger').click();
    await expect(page.getByTestId('login-pet-menu')).toBeVisible();
    await page.getByTestId('login-pet-menu-info').click();
    const credit = await page.getByTestId('login-pet-menu-info-body').innerText();
    expect(credit).toContain('dsh-pet');
    expect(credit).toContain('CC BY-NC-SA 4.0');
    expect(credit).toContain('上善无形');
    await expect(page.getByTestId('login-pet-menu-info-body').locator('a')).toHaveAttribute('href', 'https://github.com/PC2005-cloud/dsh-pet');

    // Hide from the menu; the paw re-summons.
    await page.getByTestId('login-pet-menu-hide').click();
    await expect(page.getByTestId('login-pet')).toHaveCount(0);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, `F-hidden-${testInfo.project.name}.png`) });
    await page.getByTestId('login-pet-trigger').click();
    await expect(page.getByTestId('login-pet')).toBeVisible();

    // Drag, then reset from the menu.
    const centre = await hitCenter(page);
    await page.mouse.move(centre.x, centre.y);
    await page.mouse.down();
    await page.mouse.move(centre.x - 120, centre.y + 120, { steps: 8 });
    await page.mouse.up();
    await waitState(page, 'idle', 4_000);
    const moved = await charBox(page);
    await page.getByTestId('login-pet-trigger').click();
    await page.getByTestId('login-pet-menu-reset').click();
    await page.waitForTimeout(250);
    const reset = await charBox(page);
    expect(Math.abs(reset.x - moved.x) + Math.abs(reset.y - moved.y)).toBeGreaterThan(10);
    expect(Math.abs(reset.x - initial.x)).toBeLessThan(26);
    expect(Math.abs(reset.y - initial.y)).toBeLessThan(26);
    assertPlacement(await snapshot(page));
  });

  test('G · dialogs own the surface; the pet returns after cancel', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page);
    await page.getByTestId('rune-create').click();
    await expect(page.getByTestId('login-pet')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('login-pet')).toBeVisible({ timeout: 6_000 });
    await waitState(page, 'idle', 5_000);
  });

  test('H · codec failure falls back to the transparent still, and login stays usable', async ({ page }) => {
    await page.route('**/assets/login-pet/dsh/{webm,mov}/*', route => route.abort());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');
    await expect(page.locator('#pre-splash')).toHaveCount(0);
    await expect(page.getByTestId('login-pet')).toBeVisible();
    await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-media', 'poster', { timeout: 8_000 });
    await expect(page.getByTestId('login-pet-still')).toBeVisible();
    await expect(page.locator('[data-testid="login-pet"] video')).toHaveCount(0);
    const cta = page.getByTestId('rune-create');
    await expect(cta).toBeEnabled();
    await cta.click();
    await expect(page.getByTestId('login-pet')).toHaveCount(0);
    await expect(page.locator('.rlg-panel')).toBeVisible();
  });

  test('I · a fully missing asset pack never renders a broken pet or blocks login', async ({ page }) => {
    await page.route('**/assets/login-pet/dsh/**', route => route.abort());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');
    await expect(page.locator('#pre-splash')).toHaveCount(0);
    await expect(page.getByTestId('login-pet')).toHaveCount(0);
    await expect(page.getByTestId('rune-create')).toBeEnabled();
    await page.getByTestId('rune-create').click();
    await expect(page.locator('.rlg-panel')).toBeVisible();
  });

  test('J · look-around is scheduled, pauses while hidden, and respects Reduced Motion', async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page);
    await waitState(page, 'look', 24_000);
    await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-visible-clip', 'look', { timeout: 5_000 });
    await page.screenshot({ path: path.join(EVIDENCE_DIR, `J-look-${testInfo.project.name}.png`) });
    await waitState(page, 'idle', 8_000);

    await page.evaluate(() => {
      let hidden = false;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      (window as Window & { __setPetHidden?: (value: boolean) => void }).__setPetHidden = (value) => {
        hidden = value;
        document.dispatchEvent(new Event('visibilitychange'));
      };
      (window as Window & { __setPetHidden?: (value: boolean) => void }).__setPetHidden!(true);
    });
    await waitState(page, 'idle', 3_000);
    await page.waitForTimeout(10_000);
    await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-state', 'idle');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-media', 'poster', { timeout: 8_000 });
    await expect(page.locator('[data-testid="login-pet"] video')).toHaveCount(0);
    const animations = await page.evaluate(() => {
      const style = getComputedStyle(document.querySelector('.login-pet__still')!);
      return { animation: style.animationName, duration: style.animationDuration, transition: style.transitionDuration };
    });
    expect(animations.animation).toBe('none');
    expect(animations.duration).toBe('0s');
    expect(animations.transition).toBe('0s');
    await page.waitForTimeout(15_000);
    await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-state', 'idle');
  });

  test('K · no unexpected requests and no new storage key', async ({ page, browserName }) => {
    const requests: string[] = [];
    page.on('request', request => requests.push(request.url()));
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page);
    await page.waitForTimeout(800);
    const media = requests.filter(url => url.includes('/assets/login-pet/dsh/'));
    expect(media.length).toBeGreaterThan(0);
    for (const url of media) {
      expect(url).toMatch(browserName === 'webkit' ? /\/mov\/(idle|look|react|drag)\.mov$/ : /\/webm\/(idle|look|react|drag)\.webm$/);
    }
    const foreign = requests.filter((url) => {
      try { return new URL(url).hostname !== '127.0.0.1'; } catch { return false; }
    }).filter(url => !/fonts\.(googleapis|gstatic)\.com/.test(url));
    expect(foreign).toEqual([]);
    const keys = await page.evaluate(() => Object.keys(localStorage));
    expect(keys.filter(key => /login-pet|lunartide-login/i.test(key))).toEqual([]);
    expect(keys).toContain('lunartide-companion-pet-v1');
  });

  test('L · scrolling the gate never hides or buries the pet', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page);
    const gate = page.locator('.rune-login-gate');
    await page.getByTestId('rune-create').scrollIntoViewIfNeeded();
    await expect.poll(async () => (await snapshot(page)).gateScrollTop).toBeGreaterThan(80);
    await page.waitForTimeout(300);
    const scrolled = await snapshot(page);
    expect(scrolled.char!.y).toBeGreaterThanOrEqual(0);
    expect(scrolled.char!.bottom).toBeLessThanOrEqual(scrolled.vh);
    expect(overlaps(scrolled.char, scrolled.panel)).toBe(false);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, `L-scrolled-${testInfo.project.name}.png`) });
    await gate.evaluate(element => element.scrollTo(0, 0));
    await page.waitForTimeout(300);
    assertPlacement(await snapshot(page));
  });

  test('M · theme toggle and returning form stay usable', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page, { returning: true, theme: 'dark' });
    assertPlacement(await snapshot(page));
    await page.getByTestId('rune-login-theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    const input = page.getByTestId('rune-access-input');
    await expect(page.getByTestId('rune-enter')).toBeDisabled();
    await input.click();
    await page.keyboard.type('QA-PET-TEST-KEY');
    await expect(input).toHaveValue('QA-PET-TEST-KEY');
    await expect(page.getByTestId('rune-enter')).toBeEnabled();
    await input.fill('');
    await expect(page.getByTestId('rune-enter')).toBeDisabled();
    await expect(page.getByTestId('login-pet')).toBeVisible();
  });

  test('N · a real touch drag moves the pet', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'CDP touch dispatch is Chromium-only; touch tap is covered by O.');
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page);
    const before = await charBox(page);
    const centre = await hitCenter(page);
    const client = await page.context().newCDPSession(page);
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: centre.x, y: centre.y }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: centre.x - 40, y: centre.y + 60 }] });
    await page.waitForTimeout(80);
    await waitState(page, 'drag', 3_000);
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: centre.x - 150, y: centre.y + 170 }] });
    await page.waitForTimeout(80);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await waitState(page, 'idle', 4_000);
    const after = await charBox(page);
    expect(Math.abs(after.x - before.x) + Math.abs(after.y - before.y)).toBeGreaterThan(80);
  });

  test.describe('touch tap', () => {
    test.use({ hasTouch: true });
    test('O · a touch tap plays the reaction', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await boot(page);
      const centre = await hitCenter(page);
      await page.touchscreen.tap(centre.x, centre.y);
      await waitState(page, 'react', 4_000);
      await waitState(page, 'idle', 8_000);
    });
  });
});
