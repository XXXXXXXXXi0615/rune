import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';

const OUT = 'docs/reports/evidence/memo-board-transparent-media';
const PNG = resolve('public/branding/rune/rune-logo-neutral.png');
const WEBP = resolve('public/assets/companion-pets/logos/spritesheet.webp');

async function ready(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    window.addEventListener('unhandledrejection', event => console.error('unhandledrejection', String(event.reason)));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    if (!sessionStorage.getItem('memo-board-alpha-seeded')) {
      localStorage.removeItem('lunartide-photo-wall');
      sessionStorage.setItem('memo-board-alpha-seeded', 'true');
    }
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, conversations: [], providers: [], aiRoles: {} }, version: 2 }));
  });
  await page.goto('/');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', error => errors.push(`pageerror:${error.message}`));
  return errors;
}

async function openMixedEditor(page: Page) {
  await page.getByRole('button', { name: '新增留言板項目' }).click();
  await page.getByRole('menuitem', { name: '新增圖文卡片' }).click();
  await expect(page.locator('.companion-board-editor')).toBeVisible();
}

test('transparent PNG keeps alpha through preview, persistence, card render and reload', async ({ page }) => {
  const runtime = collectErrors(page);
  await ready(page);
  await openMixedEditor(page);
  await page.getByLabel('標題').fill('可移除圖片');
  const input = page.locator('.companion-board-editor input[type="file"]');
  await input.setInputFiles(PNG);
  const preview = page.locator('.companion-board-editor__preview');
  await expect(preview).toHaveAttribute('data-image-loaded', 'true');
  await expect(preview).toHaveAttribute('data-has-alpha', 'true');
  await expect(preview).toContainText('PNG · 透明背景');
  const previewStyle = await preview.evaluate(element => ({ backgroundImage: getComputedStyle(element).backgroundImage, src: element.querySelector('img')?.getAttribute('src') }));
  expect(previewStyle.backgroundImage).toContain('linear-gradient');
  expect(previewStyle.src).toMatch(/^data:image\/png;base64,/);
  await page.screenshot({ path: `${OUT}/png-alpha-preview.png`, fullPage: true });

  await page.getByLabel('標題').fill('透明 Rune');
  await page.getByLabel('內容').fill('Alpha channel 應該留在這裡。');
  await page.getByRole('button', { name: '加入留言板' }).click();
  const cardMedia = page.locator('.companion-board-card__image');
  await expect(cardMedia).toHaveAttribute('data-has-alpha', 'true');
  await expect(cardMedia).toHaveAttribute('data-mime-type', 'image/png');
  const render = await cardMedia.evaluate(element => ({
    objectFit: getComputedStyle(element.querySelector('img')!).objectFit,
    backgroundImage: getComputedStyle(element).backgroundImage,
    src: element.querySelector('img')!.getAttribute('src'),
  }));
  expect(render.objectFit).toBe('contain');
  expect(render.backgroundImage).toContain('linear-gradient');
  expect(render.src).toMatch(/^data:image\/png;base64,/);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-photo-wall') || '{}').state.boardItems[0]);
  expect(stored).toMatchObject({ title: '透明 Rune', mimeType: 'image/png', hasAlpha: true });
  expect(stored.imageUrl).toMatch(/^data:image\/png;base64,/);
  await page.reload();
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await expect(page.locator('.companion-board-card__image')).toHaveAttribute('data-has-alpha', 'true');
  await expect(page.locator('.companion-board-card__image img')).toHaveAttribute('src', /^data:image\/png;base64,/);
  await page.screenshot({ path: `${OUT}/png-alpha-card-after-reload.png`, fullPage: true });
  expect(runtime).toEqual([]);
});

test('WebP alpha, replace and remove controls remain functional', async ({ page }) => {
  const runtime = collectErrors(page);
  await ready(page);
  await openMixedEditor(page);
  await page.getByLabel('標題').fill('可移除圖片');
  const input = page.locator('.companion-board-editor input[type="file"]');
  await input.setInputFiles(PNG);
  await expect(page.locator('.companion-board-editor__preview')).toHaveAttribute('data-has-alpha', 'true');
  await page.getByRole('button', { name: '更換圖片' }).click();
  await input.setInputFiles(WEBP);
  await expect(page.locator('.companion-board-editor__preview')).toHaveAttribute('data-image-loaded', 'true');
  await expect(page.locator('.companion-board-editor__preview')).toHaveAttribute('data-has-alpha', 'true');
  const replacedMime = await page.locator('.companion-board-editor__preview').getAttribute('data-image-mime');
  expect(replacedMime).not.toBe('image/jpeg');
  await expect(page.locator('.companion-board-editor__preview')).toContainText('透明背景');
  await page.screenshot({ path: `${OUT}/webp-alpha-replaced-preview.png`, fullPage: true });
  await page.getByRole('button', { name: '移除圖片' }).click();
  await expect(page.locator('.companion-board-editor__preview')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /選擇 PNG/ })).toBeVisible();
  await expect(page.getByRole('button', { name: '加入留言板' })).toBeEnabled();
  expect(runtime).toEqual([]);
});
