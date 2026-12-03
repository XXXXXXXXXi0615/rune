import { expect, test, type Page } from '@playwright/test';
import {
  COMPANION_HIT,
  COMPANION_HOST,
  COMPANION_PET,
  clickCompanion,
  companionBox,
  companionHitPoint,
  companionPersistedPosition,
  trackCompanionWrites,
} from './helpers/companion';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Companion-C1 — hit region + drag drop runtime closure.
 *
 * Two proven runtime defects are closed here:
 *  1. The transparent remainder of the Companion DOM rectangle intercepted
 *     unrelated controls / Pixel World hotspots (only ~7% of the default
 *     clawd-idle box is painted).
 *  2. A valid drag was visually accepted but a later safe-region pass could
 *     overwrite the accepted drop, making dragging look ineffective.
 *
 * Frozen guards: Pixel World assets/hotspots, MobileTabBar, H0B-1A slots,
 * H0C, Companion store schema, Settings UI and the lock-position setting are
 * all untouched.
 */

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
] as const;

const HOTSPOTS = [
  ['tidewatch-observatory', '/tidewatch'],
  ['rune-stash-cottage', '/stash'],
  ['moonlex-library', '/moonlex'],
  ['chat-moon-gate', '/chat'],
  ['music-hall', '/music'],
  ['calendar-tower', '/calendar'],
] as const;

async function boot(page: Page, path = '/', writeTracker = true, viewport: { width: number; height: number } = { width: 390, height: 844 }) {
  await page.setViewportSize(viewport);
  if (writeTracker) await trackCompanionWrites(page);
  await unlockWithDefaults(page);
  await page.goto(path);
  await prepareInteractiveApp(page);
  await expect(page.locator(COMPANION_HOST)).toBeVisible();
  await expect(page.locator(COMPANION_PET)).toBeAttached();
  return readCompanion(page);
}

function readCompanion(page: Page) {
  return page.evaluate(() => {
    const pet = document.querySelector<HTMLElement>('.companion-pet');
    const hit = document.querySelector<HTMLElement>('[data-testid="companion-hit"]');
    const host = document.querySelector<HTMLElement>('[data-testid="companion-pet-host"]');
    if (!pet || !host) return null;
    const box = pet.getBoundingClientRect();
    return {
      locked: host.getAttribute('data-companion-locked'),
      asset: host.getAttribute('data-companion-rendered-asset'),
      position: {
        x: Number(host.getAttribute('data-companion-position-x')),
        y: Number(host.getAttribute('data-companion-position-y')),
      },
      box: { left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height },
      petPointerEvents: getComputedStyle(pet).pointerEvents,
      hitPointerEvents: hit ? getComputedStyle(hit).pointerEvents : null,
      hitBounds: hit?.getAttribute('data-companion-hit-bounds') ?? null,
      hitRect: hit ? (() => { const r = hit.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; })() : null,
    };
  });
}

/** Hit-test a grid over the Companion box together with the rendered alpha of the same points. */
function probeHitVersusPixels(page: Page) {
  return page.evaluate(async () => {
    const pet = document.querySelector<HTMLElement>('.companion-pet')!;
    const hit = document.querySelector<HTMLElement>('[data-testid="companion-hit"]')!;
    const image = pet.querySelector('img');
    await image?.decode().catch(() => undefined);
    const box = pet.getBoundingClientRect();
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(box.width);
    canvas.height = Math.ceil(box.height);
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    let alpha: Uint8ClampedArray | null = null;
    if (image && image.naturalWidth > 0) {
      const scale = Math.min(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
      const drawnWidth = image.naturalWidth * scale;
      const drawnHeight = image.naturalHeight * scale;
      context.drawImage(image, (canvas.width - drawnWidth) / 2, canvas.height - drawnHeight, drawnWidth, drawnHeight);
      alpha = context.getImageData(0, 0, canvas.width, canvas.height).data;
    }
    const hitBox = hit.getBoundingClientRect();
    // The resize grip is a separate always-visible control with its own small
    // hit area; it is not part of the transparent-box contract under test.
    const grip = pet.querySelector<HTMLElement>('.companion-pet__resize-handle');
    const gripBox = grip?.getBoundingClientRect();
    const inGrip = (x: number, y: number) => Boolean(gripBox && x >= gripBox.left - 1 && x <= gripBox.right + 1 && y >= gripBox.top - 1 && y <= gripBox.bottom + 1);
    const step = 3;
    const result = { painted: 0, paintedOutsideHit: [] as Array<{ x: number; y: number }>, blockedOutsideHit: [] as Array<{ x: number; y: number }> };
    for (let y = 1; y < box.height; y += step) {
      for (let x = 1; x < box.width; x += step) {
        const clientX = box.left + x;
        const clientY = box.top + y;
        const target = document.elementFromPoint(clientX, clientY);
        const ownedByHit = Boolean(target && (target === hit || hit.contains(target)));
        const sampleX = Math.min(canvas.width - 1, Math.round(x));
        const sampleY = Math.min(canvas.height - 1, Math.round(y));
        const alphaValue = alpha ? alpha[(sampleY * canvas.width + sampleX) * 4 + 3] : 0;
        const painted = alphaValue > 16;
        if (painted) {
          result.painted += 1;
          // The declared bounds are the union over every animation frame, so a
          // single frame may legally leave parts of them unpainted; only the
          // "painted but not interactive" direction is a defect.
          if (!ownedByHit) result.paintedOutsideHit.push({ x: Math.round(x), y: Math.round(y) });
        }
        const outsideHit = clientX < hitBox.left - 1.5 || clientX > hitBox.right + 1.5 || clientY < hitBox.top - 1.5 || clientY > hitBox.bottom + 1.5;
        if (outsideHit && !painted && !inGrip(clientX, clientY) && target && (target === pet || pet.contains(target))) {
          result.blockedOutsideHit.push({ x: Math.round(x), y: Math.round(y) });
        }
      }
    }
    return result;
  });
}

/**
 * Every position-bearing write from the first write of `accepted` onwards must
 * carry exactly `accepted`. Unrelated store ticks also persist this key, so the
 * raw write count is noisy; the contract under test is "never rewritten".
 */
async function expectNoRewriteAfter(page: Page, accepted: { x: number; y: number }, label: string) {
  const writes = await page.evaluate(() => (window as Window & { __companionC1Writes?: Array<{ t: number; position: { x: number; y: number } | null }> }).__companionC1Writes ?? []);
  const encoded = JSON.stringify(accepted);
  const first = writes.findIndex((write) => write.position !== null && JSON.stringify(write.position) === encoded);
  expect(first, `${label} the accepted position must be written`).toBeGreaterThanOrEqual(0);
  const later = writes.slice(first).filter((write) => write.position !== null);
  expect(later.map((write) => JSON.stringify(write.position)), `${label} accepted drop must never be rewritten`).toEqual(Array.from({ length: later.length }, () => encoded));
}

test.describe('Companion-C1 hit region', () => {
  test('A. transparent box is click-through, painted character owns pointer input', async ({ page }) => {
    const errors = collectErrors(page);
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      await trackCompanionWrites(page);
      await unlockWithDefaults(page);
      await page.goto('/');
      await prepareInteractiveApp(page);
      const companion = await readCompanion(page);
      expect(companion, `${viewport.width}px companion must render`).not.toBeNull();
      expect(companion!.locked).toBe('false');
      expect(companion!.petPointerEvents, `${viewport.width}px box must be click-through`).toBe('none');
      expect(companion!.hitPointerEvents).toBe('auto');

      // Declared bounds and the rendered hit element agree.
      const [left, top, right, bottom] = companion!.hitBounds!.split(',').map(Number);
      expect(companion!.hitRect!.width).toBeCloseTo((right - left) * companion!.box.width, 0);
      expect(companion!.hitRect!.height).toBeCloseTo((bottom - top) * companion!.box.height, 0);
      expect(companion!.hitRect!.left - companion!.box.left).toBeCloseTo(left * companion!.box.width, 0);
      expect(companion!.hitRect!.top - companion!.box.top).toBeCloseTo(top * companion!.box.height, 0);
      // The region is a strict part of the box: transparent area really exists.
      expect(companion!.hitRect!.width).toBeLessThan(companion!.box.width * 0.99);

      const probe = await probeHitVersusPixels(page);
      expect(probe.painted, `${viewport.width}px must sample painted pixels`).toBeGreaterThan(0);
      expect(probe.paintedOutsideHit, `${viewport.width}px painted pixels must stay interactive: ${JSON.stringify(probe.paintedOutsideHit.slice(0, 6))}`).toEqual([]);
      expect(probe.blockedOutsideHit, `${viewport.width}px transparent pixels outside the region must reach the page: ${JSON.stringify(probe.blockedOutsideHit.slice(0, 6))}`).toEqual([]);

      // Functional pass-through: a control placed under a transparent corner of
      // the box receives the click.
      const clicked = await page.evaluate(() => {
        const pet = document.querySelector<HTMLElement>('.companion-pet')!;
        const box = pet.getBoundingClientRect();
        const probeButton = document.createElement('button');
        probeButton.type = 'button';
        probeButton.textContent = 'probe';
        probeButton.dataset.testid = 'c1-passthrough-probe';
        probeButton.style.cssText = `position:fixed;left:${box.left + 4}px;top:${box.top + 4}px;width:12px;height:12px;z-index:1;padding:0;`;
        document.body.appendChild(probeButton);
        return { left: box.left + 10, top: box.top + 10 };
      });
      await page.evaluate(() => {
        const probeButton = document.querySelector('[data-testid="c1-passthrough-probe"]')!;
        probeButton.addEventListener('click', () => { (window as Window & { __c1ProbeClicks?: number }).__c1ProbeClicks = ((window as Window & { __c1ProbeClicks?: number }).__c1ProbeClicks ?? 0) + 1; });
      });
      await page.mouse.click(clicked.left, clicked.top);
      const received = await page.evaluate(() => (window as Window & { __c1ProbeClicks?: number }).__c1ProbeClicks ?? 0);
      await page.evaluate(() => document.querySelector('[data-testid="c1-passthrough-probe"]')?.remove());
      expect(received, `${viewport.width}px control under transparent area must receive the click`).toBe(1);
    }
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('B. per-visual bounds: switching visual moves the interactive region', async ({ page }) => {
    // Desktop width: a plain tap opens the compact menu there (mobile long-presses).
    await boot(page, '/', false, { width: 1440, height: 900 });
    const before = await readCompanion(page);
    await clickCompanion(page);
    const menu = page.getByTestId('companion-menu');
    await expect(menu).toBeVisible();
    await menu.getByRole('button', { name: '更換形象' }).click();
    await menu.getByRole('radio', { name: 'happy', exact: true }).click();
    await expect(page.locator(COMPANION_HOST)).toHaveAttribute('data-companion-rendered-asset', 'clawd-happy');
    const after = await readCompanion(page);
    expect(after!.hitBounds).not.toBe(before!.hitBounds);
    const [leftBefore] = before!.hitBounds!.split(',').map(Number);
    const [leftAfter] = after!.hitBounds!.split(',').map(Number);
    expect(leftAfter, 'clawd-happy paints wider than clawd-idle').toBeLessThan(leftBefore);
    const happyProbe = await probeHitVersusPixels(page);
    expect(happyProbe.painted, 'clawd-happy must paint sampled pixels').toBeGreaterThan(0);
    expect(happyProbe.paintedOutsideHit).toEqual([]);
    expect(happyProbe.blockedOutsideHit).toEqual([]);
  });

  test('C. visible-character drag: accepted drop is rendered, persisted and never rewritten', async ({ page }) => {
    const errors = collectErrors(page);
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      await trackCompanionWrites(page);
      await unlockWithDefaults(page);
      await page.goto('/');
      await prepareInteractiveApp(page);
      await expect(page.locator(COMPANION_PET)).toBeAttached();
      // Let the boot-time maintenance settle before the measured window opens.
      await page.waitForTimeout(500);
      await page.evaluate(() => { ((window as Window & { __companionC1Writes?: unknown[] }).__companionC1Writes ?? ([] as unknown[])).length = 0; });

      const start = await companionHitPoint(page);
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await expect(page.locator(COMPANION_PET)).toHaveClass(/is-dragging/);
      await page.mouse.move(start.x - viewport.width * 0.3, start.y - 180, { steps: 8 });
      await page.mouse.up();
      await expect(page.locator(COMPANION_PET)).not.toHaveClass(/is-dragging/);

      const accepted = await readCompanion(page);
      const persisted = await companionPersistedPosition(page);
      expect(persisted, `${viewport.width}px drop must persist`).not.toBeNull();
      expect(accepted!.position.x).toBeCloseTo(persisted!.x, 3);
      expect(accepted!.position.y).toBeCloseTo(persisted!.y, 3);
      expect(Math.abs(accepted!.position.x), `${viewport.width}px drop must actually move`).toBeGreaterThan(0.01);

      // One accepted drop: nothing rewrites it afterwards.
      await expect.poll(async () => (await companionPersistedPosition(page))?.x).toBeCloseTo(persisted!.x, 6);
      await expectNoRewriteAfter(page, { x: persisted!.x, y: persisted!.y }, `${viewport}px`);

      // No post-release jump.
      const samples: Array<{ x: number; y: number }> = [];
      for (let index = 0; index < 6; index += 1) {
        const box = await companionBox(page);
        samples.push({ x: Math.round(box.x * 100) / 100, y: Math.round(box.y * 100) / 100 });
        await page.waitForTimeout(110);
      }
      expect(new Set(samples.map((sample) => `${sample.x},${sample.y}`)).size, `${viewport.width}px must not jump after release`).toBe(1);

      // Reload restores the accepted position.
      const before = await companionBox(page);
      await page.reload();
      await prepareInteractiveApp(page);
      await expect(page.locator(COMPANION_PET)).toBeAttached();
      await page.waitForTimeout(400);
      const after = await companionBox(page);
      expect(Math.abs(after.x - before.x), `${viewport.width}px reload must restore the accepted drop`).toBeLessThanOrEqual(1.5);
      expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1.5);
    }
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('D. unsafe drop settles once, deterministically, and the settle is what persists', async ({ page }) => {
    const errors = collectErrors(page);
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      await trackCompanionWrites(page);
      await unlockWithDefaults(page);
      await page.goto('/');
      await prepareInteractiveApp(page);
      await expect(page.locator(COMPANION_PET)).toBeAttached();
      // Let the boot-time maintenance settle before the measured window opens.
      await page.waitForTimeout(500);
      await page.evaluate(() => { ((window as Window & { __companionC1Writes?: unknown[] }).__companionC1Writes ?? ([] as unknown[])).length = 0; });

      // Drop the companion straight onto the protected navigation bar.
      const target = await page.evaluate(() => {
        const dock = document.querySelector<HTMLElement>('.mobile-tab-bar, .desktop-sidebar, .system-top-bar');
        const box = (dock ?? document.querySelector<HTMLElement>('.app-main')!).getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      });
      const start = await companionHitPoint(page);
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(target.x, target.y, { steps: 8 });
      await page.mouse.up();

      const settled = await readCompanion(page);
      const persisted = await companionPersistedPosition(page);
      expect(persisted).not.toBeNull();
      expect(settled!.position.x).toBeCloseTo(persisted!.x, 3);
      expect(settled!.position.y).toBeCloseTo(persisted!.y, 3);

      // The settled box must be free of a hard overlap with the protected bar.
      const clearance = await page.evaluate(() => {
        const pet = document.querySelector<HTMLElement>('.companion-pet')!.getBoundingClientRect();
        const dock = document.querySelector<HTMLElement>('.mobile-tab-bar, .desktop-sidebar, .system-top-bar')!.getBoundingClientRect();
        const overlap = Math.max(0, Math.min(pet.right, dock.right) - Math.max(pet.left, dock.left))
          * Math.max(0, Math.min(pet.bottom, dock.bottom) - Math.max(pet.top, dock.top));
        return { overlap, pet: { y: pet.top, bottom: pet.bottom }, dockTop: dock.top };
      });
      expect(clearance.overlap, `${viewport.width}px must not rest on the protected bar`).toBe(0);

      // Settles once: the settled position is written and never rewritten.
      await expectNoRewriteAfter(page, { x: persisted!.x, y: persisted!.y }, `${viewport}px settle`);
      const stable: Array<string> = [];
      for (let index = 0; index < 6; index += 1) {
        const box = await companionBox(page);
        stable.push(`${Math.round(box.x)},${Math.round(box.y)}`);
        await page.waitForTimeout(110);
      }
      expect(new Set(stable).size, `${viewport.width}px settle must be final`).toBe(1);

      // Deterministic: the same illegal drop resolves to the same place again.
      await page.evaluate(() => {
        const raw = JSON.parse(localStorage.getItem('lunartide-companion-pet-v1')!);
        delete raw.state.preferences.routePresentation['/'];
        localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify(raw));
      });
      await page.reload();
      await prepareInteractiveApp(page);
      await expect(page.locator(COMPANION_PET)).toBeAttached();
      await page.waitForTimeout(400);
      const repeat = await companionPersistedPosition(page);
      void repeat;
      await page.evaluate(() => { ((window as Window & { __companionC1Writes?: unknown[] }).__companionC1Writes ?? ([] as unknown[])).length = 0; });
      const start2 = await companionHitPoint(page);
      await page.mouse.move(start2.x, start2.y);
      await page.mouse.down();
      await page.mouse.move(target.x, target.y, { steps: 8 });
      await page.mouse.up();
      const repeatSettled = await companionPersistedPosition(page);
      // Pointer input carries sub-pixel variation between two gestures, so the
      // repeatability contract is expressed in pixels (the exact-input fixed
      // point is covered by the resolver unit tests).
      const travelX = Math.max(1, viewport.width - settled!.box.width);
      const travelY = Math.max(1, viewport.height - settled!.box.width - (viewport.width < 768 ? 88 : 12));
      expect(Math.abs((repeatSettled!.x - settled!.position.x) * travelX), 'the same illegal drop must settle at the same place (x)').toBeLessThanOrEqual(1.5);
      expect(Math.abs((repeatSettled!.y - settled!.position.y) * travelY), 'the same illegal drop must settle at the same place (y)').toBeLessThanOrEqual(1.5);
    }
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('E. Pixel World hotspots are actionable on the first frame after the reproducing scroll', async ({ page }) => {
    const errors = collectErrors(page);
    const overlapSamples: string[] = [];
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await unlockWithDefaults(page);
      await page.goto('/');
      await prepareInteractiveApp(page);
      await expect(page.getByTestId('rune-pixel-world')).toHaveAttribute('data-art-state', 'available');

      // Scroll and hit-test inside ONE evaluate: no rAF callback and no
      // relocation pass can run in between, so this is the first actionable
      // frame — the exact moment H0B-2 saw `.companion-pet` swallow the tap.
      const firstFrame = await page.evaluate((hotspotIds) => {
        const main = document.querySelector<HTMLElement>('.app-main')!;
        main.scrollTop = main.scrollHeight;
        const pet = document.querySelector<HTMLElement>('.companion-pet');
        const petBox = pet?.getBoundingClientRect();
        const hit = document.querySelector<HTMLElement>('[data-testid="companion-hit"]')?.getBoundingClientRect();
        return hotspotIds.map((id) => {
          const spot = document.querySelector<HTMLElement>(`[data-hotspot-id="${id}"]`);
          if (!spot) return { id, present: false as const };
          const box = spot.getBoundingClientRect();
          const x = box.left + box.width / 2;
          const y = box.top + box.height / 2;
          if (y < 0 || y >= innerHeight || x < 0 || x >= innerWidth) return { id, present: true as const, offscreen: true };
          const target = document.elementFromPoint(x, y);
          const paintedCovers = hit ? !(hit.right < x || hit.left > x || hit.bottom < y || hit.top > y) : null;
          return {
            id, present: true as const, offscreen: false, paintedCovers,
            actionable: Boolean(target?.closest('.rune-world-hotspot') === spot),
            target: target ? String(target.className).slice(0, 40) : null,
            petBoxOverlap: petBox ? !(petBox.right < box.left || petBox.left > box.right || petBox.bottom < box.top || petBox.top > box.bottom) : false,
          };
        });
      }, HOTSPOTS.map(([id]) => id));

      for (const spot of firstFrame) {
        if (!spot.present || spot.offscreen) continue;
        expect(spot.actionable, `${viewport.width}px ${spot.id} must be the first-frame hit target (got ${spot.target})`).toBe(true);
        expect(spot.paintedCovers, `${viewport.width}px ${spot.id} centre must not sit on painted Clawd pixels`).toBe(false);
      }

      // The fix must be exercised, not trivially green: the companion has to be
      // mounted and unlocked while the hotspots are tested.
      expect(await page.locator(COMPANION_PET).count(), `${viewport.width}px companion must be mounted`).toBe(1);
      expect(await page.locator(COMPANION_HOST).getAttribute('data-companion-locked')).toBe('false');

      // And they navigate through the Companion layer.
      for (const [id, route] of HOTSPOTS) {
        await page.locator(`[data-hotspot-id="${id}"]`).click();
        await expect(page).toHaveURL(new RegExp(`${route}$`));
        await page.goBack();
        await prepareInteractiveApp(page);
        await expect(page.getByTestId('rune-pixel-world')).toHaveAttribute('data-art-state', 'available');
      }
      overlapSamples.push(...firstFrame
        .filter((spot) => spot.present && !spot.offscreen && spot.petBoxOverlap)
        .map((spot) => `${viewport.width}:${spot.id}`));
    }
    // Non-vacuity: somewhere in the matrix the companion box must actually have
    // covered a hotspot centre — the reproduced H0B-2 situation stays live, and
    // only the hit region lets the tap through.
    expect(overlapSamples, 'expected at least one live box/hotspot overlap, got none').not.toEqual([]);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('F. locked companion stays display-only and never intercepts', async ({ page }) => {
    const errors = collectErrors(page);
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await trackCompanionWrites(page);
      await unlockWithDefaults(page);
      await page.addInitScript(() => {
        const raw = JSON.parse(localStorage.getItem('lunartide-companion-pet-v1') || '{}');
        raw.state = raw.state ?? {};
        raw.state.preferences = { ...(raw.state.preferences ?? {}), pinned: true };
        raw.version = 6;
        localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify(raw));
      });
      await page.goto('/');
      await prepareInteractiveApp(page);
      const companion = await readCompanion(page);
      expect(companion!.locked).toBe('true');
      expect(companion!.petPointerEvents).toBe('none');
      expect(companion!.hitPointerEvents, 'locked companion exposes no interactive region').toBeNull();
      expect(await page.locator('[data-testid="companion-hit"]').count()).toBe(0);

      const before = await companionBox(page);
      const beforePosition = await companionPersistedPosition(page);
      // Only the pointer window is measured: a locked companion still avoids
      // page obstacles on boot, which is pre-existing behaviour outside this
      // contract.
      await page.evaluate(() => { ((window as Window & { __companionC1Writes?: unknown[] }).__companionC1Writes ?? ([] as unknown[])).length = 0; });
      const point = { x: before.x + before.width / 2, y: before.y + before.height * 0.8 };
      await page.mouse.move(point.x, point.y);
      await page.mouse.down();
      await page.mouse.move(point.x - 120, point.y - 160, { steps: 6 });
      await page.mouse.up();
      const after = await companionBox(page);
      expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1);
      expect(await companionPersistedPosition(page)).toEqual(beforePosition);
      // No write may carry a position inside the pointer window.
      const lockedWrites = await page.evaluate(() => (window as Window & { __companionC1Writes?: Array<{ position: { x: number; y: number } | null }> }).__companionC1Writes ?? []);
      expect(lockedWrites.filter((write) => write.position !== null), 'locked companion must not write a position').toEqual([]);
      expect(await page.locator(COMPANION_PET).getAttribute('class')).toContain('is-locked');
    }
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('G. route visibility matrix is unchanged', async ({ page }) => {
    await boot(page, '/');
    const matrix: Array<{ route: string; expected: 'host' | 'hidden' | 'none' }> = [
      { route: '/', expected: 'host' },
      { route: '/chat', expected: 'host' },
      { route: '/calendar', expected: 'hidden' },
      { route: '/settings', expected: 'none' },
      { route: '/journal', expected: 'host' },
      { route: '/stash', expected: 'host' },
      { route: '/music', expected: 'none' },
    ];
    for (const { route, expected } of matrix) {
      await page.goto(route);
      await prepareInteractiveApp(page);
      const hosts = await page.locator(COMPANION_HOST).count();
      if (expected === 'none') {
        expect(hosts, `${route} must not mount the companion`).toBe(0);
        continue;
      }
      expect(hosts, `${route} must mount the companion`).toBe(1);
      const visibility = await page.locator(COMPANION_PET).evaluate((node) => {
        const host = node.closest('[data-testid="companion-pet-host"]') as HTMLElement;
        return { pet: getComputedStyle(node).visibility, host: getComputedStyle(host).visibility };
      });
      if (expected === 'hidden') {
        expect(visibility.host, `${route} companion must be visually hidden`).toBe('hidden');
      } else {
        expect(visibility.host, `${route} companion must be visible`).toBe('visible');
        expect(await page.locator(COMPANION_HIT).count(), `${route} must expose the hit region`).toBe(1);
      }
    }
  });
});
