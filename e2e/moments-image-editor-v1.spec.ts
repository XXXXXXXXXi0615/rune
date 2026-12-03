import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const IMAGE = 'public/assets/navigation/rune-chat-moon-orb.png';
const EVIDENCE = 'docs/reports/evidence/moments-image-editor-v1';

async function boot(page: Page, width = 390) {
  await page.setViewportSize({ width, height: width <= 430 ? 844 : 900 });
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('moments-editor-reset')) {
      indexedDB.deleteDatabase('lunartide-moments-v1');
      sessionStorage.setItem('moments-editor-reset', '1');
    }
  });
  await page.goto('/chat/moments');
  await prepareInteractiveApp(page);
  await page.getByRole('button', { name: /發一條動態|發第一條/ }).first().click();
}

async function openEditor(page: Page) {
  await page.locator('input[type=file][multiple]').setInputFiles(IMAGE);
  await expect(page.locator('.moments-compose-preview')).toHaveCount(1);
  await page.getByRole('button', { name: '調整圖片 1' }).click();
  const editor = page.getByRole('dialog', { name: '圖片編輯器' });
  await expect(editor).toBeVisible();
  return editor;
}

test('renders brush, mosaic, text and sticker into the canonical published asset', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await boot(page, 390);
  await page.getByLabel('動態內容').fill('Image editor v1 synthetic acceptance');
  const editor = await openEditor(page);
  await page.screenshot({ path: `${EVIDENCE}/${testInfo.project.name}-390-editor-before.png` });
  const workspace = editor.locator('.mie-workspace');
  const box = await workspace.boundingBox();
  if (!box) throw new Error('Image editor workspace unavailable');

  await editor.getByRole('button', { name: '貼圖', exact: true }).click();
  await editor.getByRole('button', { name: '加入star貼圖' }).click();
  await expect(editor.getByRole('button', { name: '選取貼圖' })).toBeVisible();
  await editor.getByRole('button', { name: '文字', exact: true }).click();
  await editor.getByLabel('新增文字內容').fill('Rune');
  await editor.getByRole('button', { name: '加入', exact: true }).click();
  await editor.getByLabel('編輯文字內容').fill('Rune Editor');
  await editor.getByLabel('文字對齊').getByRole('button', { name: '靠左' }).click();

  await editor.getByRole('button', { name: '畫筆', exact: true }).click();
  await page.mouse.move(box.x + box.width * .22, box.y + box.height * .28);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .58, box.y + box.height * .38, { steps: 8 });
  await page.mouse.up();
  const afterBrush = await editor.locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL().length);
  expect(afterBrush).toBeGreaterThan(100);

  await editor.getByRole('button', { name: '馬賽克', exact: true }).click();
  await page.mouse.move(box.x + box.width * .42, box.y + box.height * .45);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .7, box.y + box.height * .62, { steps: 8 });
  await page.mouse.up();
  await expect(editor.getByRole('button', { name: '復原' })).toBeEnabled();
  await editor.getByRole('button', { name: '復原' }).click();
  await expect(editor.getByRole('button', { name: '重做' })).toBeEnabled();
  await editor.getByRole('button', { name: '重做' }).click();

  await editor.getByRole('button', { name: '裁切', exact: true }).click();
  await editor.getByRole('button', { name: '4:5' }).click();
  await editor.locator('.mie-range').filter({ hasText: '圖片縮放' }).locator('input').fill('1.25');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${EVIDENCE}/${testInfo.project.name}-390-editor.png` });
  await editor.getByRole('button', { name: '完成', exact: true }).click();
  await expect(editor).toHaveCount(0);
  const editedPreview = page.locator('.moments-compose-preview img');
  await expect(editedPreview).toBeVisible();
  expect(await editedPreview.getAttribute('src')).toMatch(/^blob:/);

  await page.getByRole('button', { name: '發佈', exact: true }).click();
  const post = page.locator('.moment-post').filter({ hasText: 'Image editor v1 synthetic acceptance' });
  await expect(post).toBeVisible();
  const published = post.locator('.moment-media-cell img');
  await expect(published).toBeVisible();
  const dimensions = await published.evaluate(async (image: HTMLImageElement) => {
    await image.decode();
    return { width: image.naturalWidth, height: image.naturalHeight, source: image.src };
  });
  expect(dimensions.width / dimensions.height).toBeCloseTo(.8, 1);
  expect(dimensions.source).toMatch(/^blob:/);
  const canonical = await page.evaluate(async () => {
    const storeUrl = performance.getEntriesByType('resource').map(entry => entry.name).find(name => name.includes('/src/features/moments/store.ts')) ?? '/src/features/moments/store.ts';
    const assetsUrl = performance.getEntriesByType('resource').map(entry => entry.name).find(name => name.includes('/src/store/assets.ts')) ?? '/src/store/assets.ts';
    const { useMomentsStore } = await import(storeUrl);
    const { getAsset } = await import(assetsUrl);
    const post = useMomentsStore.getState().posts.find((entry: { text: string }) => entry.text === 'Image editor v1 synthetic acceptance');
    const assetId = post?.media[0]?.assetId;
    const asset = assetId ? await getAsset(assetId) : undefined;
    return { assetId, type: asset?.type, size: asset?.size };
  });
  expect(canonical.assetId).toBeTruthy();
  expect(canonical.type).toMatch(/^image\/(?:png|webp)$/);
  expect(canonical.size).toBeGreaterThan(100);
  await post.getByRole('button', { name: '開啟圖片 1，共 1 張' }).click();
  await expect(page.getByRole('dialog', { name: '圖片檢視器' }).locator('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.locator('.moment-post').filter({ hasText: 'Image editor v1 synthetic acceptance' }).locator('.moment-media-cell img')).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('keeps each upload independent and protects dirty editor work', async ({ page }) => {
  await boot(page, 430);
  await page.locator('input[type=file][multiple]').setInputFiles([IMAGE, IMAGE]);
  await expect(page.locator('.moments-compose-preview')).toHaveCount(2);
  const originalSources = await page.locator('.moments-compose-preview img').evaluateAll(images => images.map(image => image.getAttribute('src')));
  await page.getByRole('button', { name: '調整圖片 1' }).click();
  const editor = page.getByRole('dialog', { name: '圖片編輯器' });
  await editor.getByRole('button', { name: '貼圖', exact: true }).click();
  await editor.getByRole('button', { name: '加入heart貼圖' }).click();
  await editor.getByRole('button', { name: '取消', exact: true }).click();
  const confirm = page.getByRole('alertdialog', { name: '放棄圖片編輯？' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: '繼續編輯' }).click();
  await expect(editor.getByRole('button', { name: '選取貼圖' })).toBeVisible();
  await editor.getByRole('button', { name: '完成', exact: true }).click();
  await expect(editor).toHaveCount(0);
  const sources = await page.locator('.moments-compose-preview img').evaluateAll(images => images.map(image => image.getAttribute('src')));
  expect(sources[0]).not.toBe(originalSources[0]);
  expect(sources[1]).toBe(originalSources[1]);
});

for (const width of [360, 390, 430, 1440]) {
  test(`${width}px editor remains reachable without horizontal overflow`, async ({ page }, testInfo) => {
    await boot(page, width);
    const editor = await openEditor(page);
    await expect(editor.getByRole('button', { name: '完成', exact: true })).toBeVisible();
    await expect(editor.getByRole('navigation', { name: '圖片工具' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    // Let the compositor drop the composer tiles underneath before capturing.
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${EVIDENCE}/${testInfo.project.name}-${width}.png` });
  });
}

test('render failure leaves the editor and draft intact', async ({ page }) => {
  await boot(page, 390);
  const editor = await openEditor(page);
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    (window as Window & { __restoreToBlob?: () => void }).__restoreToBlob = () => { HTMLCanvasElement.prototype.toBlob = original; };
    HTMLCanvasElement.prototype.toBlob = function (callback) { callback(null); };
  });
  await editor.getByRole('button', { name: '完成', exact: true }).click();
  await expect(editor.getByRole('alert')).toContainText('圖片輸出失敗');
  await expect(editor).toBeVisible();
  await page.evaluate(() => (window as Window & { __restoreToBlob?: () => void }).__restoreToBlob?.());
});

/* ------------------------------------------------------------------ *
 * Gestures, pixel truth and persistence beyond the original smoke set *
 * ------------------------------------------------------------------ */

type Box = { x: number; y: number; width: number; height: number };

/** Two-pointer gesture with real PointerEvents, so both engines exercise the same handler. */
async function syntheticPinch(page: Page, box: Box, start: number[][], end: number[][], steps = 6) {
  await page.evaluate(({ box, start, end, steps }) => {
    const stage = document.querySelector('.mie-workspace');
    if (!stage) throw new Error('image editor stage missing');
    const at = (point: number[]) => [box.x + box.width * point[0]!, box.y + box.height * point[1]!] as const;
    const fire = (type: string, id: number, point: number[], primary: boolean) => {
      const [clientX, clientY] = at(point);
      stage.dispatchEvent(new PointerEvent(type, {
        pointerId: id, pointerType: 'touch', isPrimary: primary, bubbles: true, cancelable: true,
        button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX, clientY,
      }));
    };
    fire('pointerdown', 41, start[0]!, true);
    fire('pointerdown', 42, start[1]!, false);
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      fire('pointermove', 41, start[0]!.map((value, index) => value + (end[0]![index]! - value) * t), true);
      fire('pointermove', 42, start[1]!.map((value, index) => value + (end[1]![index]! - value) * t), false);
    }
    fire('pointerup', 41, end[0]!, true);
    fire('pointerup', 42, end[1]!, false);
  }, { box, start, end, steps });
}

async function canvasSignature(page: Page) {
  return page.locator('.mie-workspace canvas').evaluate((canvas: HTMLCanvasElement) => {
    const context = canvas.getContext('2d')!;
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let hash = 0;
    for (let index = 0; index < data.length; index += 97) hash = (hash * 31 + data[index]!) % 2147483647;
    return hash;
  });
}

/**
 * Compares published assets straight out of the canonical owner. Rendering the
 * bitmap is the only way to tell a real pixel operation from a preview mask:
 * the mosaic image and the untouched image are encoded identically, so any row
 * difference outside the stroke is encoder noise.
 */
async function publishedComparison(page: Page, text: string) {
  return page.evaluate(async (label: string) => {
    const find = (needle: string, fallback: string) =>
      performance.getEntriesByType('resource').map(entry => entry.name).find(name => name.includes(needle)) ?? fallback;
    const { useMomentsStore } = await import(find('/src/features/moments/store.ts', '/src/features/moments/store.ts'));
    const { getAsset } = await import(find('/src/store/assets.ts', '/src/store/assets.ts'));
    const post = useMomentsStore.getState().posts.find((entry: { text: string }) => entry.text === label);
    if (!post?.media?.length) return null;
    const rasters: Array<{ width: number; height: number; data: Uint8ClampedArray; type: string }> = [];
    for (const item of post.media) {
      const blob = await getAsset(item.assetId);
      if (!blob) continue;
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(bitmap, 0, 0);
      rasters.push({ width: bitmap.width, height: bitmap.height, type: blob.type, data: context.getImageData(0, 0, bitmap.width, bitmap.height).data });
    }
    if (rasters.length < 3) return null;
    const [mosaic, plain, texted] = rasters;
    const mad = (a: typeof mosaic, b: typeof mosaic, row: number) => {
      const height = Math.min(a.height, b.height);
      const y0 = Math.round(height * row / 10), y1 = Math.round(height * (row + 1) / 10);
      let total = 0, count = 0;
      for (let y = y0; y < y1; y += 1) {
        for (let x = 0; x < Math.min(a.width, b.width); x += 1) {
          const i = (y * a.width + x) * 4, j = (y * b.width + x) * 4;
          total += Math.abs(a.data[i]! - b.data[j]!) + Math.abs(a.data[i + 1]! - b.data[j + 1]!) + Math.abs(a.data[i + 2]! - b.data[j + 2]!);
          count += 3;
        }
      }
      return Number((total / Math.max(1, count)).toFixed(2));
    };
    const rows = Array.from({ length: 10 }, (_unused, index) => mad(mosaic, plain, index));
    const pink = (raster: typeof mosaic) => {
      let hits = 0;
      const x0 = Math.round(raster.width * .36), x1 = Math.round(raster.width * .64);
      const y0 = Math.round(raster.height * .29), y1 = Math.round(raster.height * .41);
      for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) {
        const i = (y * raster.width + x) * 4;
        if (Math.abs(raster.data[i]! - 240) <= 52 && Math.abs(raster.data[i + 1]! - 107) <= 52 && Math.abs(raster.data[i + 2]! - 114) <= 52) hits += 1;
      }
      return hits;
    };
    return {
      rows,
      hottestRow: rows.indexOf(Math.max(...rows)),
      rowNoise: [...rows].sort((a, b) => a - b)[5]!,
      pink: rasters.map(pink),
      types: rasters.map(raster => raster.type),
      sizes: rasters.map(raster => [raster.width, raster.height]),
    };
  }, text);
}

test.describe('gestures', () => {
  /** The sticker painted on top at the centre of the stage; both start at .5/.5. */
  const topSticker = (editor: import('@playwright/test').Locator) => editor.locator('.mie-workspace').evaluate(stage => {
    const rect = stage.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return hit?.closest('.mie-object')?.querySelector('path')?.getAttribute('d')?.slice(0, 14) ?? '';
  });

  test('pinch scales and rotates the selected sticker, and layer order stays editable', async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, 390);
    const editor = await openEditor(page);
    await editor.getByRole('button', { name: '貼圖', exact: true }).click();

    await editor.getByRole('button', { name: '加入star貼圖' }).click();
    const star = await topSticker(editor);
    expect(star).not.toBe('');

    // A second sticker lands on top, 下移 puts it back underneath.
    await editor.getByRole('button', { name: '加入heart貼圖' }).click();
    await expect.poll(() => topSticker(editor)).not.toBe(star);
    await editor.getByRole('button', { name: '下移', exact: true }).click();
    await expect.poll(() => topSticker(editor)).toBe(star);

    // The heart is still the selected layer, now first in paint order.
    const selected = editor.locator('.mie-object.is-sticker').first();
    const box = (await editor.locator('.mie-workspace').boundingBox())!;
    const before = await selected.evaluate(element => getComputedStyle(element).transform);
    await syntheticPinch(page, box, [[.3, .5], [.7, .5]], [[.42, .42], [.58, .58]]);
    await expect.poll(() => selected.evaluate(element => getComputedStyle(element).transform)).not.toBe(before);
    const matrix = await selected.evaluate(element => new DOMMatrixReadOnly(getComputedStyle(element).transform));
    expect(matrix.a).toBeLessThan(.95); // scaled down
    await expect(editor.getByText('旋轉').locator('input')).not.toHaveValue('0');

    await editor.getByRole('button', { name: '删除', exact: true }).click();
    await expect(editor.getByRole('button', { name: '選取貼圖' })).toHaveCount(1);
    await expect.poll(() => topSticker(editor)).toBe(star);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('crop pans, pinches and keeps every aspect ratio inside the stage', async ({ page }) => {
    await boot(page, 390);
    const editor = await openEditor(page);
    const ratio = () => editor.locator('.mie-workspace').evaluate(element => {
      const rect = element.getBoundingClientRect();
      return Number((rect.width / rect.height).toFixed(3));
    });
    await editor.getByRole('button', { name: '裁切', exact: true }).click();

    // 4:5 creates overflow, which is the only state where panning is meaningful.
    await editor.getByRole('button', { name: '4:5' }).click();
    expect(await ratio()).toBeCloseTo(.8, 1);
    const box = (await editor.locator('.mie-workspace').boundingBox())!;
    const before = await canvasSignature(page);
    await page.mouse.move(box.x + box.width * .5, box.y + box.height * .5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * .28, box.y + box.height * .62, { steps: 10 });
    await page.mouse.up();
    await expect.poll(() => canvasSignature(page)).not.toBe(before);

    // Two fingers zoom the crop instead of dragging a sticker.
    const zoom = editor.locator('.mie-range').filter({ hasText: '圖片縮放' }).locator('input');
    expect(await zoom.inputValue()).toBe('1');
    await syntheticPinch(page, box, [[.35, .5], [.65, .5]], [[.2, .5], [.8, .5]]);
    await expect.poll(async () => Number(await zoom.inputValue())).toBeGreaterThan(1);

    expect(await ratio()).toBeCloseTo(.8, 1);
    await editor.getByRole('button', { name: '1:1', exact: true }).click();
    expect(await ratio()).toBeCloseTo(1, 1);
    await editor.getByRole('button', { name: 'Original', exact: true }).click();
    expect(await ratio()).toBeCloseTo(1, 1); // the synthetic orb is square
    await page.screenshot({ path: `${EVIDENCE}/crop-portrait.png` });
  });
});

test('objects drag with one finger, crop gestures ignore them, and text metrics match the output', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page, 390);
  const editor = await openEditor(page);
  await editor.getByRole('button', { name: '貼圖', exact: true }).click();
  await editor.getByRole('button', { name: '加入star貼圖' }).click();
  const sticker = editor.getByRole('button', { name: '選取貼圖' });
  const before = await sticker.evaluate(element => ({ left: (element as HTMLElement).style.left, top: (element as HTMLElement).style.top }));
  // The panel height changes per tool, so measure the stage after the switch.
  const stage = (await editor.locator('.mie-workspace').boundingBox())!;
  const stickerBox = (await sticker.boundingBox())!;
  await page.mouse.move(stickerBox.x + stickerBox.width / 2, stickerBox.y + stickerBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width * .62, stage.y + stage.height * .58, { steps: 10 });
  await page.mouse.up();
  const readBox = () => sticker.evaluate(element => ({ left: Number.parseFloat((element as HTMLElement).style.left), top: Number.parseFloat((element as HTMLElement).style.top) }));
  await expect.poll(readBox).not.toEqual({ left: 50, top: 50 });
  expect(Number.parseFloat(before.left)).toBeCloseTo(50, 0);
  const after = await readBox();
  expect(after.left).toBeCloseTo(62, 0);
  expect(after.top).toBeCloseTo(58, 0);

  // Crop gestures must pan the photo, never the sticker sitting on top of it.
  await editor.getByRole('button', { name: '裁切', exact: true }).click();
  const kept = await sticker.evaluate(element => ({ left: (element as HTMLElement).style.left, top: (element as HTMLElement).style.top }));
  // Zoom first: at 1× a square photo already covers the frame and has no slack to pan.
  await editor.locator('.mie-range').filter({ hasText: '圖片縮放' }).locator('input').fill('1.5');
  const signature = await canvasSignature(page);
  const cropBox = (await editor.locator('.mie-workspace').boundingBox())!;
  await page.mouse.move(cropBox.x + cropBox.width * .6, cropBox.y + cropBox.height * .56);
  await page.mouse.down();
  await page.mouse.move(cropBox.x + cropBox.width * .4, cropBox.y + cropBox.height * .4, { steps: 10 });
  await page.mouse.up();
  expect(await sticker.evaluate(element => ({ left: (element as HTMLElement).style.left, top: (element as HTMLElement).style.top }))).toEqual(kept);
  expect(await canvasSignature(page)).not.toBe(signature);

  // Text is sized from the same stage-relative metrics the renderer uses.
  await editor.getByRole('button', { name: '文字', exact: true }).click();
  await editor.getByLabel('新增文字內容').fill('Parity');
  await editor.getByRole('button', { name: '加入', exact: true }).click();
  const metrics = await editor.locator('.mie-object.is-text').evaluate(element => {
    const style = getComputedStyle(element);
    const fontSize = Number.parseFloat(style.fontSize);
    const stage = element.closest('.mie-workspace')!.getBoundingClientRect();
    const minSide = Math.min(stage.width, stage.height);
    const context = document.createElement('canvas').getContext('2d')!;
    context.font = `700 ${fontSize}px system-ui, sans-serif`;
    return {
      fontSize, minSide,
      domWidth: element.getBoundingClientRect().width,
      expectedWidth: context.measureText('Parity').width + 2 * .28 * fontSize,
      strokeWidth: Number.parseFloat(style.getPropertyValue('-webkit-text-stroke-width') || '0'),
    };
  });
  expect(metrics.fontSize).toBeCloseTo(metrics.minSide * .08, 1);
  expect(Math.abs(metrics.domWidth - metrics.expectedWidth)).toBeLessThan(4);
  expect(metrics.strokeWidth).toBeCloseTo(1.5 * metrics.minSide / 220, 1);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test.describe('touch surface', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('a real two-finger touch scales and rotates the sticker', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'CDP multi-touch is Chromium-only; pointer parity is covered above');
    await boot(page, 390);
    const editor = await openEditor(page);
    await editor.getByRole('button', { name: '貼圖', exact: true }).click();
    await editor.getByRole('button', { name: '加入star貼圖' }).click();
    const sticker = editor.getByRole('button', { name: '選取貼圖' });
    const box = (await editor.locator('.mie-workspace').boundingBox())!;
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const client = await page.context().newCDPSession(page);
    const points = (a: [number, number], b: [number, number]) => [{ x: a[0], y: a[1], id: 1 }, { x: b[0], y: b[1], id: 2 }];
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points([cx - 70, cy], [cx + 70, cy]) });
    for (let step = 1; step <= 5; step += 1) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points([cx - 70, cy], [cx + 70 - step * 14, cy + step * 14]) });
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => sticker.evaluate(element => getComputedStyle(element).transform)).not.toBe('matrix(1, 0, 0, 1, -39, -36.328125)');
    const matrix = await sticker.evaluate(element => new DOMMatrixReadOnly(getComputedStyle(element).transform));
    expect(matrix.a).toBeLessThan(1);
    expect(matrix.b).not.toBe(0); // rotation applied
    await page.screenshot({ path: `${EVIDENCE}/${browserName}-390-sticker-touch.png` });
  });
});

test.describe('pixel truth', () => {
  test('mosaic rewrites output pixels and never pixelates the text above it', async ({ page }) => {
    const errors = collectErrors(page);
    const label = 'Mosaic pixel proof';
    await boot(page, 390);
    await page.getByLabel('動態內容').fill(label);
    const drawBand = async (editor: import('@playwright/test').Locator) => {
      await editor.getByRole('button', { name: '馬賽克', exact: true }).click();
      const box = (await editor.locator('.mie-workspace').boundingBox())!;
      await page.mouse.move(box.x + box.width * .08, box.y + box.height * .35);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * .92, box.y + box.height * .35, { steps: 14 });
      await page.mouse.up();
    };

    // Three identical uploads: mosaic only, untouched, text over mosaic.
    await page.locator('input[type=file][multiple]').setInputFiles([IMAGE, IMAGE, IMAGE]);
    await expect(page.locator('.moments-compose-preview')).toHaveCount(3);

    await page.getByRole('button', { name: '調整圖片 1' }).click();
    const mosaicOnly = page.getByRole('dialog', { name: '圖片編輯器' });
    await drawBand(mosaicOnly);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${EVIDENCE}/mosaic-preview.png` });
    await mosaicOnly.getByRole('button', { name: '完成', exact: true }).click();
    await expect(mosaicOnly).toHaveCount(0);

    // Image 2 stays untouched: it is the encoder-matched control.

    await page.getByRole('button', { name: '調整圖片 3' }).click();
    const texted = page.getByRole('dialog', { name: '圖片編輯器' });
    await texted.getByRole('button', { name: '文字', exact: true }).click();
    await texted.getByLabel('新增文字內容').fill('RUNE');
    await texted.getByRole('button', { name: '加入', exact: true }).click();
    await texted.getByRole('slider', { name: '大小' }).fill('18');
    await texted.getByRole('slider', { name: '背景', exact: true }).fill('0');
    await texted.getByRole('button', { name: '選擇顏色 #f06b72' }).click();
    await drawBand(texted);
    await texted.getByRole('button', { name: '完成', exact: true }).click();
    await expect(texted).toHaveCount(0);

    await page.getByRole('button', { name: '發佈', exact: true }).click();
    await expect(page.locator('.moment-post').filter({ hasText: label })).toBeVisible();

    const comparison = await publishedComparison(page, label);
    expect(comparison).not.toBeNull();
    writeFileSync(`${EVIDENCE}/pixel-comparison.json`, JSON.stringify(comparison, null, 1));
    expect(comparison!.types[0]).toMatch(/^image\/(?:png|webp)$/);
    // The only rows that differ from the untouched control are the stroke's.
    expect(comparison!.hottestRow).toBeGreaterThanOrEqual(2);
    expect(comparison!.hottestRow).toBeLessThanOrEqual(4);
    expect(comparison!.rows[comparison!.hottestRow]!).toBeGreaterThan(comparison!.rowNoise * 2.5);
    // The text above the mosaic survives; the other two images contain none of its colour.
    expect(comparison!.pink[2]!).toBeGreaterThan(400);
    expect(comparison!.pink[0]!).toBeLessThan(60);
    expect(comparison!.pink[1]!).toBeLessThan(60);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
});

test('a failed asset write keeps the draft and the retry publishes it', async ({ page }) => {
  const errors = collectErrors(page);
  const label = 'Editor draft survives a failed write';
  await boot(page, 390);
  await page.getByLabel('動態內容').fill(label);
  const editor = await openEditor(page);
  await editor.getByRole('button', { name: '貼圖', exact: true }).click();
  await editor.getByRole('button', { name: '加入moon貼圖' }).click();
  await editor.getByRole('button', { name: '完成', exact: true }).click();
  await expect(page.locator('.moments-compose-preview img')).toHaveAttribute('src', /^blob:/);

  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.add;
    let thrown = false;
    (window as Window & { __restoreAdd?: () => void }).__restoreAdd = () => { IDBObjectStore.prototype.add = original; };
    IDBObjectStore.prototype.add = function patched(this: IDBObjectStore, ...args: Parameters<IDBObjectStore['add']>) {
      if (!thrown) { thrown = true; throw new DOMException('Quota exceeded', 'QuotaExceededError'); }
      return original.apply(this, args);
    };
  });

  await page.getByRole('button', { name: '發佈', exact: true }).click();
  await expect(page.locator('.moments-compose-sheet [role="alert"]')).toBeVisible();
  await expect(page.getByRole('dialog', { name: /發一條動態/ })).toBeVisible();
  await expect(page.locator('.moments-compose-preview img')).toHaveAttribute('src', /^blob:/);
  await expect(page.locator('.moment-post').filter({ hasText: label })).toHaveCount(0);

  await page.evaluate(() => (window as Window & { __restoreAdd?: () => void }).__restoreAdd?.());
  await page.getByRole('button', { name: '發佈', exact: true }).click();
  await expect(page.locator('.moment-post').filter({ hasText: label })).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('two edited images keep distinct assets, order and lightbox after reload', async ({ page }) => {
  const label = 'Two edited images';
  await boot(page, 430);
  await page.getByLabel('動態內容').fill(label);
  await page.locator('input[type=file][multiple]').setInputFiles([IMAGE, IMAGE]);
  await expect(page.locator('.moments-compose-preview')).toHaveCount(2);

  await page.getByRole('button', { name: '調整圖片 1' }).click();
  let editor = page.getByRole('dialog', { name: '圖片編輯器' });
  await editor.getByRole('button', { name: '裁切', exact: true }).click();
  await editor.getByRole('button', { name: '4:5' }).click();
  await editor.getByRole('button', { name: '完成', exact: true }).click();
  await expect(editor).toHaveCount(0);

  await page.getByRole('button', { name: '調整圖片 2' }).click();
  editor = page.getByRole('dialog', { name: '圖片編輯器' });
  await editor.getByRole('button', { name: '文字', exact: true }).click();
  await editor.getByLabel('新增文字內容').fill('SECOND');
  await editor.getByRole('button', { name: '加入', exact: true }).click();
  await editor.getByRole('button', { name: '完成', exact: true }).click();
  await expect(editor).toHaveCount(0);

  await page.getByRole('button', { name: '發佈', exact: true }).click();
  const post = page.locator('.moment-post').filter({ hasText: label });
  await expect(post.locator('.moment-media-cell img')).toHaveCount(2);
  const sessionSources = await post.locator('.moment-media-cell img').evaluateAll(images => images.map(image => image.getAttribute('src')));
  expect(sessionSources[0]).not.toBe(sessionSources[1]);

  const assets = await page.evaluate(async (text: string) => {
    const find = (needle: string, fallback: string) => performance.getEntriesByType('resource').map(entry => entry.name).find(name => name.includes(needle)) ?? fallback;
    const { useMomentsStore } = await import(find('/src/features/moments/store.ts', '/src/features/moments/store.ts'));
    const post = useMomentsStore.getState().posts.find((entry: { text: string }) => entry.text === text);
    return post?.media.map((item: { assetId: string; order: number }) => ({ assetId: item.assetId, order: item.order })) ?? [];
  }, label);
  expect(assets).toHaveLength(2);
  expect(assets[0].assetId).not.toBe(assets[1].assetId);

  await page.reload();
  await prepareInteractiveApp(page);
  const reloaded = page.locator('.moment-post').filter({ hasText: label });
  await expect(reloaded.locator('.moment-media-cell img')).toHaveCount(2);
  const persisted = await reloaded.locator('.moment-media-cell img').evaluateAll(images => images.map(image => (image as HTMLImageElement).getAttribute('src')));
  expect(persisted[0]).toMatch(/^blob:/);
  expect(persisted[1]).toMatch(/^blob:/);
  await page.screenshot({ path: `${EVIDENCE}/two-images-reloaded.png` });

  await reloaded.getByRole('button', { name: /開啟圖片 1，共 2 張/ }).click();
  const viewer = page.getByRole('dialog', { name: '圖片檢視器' });
  await expect(viewer.locator('img')).toBeVisible();
  const firstRatio = await viewer.locator('img').evaluate(async (image: HTMLImageElement) => {
    await image.decode();
    return Number((image.naturalWidth / image.naturalHeight).toFixed(2));
  });
  expect(firstRatio).toBeCloseTo(.8, 1);
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);

  await reloaded.getByRole('button', { name: /開啟圖片 2，共 2 張/ }).click();
  await expect(viewer.locator('img')).toBeVisible();
  const secondRatio = await viewer.locator('img').evaluate(async (image: HTMLImageElement) => {
    await image.decode();
    return Number((image.naturalWidth / image.naturalHeight).toFixed(2));
  });
  expect(secondRatio).toBeCloseTo(1, 1);
  await page.keyboard.press('Escape');
});

test('reduced motion and reduced transparency leave the editor usable', async ({ page, browserName }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  if (browserName === 'chromium') {
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
  }
  await boot(page, 390);
  const editor = await openEditor(page);
  const panel = await editor.locator('.mie-panel').evaluate(element => getComputedStyle(element).backgroundColor);
  if (browserName === 'chromium') expect(panel).toBe('rgb(21, 27, 37)');
  await editor.getByRole('button', { name: '貼圖', exact: true }).click();
  await editor.getByRole('button', { name: '加入sparkle貼圖' }).click();
  await expect(editor.getByRole('button', { name: '選取貼圖' })).toBeVisible();
  await editor.getByRole('button', { name: '完成', exact: true }).click();
  await expect(editor).toHaveCount(0);
  await page.screenshot({ path: `${EVIDENCE}/${browserName}-390-reduced.png` });
});
