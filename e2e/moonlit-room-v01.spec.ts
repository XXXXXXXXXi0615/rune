import { expect, test, type Page } from '@playwright/test';

/* Layout C reopen 2026-11-16: opening camera is full-fit on a loft-aspect
   stage (no forced pan). Dialogue and portrait sit below the room. */
import { mkdirSync } from 'node:fs';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/moonlit-room-v01';
const ROOM = '[data-testid="moonlit-room"]';
const RUNE = '[data-testid="moonlit-room-rune"]';
const DIALOGUE = '[data-testid="moonlit-room-dialogue"]';

async function openRoom(page: Page, width: number, height = width <= 430 ? 844 : 900) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.getByTestId('home-map-entry').click();
  const room = page.locator(ROOM);
  await expect(room).toBeVisible();
  await expect(room).toHaveAttribute('data-art-state', 'ready', { timeout: 15000 });
  await expect.poll(async () => page.locator('.moonlit-room__stage').evaluate((el) => {
    const node = el as HTMLElement;
    const rect = node.getBoundingClientRect();
    return Math.abs(rect.width - node.offsetWidth) < 0.75 && Math.abs(rect.height - node.offsetHeight) < 0.75;
  })).toBe(true);
  return room;
}

async function geometry(page: Page) {
  return page.evaluate(() => {
    const pick = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) };
    };
    const image = document.querySelector<HTMLImageElement>('.moonlit-room__art');
    return {
      stage: pick('.moonlit-room__stage')!,
      scene: pick('.moonlit-room__scene')!,
      rune: pick('.moonlit-room__rune')!,
      image: pick('.moonlit-room__art')!,
      natural: image ? { width: image.naturalWidth, height: image.naturalHeight } : null,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      zoomOutDisabled: (document.querySelector('[aria-label="縮小場景"]') as HTMLButtonElement | null)?.disabled ?? null,
    };
  });
}

test.beforeAll(() => { mkdirSync(EVIDENCE, { recursive: true }); });

test.describe('Moonlit Room v0.1', () => {
  test('the supplied loft fills every viewport without cover-cropping the frame', async ({ page, browserName }) => {
    const errors = collectErrors(page);
    for (const width of [360, 390, 430, 1440]) {
      const room = await openRoom(page, width);
      // The camera frames on the first measured layout; wait for it, not for a timer.
      await expect.poll(async () => {
        const probe = await geometry(page);
        return probe.scene.height > 0 && Math.abs(probe.scene.height - probe.stage.height) <= 1;
      }).toBe(true);
      const box = await geometry(page);
      expect(box.natural, 'ground-floor bitmap is the supplied 1499×1049 artwork').toEqual({ width: 1499, height: 1049 });
      // Layout C: opening camera is full-fit. Scene matches the loft-aspect stage; no forced pan.
      expect(Math.abs(box.scene.height - box.stage.height), `letterbox height at ${width}`).toBeLessThanOrEqual(2);
      expect(Math.abs(box.scene.width - box.stage.width), `crop width at ${width}`).toBeLessThanOrEqual(2);
      expect(box.overflowX, `horizontal overflow at ${width}`).toBeLessThanOrEqual(0);
      expect(box.zoomOutDisabled, `already at full-fit on open at ${width}`).toBe(true);
      // Rune is a readable actor, not a thumbnail and not a giant. Hit box stays >= 44px.
      const ratio = box.rune.height / box.stage.height;
      expect(ratio).toBeGreaterThan(.16);
      expect(ratio).toBeLessThan(.3);
      expect(box.rune.height, `Rune hit height at ${width}`).toBeGreaterThanOrEqual(44);
      expect(box.rune.width, `Rune hit width at ${width}`).toBeGreaterThanOrEqual(44);
      // Rune stands inside the visible slice on first paint.
      expect(box.rune.x + box.rune.width / 2).toBeGreaterThan(box.stage.x);
      expect(box.rune.x + box.rune.width / 2).toBeLessThan(box.stage.x + box.stage.width);
      if (width === 390 || width === 1440) {
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${EVIDENCE}/${browserName}-${width}-scene.png` });
      }
      await page.getByRole('button', { name: '關閉房間' }).click();
      await expect(page.locator(ROOM)).toHaveCount(0);
      expectClean(errors.pageErrors, errors.consoleErrors);
    }
  });

  test('Rune opens the dialogue: chat, headpat and looking around all respond', async ({ page, browserName }) => {
    const errors = collectErrors(page);
    await openRoom(page, 390);
    const rune = page.locator(RUNE);
    const line = page.locator('[data-testid="moonlit-room-line"]');

    await rune.click();
    const dialogue = page.locator(DIALOGUE);
    await expect(dialogue).toBeVisible();
    await expect(dialogue.getByText('Rune', { exact: true })).toBeVisible();
    const greeting = await line.innerText();
    expect(greeting.length).toBeGreaterThan(6);
    await expect(page.locator(ROOM)).toHaveAttribute('data-dialogue', 'open');
    await expect(page.locator(ROOM)).toHaveAttribute('data-mood', /talking|idle/);
    await expect(dialogue).toHaveCSS('opacity', '1');
    await page.screenshot({ path: `${EVIDENCE}/${browserName}-390-dialogue.png` });

    await dialogue.getByRole('button', { name: '聊聊天' }).click();
    await expect(line).not.toHaveText(greeting);
    const chatted = await line.innerText();
    expect(chatted).not.toBe(greeting);

    await dialogue.getByRole('button', { name: '摸摸頭' }).click();
    // Catch the reaction mid-bounce: it settles in 900 ms.
    await page.waitForTimeout(140);
    await page.screenshot({ path: `${EVIDENCE}/${browserName}-390-headpat.png` });
    await expect(page.locator(ROOM)).toHaveAttribute('data-mood', 'headpat');
    await expect(page.locator('.moonlit-room__sparkle')).toHaveCount(1);
    const patted = await line.innerText();
    const headpatPool = await page.evaluate(async () => (await import('/src/features/home/moonlitRoom.ts')).ROOM_LINES.headpat as string[]);
    expect(headpatPool.length).toBeGreaterThan(1);
    expect(headpatPool).toContain(patted);
    expect(patted).not.toBe(chatted);

    await dialogue.getByRole('button', { name: '先看看房間' }).click();
    await expect(dialogue).toHaveCount(0);
    await expect(page.locator(ROOM)).toHaveAttribute('data-dialogue', 'closed');

    // At full-fit the camera cannot pan. Zoom in first, then a drag should move the scene.
    await page.getByRole('button', { name: '放大場景' }).click();
    await expect(page.getByRole('button', { name: '縮小場景' })).toBeEnabled();
    const before = (await geometry(page)).scene;
    const stage = (await geometry(page)).stage;
    // Start on open floor left of the sofa: the sofa hotspot covers the middle.
    await page.mouse.move(stage.x + stage.width * .25, stage.y + stage.height * .60);
    await page.mouse.down();
    await page.mouse.move(stage.x + stage.width * .25 - 120, stage.y + stage.height * .60, { steps: 10 });
    await page.mouse.up();
    const after = (await geometry(page)).scene;
    expect(after.x).not.toBe(before.x);

    // Reopen and close with the ✕, then with Escape (scene must stay open).
    await rune.click();
    await expect(dialogue).toBeVisible();
    await dialogue.getByRole('button', { name: '結束對話' }).click();
    await expect(dialogue).toHaveCount(0);
    await expect(rune).toBeFocused();
    await rune.click();
    await expect(dialogue).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialogue).toHaveCount(0);
    await expect(page.locator(ROOM)).toBeVisible();
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('camera, zoom and keyboard work and Rune keeps the same scene anchor', async ({ page }) => {
    const errors = collectErrors(page);
    await openRoom(page, 390);
    const first = await geometry(page);

    // Layout C opens at full-fit, so zoom-out is already disabled.
    await expect(page.getByRole('button', { name: '縮小場景' })).toBeDisabled();
    expect(first.scene.width).toBeLessThanOrEqual(first.stage.width + 1);
    expect(first.scene.height).toBeLessThanOrEqual(first.stage.height + 1);

    await page.getByRole('button', { name: '放大場景' }).click();
    await expect.poll(async () => (await geometry(page)).scene.width).toBeGreaterThan(first.scene.width);

    // Keyboard pan on the stage.
    await page.locator('.moonlit-room__stage').focus();
    const beforeKey = (await geometry(page)).scene.x;
    await page.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await geometry(page)).scene.x).not.toBe(beforeKey);

    // Rune stays tappable after all that: Enter opens the dialogue.
    await page.locator(RUNE).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator(DIALOGUE)).toBeVisible();
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('the legacy world map is untouched and remains the rollback surface', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await prepareInteractiveApp(page);
    const assets = await page.evaluate(async () => {
      const urls = ['/assets/home/rune-world/day.png', '/assets/home/rune-world/night.png', '/assets/home/moonlit-room/moonlit-loft.jpg'];
      return Promise.all(urls.map(async (url) => {
        const response = await fetch(url, { method: 'HEAD' });
        return { url, ok: response.ok, type: response.headers.get('content-type') };
      }));
    });
    for (const asset of assets) {
      expect(asset.ok, `${asset.url} must stay on disk`).toBe(true);
      expect(asset.type).toMatch(/^image\//);
    }
    const mode = await page.evaluate(async () => {
      const module = await import('/src/features/home/homeSceneMode.ts');
      return { mode: module.HOME_SCENE_MODE, label: module.HOME_SCENE_LABEL, entry: module.HOME_SCENE_ENTRY, close: module.HOME_SCENE_CLOSE };
    });
    expect(mode).toEqual({ mode: 'room', label: '月光房間', entry: '回到房間', close: '關閉房間' });

    await page.goto('/');
    await prepareInteractiveApp(page);
    const entry = page.getByTestId('home-map-entry');
    await expect(entry).toContainText('回到房間');
    await entry.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${EVIDENCE}/${test.info().project.name}-390-home-entry.png` });
    await entry.click();
    await expect(page.locator(ROOM)).toBeVisible();
    // The retired map surface must not be mounted while the room owns the overlay.
    await expect(page.getByTestId('rune-pixel-world')).toHaveCount(0);
  });

  test('reduced motion and reduced transparency keep the scene readable', async ({ page, browserName }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    if (browserName === 'chromium') {
      const client = await page.context().newCDPSession(page);
      await client.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
    }
    const errors = collectErrors(page);
    await openRoom(page, 390);
    await page.locator(RUNE).click();
    const dialogue = page.locator(DIALOGUE);
    await expect(dialogue).toBeVisible();
    const style = await dialogue.evaluate((element) => {
      const computed = getComputedStyle(element);
      return { animation: computed.animationName, background: computed.backgroundColor, filter: computed.backdropFilter };
    });
    expect(style.animation).toBe('none');
    if (browserName === 'chromium') {
      expect(style.background).toBe('rgb(26, 32, 56)');
      expect(style.filter === 'none' || style.filter === '').toBe(true);
    }
    await expect(page.locator('[data-testid="moonlit-room-line"]')).not.toHaveText('');
    await page.screenshot({ path: `${EVIDENCE}/${browserName}-390-reduced.png` });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('closing the room returns the Home surface to normal operation', async ({ page }) => {
    const errors = collectErrors(page);
    await openRoom(page, 390);
    await page.getByRole('button', { name: '關閉房間' }).click();
    await expect(page.locator(ROOM)).toHaveCount(0);
    const entry = page.getByTestId('home-map-entry');
    await expect(entry).toBeVisible();
    await entry.click();
    await expect(page.locator(ROOM)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator(ROOM)).toHaveCount(0);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
});
