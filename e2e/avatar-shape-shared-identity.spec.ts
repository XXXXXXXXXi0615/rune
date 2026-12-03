import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';
import { decodePng } from './helpers/png';

const evidenceDir = fileURLToPath(new URL('../docs/reports/evidence/avatar-shape-shared-identity/', import.meta.url));

type Rgba = readonly [number, number, number, number];
const QUAD_TL: Rgba = [200, 40, 40, 255];
const QUAD_TR: Rgba = [40, 160, 60, 255];
const QUAD_BL: Rgba = [40, 80, 200, 255];
const QUAD_BR: Rgba = [220, 190, 40, 255];
const GOLD: Rgba = [212, 175, 55, 255];

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = -1;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function encodePng(size: number, pixel: (x: number, y: number) => Rgba): Buffer {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    for (let x = 0; x < size; x += 1) {
      const [r, g, b, a] = pixel(x, y);
      const offset = row + 1 + x * 4;
      raw[offset] = r; raw[offset + 1] = g; raw[offset + 2] = b; raw[offset + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const quadPng = encodePng(256, (x, y) => {
  if (x < 128 && y < 128) return QUAD_TL;
  if (x >= 128 && y < 128) return QUAD_TR;
  if (x < 128) return QUAD_BL;
  return QUAD_BR;
});

// Smooth gradient: interior samples stay comparable across render sizes even
// under rotation (a hard quadrant edge would alias differently at 48px).
const gradientPng = encodePng(256, (x, y) => [x, y, 128, 255]);

// Custom frame: opaque gold outside a circular opening (r≈92/256 → ~36%),
// transparent center — detectOpeningFromAlpha can estimate it, and the opaque
// corners prove the frame overlay is never clipped by the shape mask.
const ringFramePng = encodePng(256, (x, y) => {
  const dx = x - 127.5; const dy = y - 127.5;
  return dx * dx + dy * dy <= 92 * 92 ? [0, 0, 0, 0] : GOLD;
});

async function boot(page: Page) {
  mkdirSync(evidenceDir, { recursive: true });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
}

async function openStudio(page: Page) {
  await page.goto('/stash');
  await page.locator('[data-stash-tool="avatar-frame"]').click();
  await expect(page.locator('[data-avatar-frame-studio]')).toBeVisible();
  await expect(page.locator('[data-avatar-frame-canvas]')).toBeVisible();
  await expect(page.getByRole('status', { name: '編輯器狀態' })).toContainText(/已載入|已恢復/, { timeout: 15000 });
  await page.waitForTimeout(250);
}

async function uploadAvatar(page: Page, buffer: Buffer = quadPng, name = 'quad-avatar.png') {
  await page.locator('input[aria-label="上傳頭像"]').setInputFiles({ name, mimeType: 'image/png', buffer });
  await expect(page.getByRole('status', { name: '編輯器狀態' })).toContainText('已載入頭像：', { timeout: 15000 });
  await page.waitForTimeout(250);
}

async function enterFrameless(page: Page) {
  const toggle = page.locator('[data-avatar-frame-none]');
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(200);
}

async function pickShape(page: Page, shape: 'circle' | 'square' | 'rounded-square') {
  await page.locator(`[data-avatar-shape-option="${shape}"]`).click();
  await expect(page.locator('[data-avatar-frame-studio]')).toHaveAttribute('data-avatar-shape-current', shape);
  await page.waitForTimeout(200);
}

const outputOf = (page: Page, label: string) =>
  page.locator(`label.avatar-frame-slider:has-text("${label}") output`).textContent();

async function setSlider(page: Page, label: string, value: number) {
  await page.locator(`label.avatar-frame-slider:has-text("${label}") input`).fill(String(value));
  await page.waitForTimeout(200);
}

/** Read one pixel from a workshop canvas at normalized coordinates. */
function canvasPx(page: Page, selector: string, nx: number, ny: number, index = 0) {
  return page.evaluate(({ sel, x, y, i }) => {
    const canvas = document.querySelectorAll(sel)[i] as HTMLCanvasElement | undefined;
    if (!canvas) return null;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const px = Math.min(canvas.width - 1, Math.max(0, Math.round(x * (canvas.width - 1))));
    const py = Math.min(canvas.height - 1, Math.max(0, Math.round(y * (canvas.height - 1))));
    const d = ctx.getImageData(px, py, 1, 1).data;
    return [d[0], d[1], d[2], d[3]] as [number, number, number, number];
  }, { sel: selector, x: nx, y: ny, i: index });
}

const MAIN = '[data-avatar-frame-canvas]';
const INSET = '.avatar-frame-insets canvas';

const profileOf = (page: Page) => page.evaluate(() => {
  const raw = localStorage.getItem('lunartide_data');
  const state = raw ? JSON.parse(raw).state : {};
  return { avatarShape: state.profile?.avatarShape ?? null, avatarCrop: state.profile?.avatarCrop ?? null, avatarImage: state.profile?.avatarImage ?? null };
});

const applyStateOf = (page: Page) => page.evaluate(() => {
  const raw = localStorage.getItem('rune.avatarFrameApply.v1');
  return raw ? JSON.parse(raw) : null;
});

async function openProfileEditor(page: Page) {
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.getByTestId('user-avatar').first().click();
  // Home presence pill opens the editor directly; header capsule shows a popover card first.
  const popover = page.getByTestId('profile-popover-user');
  await popover.waitFor({ state: 'visible', timeout: 2000 }).then(() => popover.click()).catch(() => {});
  const editor = page.getByTestId('profile-editor');
  await expect(editor).toBeVisible({ timeout: 10000 });
  await expect(editor).toHaveAttribute('data-identity-target', 'user');
  await page.waitForTimeout(450); // let the sheet entrance transition settle for evidence shots
}

async function startPartnerChat(page: Page) {
  // workspace onboarding seam (same as chat-partner-onboarding-hotfix): a stale
  // conversation id resolves to no conversation → partner picker CTA
  await page.goto('/chat/stale-id');
  await expect(page.locator('.cw-primary-action')).toBeVisible({ timeout: 15000 });
  await page.locator('.cw-primary-action').click();
  await expect(page.getByRole('dialog', { name: '選擇現有夥伴' })).toBeVisible();
  await page.locator('[data-partner-option]').first().click();
  await page.locator('.po-btn-primary').click();
  await expect(page.locator('.chat-composer-shell')).toBeVisible({ timeout: 15000 });
}

async function sendUserMessage(page: Page, text: string) {
  const input = page.getByRole('textbox', { name: '輸入訊息' });
  await input.fill(text);
  await page.getByTestId('composer-send').click();
  await expect(page.locator('.message-bubble', { hasText: text })).toBeVisible({ timeout: 15000 });
}

test('A. 390 three shapes: mask pixels, preserved photo/crop, shape-aware PNG alpha', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  await uploadAvatar(page);
  await setSlider(page, '縮放', 1.25);
  await enterFrameless(page);

  await pickShape(page, 'circle');
  expect((await canvasPx(page, MAIN, 0.02, 0.02))![3]).toBe(0);
  expect((await canvasPx(page, MAIN, 0.98, 0.98))![3]).toBe(0);
  expect((await canvasPx(page, MAIN, 0.5, 0.5))![3]).toBe(255);
  expect(await outputOf(page, '縮放')).toBe('1.25×');
  await page.screenshot({ path: `${evidenceDir}shape-390-circle.png` });

  await pickShape(page, 'square');
  expect((await canvasPx(page, MAIN, 0.02, 0.02))!.slice(0, 3)).toEqual([200, 40, 40]);
  expect((await canvasPx(page, MAIN, 0.98, 0.98))!.slice(0, 3)).toEqual([220, 190, 40]);
  expect(await outputOf(page, '縮放')).toBe('1.25×');
  await expect(page.locator('.avatar-frame-body small').first()).toContainText('quad-avatar.png');
  await page.screenshot({ path: `${evidenceDir}shape-390-square.png` });

  await pickShape(page, 'rounded-square');
  expect((await canvasPx(page, MAIN, 0.02, 0.02))![3]).toBe(0);
  expect((await canvasPx(page, MAIN, 0.5, 0.02))![3]).toBe(255);
  expect((await canvasPx(page, MAIN, 0.02, 0.5))![3]).toBe(255);
  expect((await canvasPx(page, MAIN, 0.5, 0.5))![3]).toBe(255);
  expect(await outputOf(page, '縮放')).toBe('1.25×');
  await page.screenshot({ path: `${evidenceDir}shape-390-rounded.png` });

  // insets still render the canonical 48/96/256 buffers
  const buffers = await page.evaluate(() =>
    [...document.querySelectorAll('.avatar-frame-insets canvas')].map(c => (c as HTMLCanvasElement).width));
  expect(buffers).toEqual([48, 96, 256]);

  // export carries the shape mask with real alpha (not a baked background)
  await page.locator('select[aria-label="輸出尺寸"]').selectOption('256');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-avatar-frame-export-png]').click(),
  ]);
  const buffer = readFileSync(await download.path());
  writeFileSync(`${evidenceDir}export-rounded-256.png`, buffer);
  const png = decodePng(buffer);
  expect(png.width).toBe(256);
  expect(png.channels).toBe(4);
  const at = (x: number, y: number) => {
    const o = (y * png.width + x) * 4;
    return [png.data[o], png.data[o + 1], png.data[o + 2], png.data[o + 3]];
  };
  expect(at(2, 2)[3]).toBe(0);
  expect(at(253, 253)[3]).toBe(0);
  expect(at(128, 2)[3]).toBe(255);
  expect(at(128, 128)[3]).toBe(255);
  expectClean(pageErrors, consoleErrors);
});

test('B. circular frame + square: compatibility hint, frame never clipped, choice preserved', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  await uploadAvatar(page);
  await page.locator('input[aria-label="上傳頭像框"]').setInputFiles({ name: 'gold-ring.png', mimeType: 'image/png', buffer: ringFramePng });
  await expect(page.getByRole('status', { name: '編輯器狀態' })).toContainText('已載入頭像框', { timeout: 15000 });
  await page.locator('[data-avatar-frame-detect]').click();
  await expect(page.getByRole('status', { name: '編輯器狀態' })).toContainText('估算開口');
  await page.waitForTimeout(250);

  await pickShape(page, 'square');
  await expect(page.locator('[data-avatar-shape-compat]')).toBeVisible();
  // the gold frame corners survive the square shape mask (frame drawn unmasked)
  const corner = await canvasPx(page, MAIN, 0.03, 0.03);
  expect(corner![3]).toBeGreaterThan(200);
  expect(corner!.slice(0, 3)).toEqual([212, 175, 55]);
  // user's frame choice is preserved — no silent switch to frameless/builtin
  await expect(page.locator('[data-avatar-frame-none]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.avatar-frame-body small').nth(1)).toContainText('gold-ring.png');
  await page.screenshot({ path: `${evidenceDir}compat-square-circular-frame.png` });

  await pickShape(page, 'circle');
  await expect(page.locator('[data-avatar-shape-compat]')).toHaveCount(0);
  expectClean(pageErrors, consoleErrors);
});

test('C. crop/zoom/rotate render consistently at 48/96/256 vs main preview', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  await uploadAvatar(page, gradientPng, 'gradient-avatar.png');
  await enterFrameless(page);
  await pickShape(page, 'square');
  await setSlider(page, '縮放', 1.3);
  await setSlider(page, '水平位置', 6);
  await setSlider(page, '垂直位置', -4);
  await setSlider(page, '旋轉', 12);
  await page.waitForTimeout(300);

  const points: Array<[number, number]> = [[0.5, 0.5], [0.35, 0.4], [0.62, 0.55], [0.45, 0.62], [0.55, 0.35]];
  const metrics: Array<Record<string, unknown>> = [];
  for (const [nx, ny] of points) {
    const main = await canvasPx(page, MAIN, nx, ny);
    for (let i = 0; i < 3; i += 1) {
      const inset = await canvasPx(page, INSET, nx, ny, i);
      const diff = Math.max(...main!.slice(0, 3).map((v, c) => Math.abs(v - inset![c])));
      metrics.push({ point: [nx, ny], inset: [48, 96, 256][i], main, insetPx: inset, maxChannelDiff: diff });
      expect(diff).toBeLessThanOrEqual(24);
    }
  }
  writeFileSync(`${evidenceDir}crop-consistency-metrics.json`, JSON.stringify(metrics, null, 2));
  await page.screenshot({ path: `${evidenceDir}crop-consistency-390.png` });
  expectClean(pageErrors, consoleErrors);
});

test('D/E. apply → 我的資料 → Chat → Moments sync, AI untouched, reload persists', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  await uploadAvatar(page);
  await enterFrameless(page);
  await pickShape(page, 'square');
  await setSlider(page, '縮放', 1.2);
  await page.screenshot({ path: `${evidenceDir}chain-workshop.png` });

  const applyButton = page.locator('[data-avatar-frame-apply="user"]');
  await applyButton.scrollIntoViewIfNeeded();
  await applyButton.click();
  // frameless apply = clear frame + commit shape/crop through the same seam
  await expect(page.getByRole('status', { name: '編輯器狀態' })).toContainText('已移除我的頭像框，形狀與裁切已同步。');
  const profile = await profileOf(page);
  expect(profile.avatarShape).toBe('square');
  expect(profile.avatarCrop).toEqual({ zoom: 1.2, offsetX: 0, offsetY: 0, rotate: 0 });
  const applyState = await applyStateOf(page);
  expect(applyState?.assignments?.user ?? null).toBeNull();

  // applied → not dirty → close exits without confirm
  await page.locator('.avatar-frame-close').click();
  await expect(page.locator('[data-avatar-frame-studio]')).toHaveCount(0);

  // home personal avatar follows the saved shape
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.locator('[data-testid="user-avatar"] [data-avatar-shape="square"]').first()).toBeVisible();
  // no-photo placeholder state must honor the saved shape too
  expect(await page.locator('[data-testid="user-avatar"] .capsule-avatar').first()
    .evaluate(el => getComputedStyle(el).borderRadius)).toBe('0px');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${evidenceDir}chain-home.png` });

  // 我的資料 editor preview shows the same shape; upload the official photo here
  await openProfileEditor(page);
  await expect(page.locator('.uid-avatar-row [data-avatar-shape="square"]')).toBeVisible();
  expect(await page.locator('.uid-avatar-row .capsule-avatar')
    .evaluate(el => getComputedStyle(el).borderRadius)).toBe('0px');
  expect(await page.locator('.uid-avatar-row svg rect').count()).toBeGreaterThanOrEqual(1);
  await page.screenshot({ path: `${evidenceDir}chain-profile-editor.png` });
  await page.locator('input[aria-label="上傳使用者頭像"]').setInputFiles({ name: 'quad-avatar.png', mimeType: 'image/png', buffer: quadPng });
  const save = page.locator('.uid-footer button[type="submit"]');
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByTestId('profile-editor')).toHaveCount(0, { timeout: 10000 });
  const savedProfile = await profileOf(page);
  expect(savedProfile.avatarShape).toBe('square');
  expect(savedProfile.avatarImage?.key).toBeTruthy();

  // Chat: partner (AI) avatar carries no user shape marker; user message avatar
  // = square + photo + crop transform after sending.
  await startPartnerChat(page);
  const partnerAvatar = page.locator('.chat-empty-avatar .capsule-avatar').first();
  await expect(partnerAvatar).toBeVisible();
  expect(await partnerAvatar.getAttribute('data-avatar-shape')).toBeNull();
  await sendUserMessage(page, '形狀同步測試');
  const chatUrl = page.url();
  const meAvatar = page.locator('.message-chunk.me [data-avatar-shape="square"]').first();
  await expect(meAvatar).toBeVisible();
  const meImg = meAvatar.locator('img');
  await expect(meImg).toBeVisible();
  const meStyle = await meImg.evaluate(el => ({ radius: getComputedStyle(el).borderRadius, transform: getComputedStyle(el).transform }));
  expect(meStyle.radius).toBe('0px');
  expect(meStyle.transform).not.toBe('none');
  await page.screenshot({ path: `${evidenceDir}chain-chat.png` });

  // Moments cover identity follows the same owner
  await page.goto('/chat/moments');
  await expect(page.locator('[data-testid="moments-cover-identity"] [data-avatar-shape="square"]')).toBeVisible({ timeout: 15000 });
  await page.screenshot({ path: `${evidenceDir}chain-moments.png` });

  // E. reload: shape + photo + chat rendering persist without re-upload
  await page.reload();
  await prepareInteractiveApp(page);
  await page.goto(chatUrl);
  await expect(page.locator('.message-bubble', { hasText: '形狀同步測試' })).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.message-chunk.me [data-avatar-shape="square"]').first()).toBeVisible();
  await expect(page.locator('.message-chunk.me [data-avatar-shape="square"] img').first()).toBeVisible();
  const afterReload = await profileOf(page);
  expect(afterReload.avatarShape).toBe('square');
  expect(afterReload.avatarCrop).toEqual({ zoom: 1.2, offsetX: 0, offsetY: 0, rotate: 0 });
  expectClean(pageErrors, consoleErrors);
});

test('F. save failure keeps draft and original official avatar; retry succeeds', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  await uploadAvatar(page);
  await enterFrameless(page);
  await pickShape(page, 'square');
  const before = await profileOf(page);
  const applyBefore = await applyStateOf(page);

  await page.evaluate(() => {
    const orig = Storage.prototype.setItem;
    (window as unknown as Record<string, unknown>).__origSetItem = orig;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'lunartide_data') throw new DOMException('simulated quota', 'QuotaExceededError');
      return orig.call(this, key, value);
    };
  });
  const applyButton = page.locator('[data-avatar-frame-apply="user"]');
  await applyButton.scrollIntoViewIfNeeded();
  await applyButton.click();
  await expect(page.getByRole('status', { name: '編輯器狀態' })).toContainText('套用失敗：設定未完整保存，已保留草稿與原頭像。');
  const failedProfile = await profileOf(page);
  expect(failedProfile.avatarShape).toBe(before.avatarShape);
  expect(failedProfile.avatarCrop).toBe(before.avatarCrop);
  const applyAfterFailure = await applyStateOf(page);
  expect(applyAfterFailure?.assignments?.user ?? null).toBe(applyBefore?.assignments?.user ?? null);
  expect(applyAfterFailure?.frames ?? {}).toEqual(applyBefore?.frames ?? {});
  // draft + workshop intact
  await expect(page.locator('[data-avatar-frame-studio]')).toBeVisible();
  await expect(page.locator('[data-avatar-frame-studio]')).toHaveAttribute('data-avatar-shape-current', 'square');
  await page.screenshot({ path: `${evidenceDir}save-failure-390.png` });

  await page.evaluate(() => {
    Storage.prototype.setItem = (window as unknown as Record<string, unknown>).__origSetItem as typeof Storage.prototype.setItem;
  });
  await applyButton.click();
  await expect(page.getByRole('status', { name: '編輯器狀態' })).toContainText('已移除我的頭像框，形狀與裁切已同步。');
  expect((await profileOf(page)).avatarShape).toBe('square');
  expectClean(pageErrors, consoleErrors);
});

test('G. unsaved edits prompt on close; cancel keeps editing; discard exits; draft restores', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  const applyBefore = await page.evaluate(() => localStorage.getItem('rune.avatarFrameApply.v1'));
  await pickShape(page, 'rounded-square');
  await page.waitForTimeout(900); // draft autosave debounce (600ms) must flush before close
  await page.locator('.avatar-frame-close').click();
  const confirm = page.locator('[data-avatar-frame-close-confirm]');
  await expect(confirm).toBeVisible();
  await expect(page.locator('[data-avatar-frame-close-cancel]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(confirm).toHaveCount(0);
  await expect(page.locator('[data-avatar-frame-studio]')).toBeVisible();
  await page.locator('.avatar-frame-close').click();
  await expect(confirm).toBeVisible();
  await page.locator('[data-avatar-frame-close-discard]').click();
  await expect(page.locator('[data-avatar-frame-studio]')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('rune.avatarFrameApply.v1'))).toBe(applyBefore);
  // reopen restores the persisted draft shape
  await page.waitForTimeout(900);
  await openStudio(page);
  await expect(page.locator('[data-avatar-frame-studio]')).toHaveAttribute('data-avatar-shape-current', 'rounded-square');
  expectClean(pageErrors, consoleErrors);
});

test('H. legacy profile defaults to circle; UUID frame names render readable', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    localStorage.setItem('rune.avatarFrameApply.v1', JSON.stringify({
      version: 1,
      updatedAt: '2026-01-01T00:00:00.000Z',
      frames: {
        'custom-legacy': {
          id: 'custom-legacy', kind: 'custom', name: 'frame_9f3ab2c1d4e5f6a7',
          opening: { maskX: 50, maskY: 50, maskRX: 35, maskRY: 35 },
          image: {
            name: '月光邊框.png', mime: 'image/png', width: 1, height: 1,
            dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
          },
        },
      },
      assignments: { user: 'custom-legacy', characters: {} },
    }));
  });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.setViewportSize({ width: 390, height: 844 });
  // no saved shape ⇒ legacy circle, frame assignment still honored
  await expect(page.locator('[data-testid="user-avatar"] [data-avatar-shape="circle"]').first()).toBeVisible();
  expect(await page.locator('[data-testid="user-avatar"] .capsule-avatar').first()
    .evaluate(el => getComputedStyle(el).borderRadius)).not.toBe('0px');
  await openProfileEditor(page);
  const editorText = await page.getByTestId('profile-editor').textContent();
  expect(editorText).toContain('月光邊框.png');
  expect(editorText).not.toContain('frame_9f3ab2c1d4e5f6a7');
  await page.screenshot({ path: `${evidenceDir}legacy-readable-name.png` });
  // stored record is display-only renamed, never rewritten
  const stored = await page.evaluate(() => localStorage.getItem('rune.avatarFrameApply.v1'));
  expect(stored).toContain('frame_9f3ab2c1d4e5f6a7');
  expectClean(pageErrors, consoleErrors);
});

test.describe('I. viewport × theme matrix', () => {
  for (const vp of [{ w: 360, h: 640 }, { w: 390, h: 844 }, { w: 430, h: 932 }, { w: 1440, h: 900 }]) {
    for (const variant of ['dark', 'light', 'pearl'] as const) {
      test(`${vp.w}x${vp.h} ${variant}`, async ({ page }) => {
        const { consoleErrors, pageErrors } = collectErrors(page);
        await boot(page);
        await page.setViewportSize({ width: vp.w, height: vp.h });
        await openStudio(page);
        if (variant !== 'dark') await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
        if (variant === 'pearl') await page.evaluate(() => document.documentElement.setAttribute('data-wallpaper-image', 'true'));
        await page.waitForTimeout(200);
        const layout = await page.evaluate(() => {
          const rect = (sel: string) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const b = el.getBoundingClientRect();
            return { x: b.x, y: b.y, w: b.width, h: b.height, bottom: b.bottom };
          };
          const options = [...document.querySelectorAll('[data-avatar-shape-option]')].map(el => {
            const b = el.getBoundingClientRect();
            return { w: b.width, h: b.height };
          });
          return {
            overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            control: rect('[data-avatar-shape-control]'),
            footer: rect('.avatar-frame-footer'),
            status: rect('.avatar-frame-footer [role="status"]'),
            options,
            viewportH: innerHeight,
          };
        });
        expect(layout.overflowX).toBe(0);
        expect(layout.control).not.toBeNull();
        expect(layout.options).toHaveLength(3);
        for (const o of layout.options) { expect(o.w).toBeGreaterThanOrEqual(44); expect(o.h).toBeGreaterThanOrEqual(44); }
        expect(layout.footer!.bottom).toBeLessThanOrEqual(layout.viewportH + 1);
        expect(layout.status!.w).toBeGreaterThan(0);
        if (vp.w === 390) await page.screenshot({ path: `${evidenceDir}matrix-390-${variant}.png` });
        expectClean(pageErrors, consoleErrors);
      });
    }
  }
});

test('J. radiogroup semantics, arrow-key cycling, focus ring, tab containment', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await boot(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page);
  const group = page.locator('[data-avatar-shape-control]');
  await expect(group).toHaveAttribute('role', 'radiogroup');
  await expect(group).toHaveAttribute('aria-label', '頭像形狀');
  const options = page.locator('[data-avatar-shape-option]');
  expect(await options.count()).toBe(3);
  await expect(page.locator('[data-avatar-shape-option="circle"]')).toHaveAttribute('aria-checked', 'true');
  await page.locator('[data-avatar-shape-option="circle"]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-avatar-shape-option="square"]')).toBeFocused();
  await expect(page.locator('[data-avatar-frame-studio]')).toHaveAttribute('data-avatar-shape-current', 'square');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-avatar-shape-option="rounded-square"]')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-avatar-shape-option="circle"]')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('[data-avatar-shape-option="rounded-square"]')).toBeFocused();
  const outline = await page.locator('[data-avatar-shape-option="rounded-square"]').evaluate(el => getComputedStyle(el).outlineWidth);
  expect(parseFloat(outline)).toBeGreaterThanOrEqual(2);
  for (let i = 0; i < 25; i += 1) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() =>
      Boolean(document.activeElement?.closest('.rune-sheet:has(.avatar-frame-studio)')));
    expect(inside).toBe(true);
  }
  expectClean(pageErrors, consoleErrors);
});