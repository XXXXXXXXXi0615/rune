import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';

const BASE = 'http://localhost:5173';
const FIXTURE = path.resolve('public/branding/lunartide-logo-primary.png');

async function setupVideoCall(page: Page) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  const id = await page.evaluate(() => {
    const raw = localStorage.getItem('lunartide_data');
    const data = raw ? JSON.parse(raw) : { state: {} };
    data.state ||= {};
    data.state.auth = { authEnabled: false, isUnlocked: true, username: 'e2e', passwordHash: 'x' };
    data.state.partner = { ...(data.state.partner || {}), displayName: 'LUNARIS' };
    const conversationId = `video-settings-${Date.now()}`;
    data.state.conversations = [{ id: conversationId, title: 'Video Settings', kind: 'private', messages: [], participants: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }];
    data.state.activeConversationId = conversationId;
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.removeItem('lunartide-chat-call');
    return conversationId;
  });
  await page.goto(`${BASE}/chat/${id}`, { waitUntil: 'load' });
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  const updateBackdrop = page.locator('.update-center-backdrop');
  if (await updateBackdrop.isVisible().catch(() => false)) {
    await page.getByRole('button', { name: /知道了/ }).click();
    await expect(updateBackdrop).toBeHidden();
  }
  await page.waitForFunction(() => !!(window as any).__chatCallStore);
  await page.evaluate((conversationId) => {
    const store = (window as any).__chatCallStore;
    store.getState().initiateOutgoingCall({ conversationId, mode: 'video' });
    store.getState().activateCall();
  }, id);
  await page.waitForSelector('[data-testid="active-call-view"]');
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 430, height: 932 }]) {
  test(`${viewport.width}×${viewport.height} settings hit-test and responsive sheet`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', message => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
    page.on('pageerror', error => errors.push(`page:${error.message}`));
    await page.setViewportSize(viewport);
    await setupVideoCall(page);

    const button = page.locator('[data-testid="call-settings-btn"]');
    const audit = await button.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const point = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      const style = getComputedStyle(element);
      return {
        tag: element.tagName,
        zIndex: style.zIndex,
        pointerEvents: style.pointerEvents,
        width: rect.width,
        height: rect.height,
        hitIsButton: point === element || !!point?.closest('[data-testid="call-settings-btn"]'),
      };
    });
    expect(audit.tag).toBe('BUTTON');
    expect(audit.pointerEvents).toBe('auto');
    expect(audit.width).toBeGreaterThanOrEqual(44);
    expect(audit.height).toBeGreaterThanOrEqual(44);
    expect(audit.hitIsButton).toBe(true);

    await button.click();
    const dialog = page.getByRole('dialog', { name: '通話設定' });
    await expect(dialog).toBeVisible();
    const layers = await page.evaluate(() => ({
      shell: Number(getComputedStyle(document.querySelector('[data-call-shell]')!).zIndex),
      settings: Number(getComputedStyle(document.querySelector('.cc-settings-backdrop')!).zIndex),
      active: (document.activeElement as HTMLElement | null)?.className || '',
    }));
    expect(layers.settings).toBeGreaterThan(layers.shell);
    expect(await dialog.evaluate(el => getComputedStyle(el).touchAction)).toBe('auto');
    expect(await page.locator('.cc-settings-body').count()).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('mobile upload, fit, drag, sliders and persistence close the full interaction loop', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupVideoCall(page);
  await page.locator('[data-testid="call-settings-btn"]').click();

  const partnerSection = page.locator('.cc-settings-sec').filter({ has: page.getByText('對方畫面', { exact: true }) });
  const partnerChooser = page.waitForEvent('filechooser');
  await partnerSection.getByText('上傳圖片', { exact: true }).click();
  await (await partnerChooser).setFiles(FIXTURE);
  await expect(partnerSection.locator('img')).toBeVisible();

  await partnerSection.getByRole('button', { name: '圖片填滿畫面' }).click();
  await expect(partnerSection.getByRole('button', { name: '圖片填滿畫面' })).toHaveClass(/is-on/);
  expect(await partnerSection.locator('img').evaluate(el => getComputedStyle(el).objectFit)).toBe('cover');
  await partnerSection.getByRole('button', { name: '完整顯示圖片' }).click();
  expect(await partnerSection.locator('img').evaluate(el => getComputedStyle(el).objectFit)).toBe('contain');

  const preview = partnerSection.locator('[data-testid="partner-video-preview"]');
  const box = await preview.boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width * .72, box!.y + box!.height * .68, { steps: 4 });
  await page.mouse.up();
  await expect(partnerSection.getByText(/調整位置：(?!50% \/ 50%)/)).toBeVisible();

  await partnerSection.getByLabel('對方 X 偏移').fill('24');
  await partnerSection.getByLabel('對方 Y 偏移').fill('76');
  expect(await partnerSection.locator('img').evaluate(el => getComputedStyle(el).objectPosition)).toBe('24% 76%');

  const selfSection = page.locator('.cc-settings-sec').filter({ has: page.getByText('我的畫面', { exact: true }) });
  const selfChooser = page.waitForEvent('filechooser');
  await selfSection.getByText('上傳圖片', { exact: true }).click();
  await (await selfChooser).setFiles(FIXTURE);
  await expect(selfSection.locator('img')).toBeVisible();
  await selfSection.getByLabel('我的畫面 X 偏移').fill('33');
  await selfSection.getByLabel('我的畫面 Y 偏移').fill('67');

  await page.getByRole('button', { name: '完成' }).click();
  await expect(page.getByRole('dialog', { name: '通話設定' })).toHaveCount(0);
  const mainImage = page.locator('.cc-active-video-img');
  await expect(mainImage).toBeVisible();
  expect(await mainImage.evaluate(el => getComputedStyle(el).objectFit)).toBe('contain');
  expect(await mainImage.evaluate(el => getComputedStyle(el).objectPosition)).toBe('24% 76%');
  const pipImage = page.locator('[data-testid="call-video-pip"] img');
  await expect(pipImage).toBeVisible();
  expect(await pipImage.evaluate(el => getComputedStyle(el).objectPosition)).toBe('33% 67%');

  await page.locator('[data-testid="call-settings-btn"]').click();
  await expect(page.getByLabel('對方 X 偏移')).toHaveValue('24');
  await expect(page.getByLabel('對方 Y 偏移')).toHaveValue('76');
  await expect(page.getByLabel('我的畫面 X 偏移')).toHaveValue('33');
  await expect(page.getByLabel('我的畫面 Y 偏移')).toHaveValue('67');
  await page.getByRole('button', { name: '關閉通話設定' }).click();
  await expect(page.locator('[data-testid="active-call-view"]')).toBeVisible();

  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-testid="active-call-view"]');
  expect(await page.evaluate(() => {
    const scene = (window as any).__chatCallStore.getState().session.videoScene;
    return [scene.partnerPositionX, scene.partnerPositionY, scene.selfPositionX, scene.selfPositionY];
  })).toEqual([24, 76, 33, 67]);
});

test('remote upload writes through canonical state even when settings closes with X', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await setupVideoCall(page);
  await page.locator('[data-testid="call-settings-btn"]').click();
  const partnerSection = page.locator('.cc-settings-sec').filter({ has: page.getByText('對方畫面', { exact: true }) });
  const chooser = page.waitForEvent('filechooser');
  await partnerSection.getByText('上傳圖片', { exact: true }).click();
  await (await chooser).setFiles(FIXTURE);
  await expect(partnerSection.locator('img')).toBeVisible();
  const previewAssetId = await page.evaluate(() => (window as any).__chatCallStore.getState().session.videoScene.partnerVideoAssetId);
  expect(previewAssetId).toBeTruthy();
  await page.getByRole('button', { name: '關閉通話設定' }).click();
  await expect(page.locator('.cc-active-video-img')).toBeVisible();
  await expect(page.locator('.cc-active-video-fallback')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__chatCallStore.getState().session.videoScene.partnerVideoAssetId)).toBe(previewAssetId);
});
