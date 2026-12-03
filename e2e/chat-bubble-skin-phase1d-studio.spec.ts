import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import JSZip from 'jszip';

const errors = new WeakMap<Page, string[]>();
const IMAGE = readFileSync(resolve('public/branding/rune/rune-logo-neutral.png'));

function seedData() {
  const now = Date.now();
  return { state: { auth: { authEnabled: false }, theme: 'light', language: 'zh-TW', profile: { displayName: 'Skin QA', avatarInitial: 'S', avatarColor: 'user' }, partner: { name: 'Rune', displayName: 'Rune' }, conversations: [{ id: 'skin-studio', title: 'Rune', kind: 'direct', type: 'direct', participantIds: ['self', 'rune'], messages: [], createdAt: now, updatedAt: now }], activeConversationId: 'skin-studio', messages: [], chatContacts: [], providers: [], aiRoles: {}, mcpConnections: [], memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] } }, version: 0 };
}

test.beforeEach(async ({ page }) => {
  const collected: string[] = []; errors.set(page, collected);
  page.on('console', (message) => { if (message.type() === 'error' && !/ERR_(FAILED|CONNECTION_CLOSED)/.test(message.text())) collected.push(`console.error:${message.text()}`); });
  page.on('pageerror', (error) => collected.push(`pageerror:${error.message}`));
  await page.route('**/*', (route) => /fonts\.(googleapis|gstatic)\.com/.test(route.request().url()) ? route.abort() : route.continue());
  await page.addInitScript((data) => {
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.removeItem('lunartide-chat-theme-v1');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true'); sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, seedData());
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));

async function openStudio(page: Page, viewport = { width: 390, height: 844 }) {
  await page.setViewportSize(viewport);
  await page.goto('/chat/skin-studio');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await page.getByRole('button', { name: '更多對話操作' }).click();
  await page.getByRole('menuitem', { name: 'Chat Theme Studio' }).click();
  const studio = page.getByRole('dialog', { name: 'Chat Theme Studio' });
  await studio.getByRole('button', { name: '氣泡外觀' }).click();
  await expect(studio.getByRole('region', { name: '氣泡外觀編輯器' })).toBeVisible();
  return studio;
}

function currentTheme(raw: string | null) { return raw ? JSON.parse(raw).state.currentTheme : null; }

async function setBothImages(studio: ReturnType<Page['getByRole']>) {
  await studio.getByRole('button', { name: '圖片外觀' }).click();
  await studio.getByLabel('選擇我的氣泡圖片').setInputFiles({ name: 'self.png', mimeType: 'image/png', buffer: IMAGE });
  await expect(studio.getByText(/PNG · \d+ × \d+/)).toHaveCount(1);
  await studio.getByLabel('選擇Rune 的氣泡圖片').setInputFiles({ name: 'other.png', mimeType: 'image/png', buffer: IMAGE });
  await expect(studio.getByText(/PNG · \d+ × \d+/)).toHaveCount(2);
}

test('draft, cancel, close and reopen perform zero theme writes', async ({ page }) => {
  const studio = await openStudio(page);
  const before = await page.evaluate(() => localStorage.getItem('lunartide-chat-theme-v1'));
  await studio.getByRole('button', { name: '圖片外觀' }).click();
  await studio.getByLabel('9-slice 切片 top 數值').fill('2');
  await studio.getByRole('button', { name: '取消' }).click();
  expect(await page.evaluate(() => localStorage.getItem('lunartide-chat-theme-v1'))).toBe(before);
  await studio.getByRole('button', { name: '圖片外觀' }).click();
  await studio.getByRole('button', { name: '關閉' }).click();
  expect(await page.evaluate(() => localStorage.getItem('lunartide-chat-theme-v1'))).toBe(before);
  const reopened = await openStudio(page);
  await expect(reopened.getByRole('button', { name: '預設 / CSS' })).toHaveClass(/is-active/);
});

test('image editor saves only bubbleSkin and drives real MessageBubble preview', async ({ page }) => {
  const studio = await openStudio(page, { width: 1440, height: 900 });
  await setBothImages(studio);
  const topRange = studio.getByLabel('9-slice 切片 top', { exact: true });
  await topRange.focus(); await topRange.press('ArrowRight');
  await expect(topRange).toHaveValue('1');
  await studio.getByLabel('9-slice 切片 top 數值').fill('4');
  await studio.getByLabel('9-slice 切片 right 數值').fill('4');
  await studio.getByLabel('內容間距 left 數值').fill('8');
  await studio.getByLabel('尾巴').selectOption('none');
  const preview = studio.locator('.cts-preview');
  await expect(preview.getByText('今天有點累。')).toBeVisible();
  await expect(preview.getByText('那就別一邊喊累，一邊又把事情拖到半夜。')).toBeVisible();
  await expect.poll(() => preview.locator('.message-bubble[data-bubble-skin="image"]').count()).toBe(4);
  await studio.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(studio.getByText('已儲存氣泡外觀。')).toBeVisible();
  const stored = currentTheme(await page.evaluate(() => localStorage.getItem('lunartide-chat-theme-v1')));
  expect(stored.bubbleSkin.mode).toBe('image');
  expect(stored.bubbleSkin.source.assetId).toMatch(/^[0-9a-f-]{20,}$/);
  expect(JSON.stringify(stored.bubbleSkin)).not.toContain('base64');
  expect(stored.myBubble.fill.color).toBe('#E9EDF5');
  expect(stored.agentBubble.fill.color).toBe('#FFFDFC');
});

test('runeskin import is draft-only until explicit save', async ({ page }) => {
  const zip = new JSZip();
  zip.file('self.png', IMAGE);
  zip.file('manifest.json', JSON.stringify({ format: 'rune-bubble-skin', version: 1, meta: { id: 'studio-import', name: 'Studio Import' }, variants: { self: { mode: 'image', image: { file: 'self.png', slice: { top: 2, right: 2, bottom: 2, left: 2 }, contentInsets: { top: 8, right: 10, bottom: 8, left: 10 }, mirror: { allowed: true }, tail: { kind: 'integrated' } } }, other: { mode: 'image', image: { file: 'self.png', slice: { top: 2, right: 2, bottom: 2, left: 2 }, contentInsets: { top: 8, right: 10, bottom: 8, left: 10 }, mirror: { allowed: true }, tail: { kind: 'integrated' } } } } }));
  const bundle = await zip.generateAsync({ type: 'nodebuffer' });
  const studio = await openStudio(page);
  const before = await page.evaluate(() => localStorage.getItem('lunartide-chat-theme-v1'));
  await studio.getByLabel('匯入 .runeskin').setInputFiles({ name: 'studio.runeskin', mimeType: 'application/zip', buffer: bundle });
  await expect(studio.getByText('套件已載入草稿，儲存後才會套用。')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('lunartide-chat-theme-v1'))).toBe(before);
  await studio.getByRole('button', { name: '儲存', exact: true }).click();
  expect(currentTheme(await page.evaluate(() => localStorage.getItem('lunartide-chat-theme-v1'))).bubbleSkin.mode).toBe('image');
});


test('export uses the last saved canonical skin rather than an unsaved draft', async ({ page }) => {
  const studio = await openStudio(page);
  await studio.getByRole('button', { name: '儲存', exact: true }).click();
  await studio.getByRole('button', { name: '圖片外觀' }).click();
  const downloadPromise = page.waitForEvent('download');
  await studio.getByRole('button', { name: '匯出已儲存外觀' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.runeskin$/);
  const path = await download.path();
  const archive = await JSZip.loadAsync(readFileSync(path!));
  const manifest = JSON.parse(await archive.file('manifest.json')!.async('text'));
  expect(manifest.variants).toEqual({ self: { mode: 'css' }, other: { mode: 'css' } });
  expect(currentTheme(await page.evaluate(() => localStorage.getItem('lunartide-chat-theme-v1'))).bubbleSkin).toEqual({ mode: 'css' });
});

test('responsive studio keeps preview first on mobile and has no horizontal overflow', async ({ page }, testInfo) => {
  for (const theme of ['light', 'dark']) for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
    const studio = await openStudio(page, viewport);
    await page.evaluate((mode) => document.documentElement.setAttribute('data-theme', mode), theme);
    const geometry = await studio.evaluate((node) => {
      const preview = node.querySelector('.cts-preview')!.getBoundingClientRect();
      const controls = node.querySelector('.cts-controls')!.getBoundingClientRect();
      const buttons = [...node.querySelectorAll<HTMLButtonElement>('.cts-skin-studio button')].map((button) => button.getBoundingClientRect().height);
      return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, previewTop: preview.top, controlsTop: controls.top, minButton: Math.min(...buttons) };
    });
    expect(geometry.overflow).toBeLessThanOrEqual(0);
    expect(geometry.minButton).toBeGreaterThanOrEqual(44);
    if (viewport.width < 768) expect(geometry.previewTop).toBeLessThan(geometry.controlsTop);
    await page.screenshot({ path: `artifacts/chat-bubble-skin-1d-${theme}-${viewport.width}-${testInfo.project.name}.png` });
    await studio.getByRole('button', { name: '關閉' }).click();
  }
});
