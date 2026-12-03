import { test, expect, type Page } from '@playwright/test';

const BASE = 'http://localhost:5173';

async function boot(page: Page) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  const conversationId = await page.evaluate(() => {
    const raw = localStorage.getItem('lunartide_data');
    const data = raw ? JSON.parse(raw) : { state: {} };
    data.state ||= {};
    data.state.auth = { authEnabled: false, isUnlocked: true, username: 'e2e', passwordHash: 'x' };
    data.state.partner = { ...(data.state.partner || {}), displayName: 'Haru' };
    const id = `global-call-${Date.now()}`;
    data.state.conversations = [{ id, title: 'Global Call', kind: 'private', messages: [], participants: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }];
    data.state.activeConversationId = id;
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.removeItem('lunartide-chat-call');
    sessionStorage.setItem('lunartide_session', 'true');
    return id;
  });
  await page.goto(`${BASE}/chat/${conversationId}`, { waitUntil: 'load' });
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  const updateBackdrop = page.locator('.update-center-backdrop');
  if (await updateBackdrop.isVisible().catch(() => false)) {
    await page.getByRole('button', { name: /知道了/ }).click();
  }
  await page.waitForFunction(() => !!(window as any).__chatCallStore);
  await page.evaluate((id) => {
    const store = (window as any).__chatCallStore;
    store.getState().initiateOutgoingCall({ conversationId: id, mode: 'video' });
    store.getState().activateCall();
  }, conversationId);
  await page.waitForSelector('[data-testid="active-call-view"]');
  return conversationId;
}

test('same canonical call survives routes and full → floating → bubble → floating → full', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  const conversationId = await boot(page);
  const before = await page.evaluate(() => {
    const s = (window as any).__chatCallStore.getState().session;
    return { id: s.id, startedAt: s.startedAt, mic: s.muteState, speaker: s.speakerState };
  });

  await page.goto(`${BASE}/calendar`, { waitUntil: 'load' });
  const floating = page.locator('[data-testid="global-call-floating"]');
  await expect(floating).toBeVisible();
  await expect(floating).toContainText('Haru · 視訊通話');
  const frameBox = await page.locator('#app').boundingBox();
  const floatingBox = await floating.boundingBox();
  expect(floatingBox!.x).toBeGreaterThanOrEqual(frameBox!.x);
  expect(floatingBox!.x + floatingBox!.width).toBeLessThanOrEqual(frameBox!.x + frameBox!.width + 1);
  expect(floatingBox!.width).toBeLessThanOrEqual(248);
  expect(floatingBox!.height).toBeLessThanOrEqual(154);
  await page.waitForTimeout(1100);
  await page.goto(`${BASE}/music`, { waitUntil: 'load' });
  await expect(floating).toBeVisible();
  const afterRoutes = await page.evaluate(() => {
    const state = (window as any).__chatCallStore.getState();
    return { id: state.session.id, startedAt: state.session.startedAt, mic: state.session.muteState, speaker: state.session.speakerState, mode: state.presentationMode };
  });
  expect(afterRoutes).toMatchObject({ ...before, mode: 'floating' });

  await floating.getByRole('button', { name: '最小化成通話浮球' }).click();
  const bubble = page.locator('[data-testid="global-call-bubble"]');
  await expect(bubble).toBeVisible();
  expect((await page.evaluate(() => (window as any).__chatCallStore.getState().session.id))).toBe(before.id);
  await page.goto(`${BASE}/health`, { waitUntil: 'load' });
  await expect(bubble).toBeVisible();
  await bubble.click();
  await expect(floating).toBeVisible();
  await floating.getByRole('button', { name: '返回完整通話' }).click();
  await expect(page).toHaveURL(new RegExp(`/chat/${conversationId}$`));
  await expect(page.locator('[data-testid="active-call-view"]')).toBeVisible();
  const final = await page.evaluate(() => {
    const state = (window as any).__chatCallStore.getState();
    return { id: state.session.id, startedAt: state.session.startedAt, mode: state.presentationMode };
  });
  expect(final).toEqual({ id: before.id, startedAt: before.startedAt, mode: 'full' });
  expect(errors).toEqual([]);
});

test('floating and bubble drag snap inside viewport and above mobile dock', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  await page.goto(`${BASE}/calendar`, { waitUntil: 'load' });
  const floating = page.locator('[data-testid="global-call-floating"]');
  await expect(floating).toBeVisible();
  const header = floating.locator('.gcc-floating__drag');
  let box = await header.boundingBox();
  await page.mouse.move(box!.x + 20, box!.y + 20);
  await page.mouse.down();
  await page.mouse.move(10, 300, { steps: 5 });
  await page.mouse.up();
  let windowBox = await floating.boundingBox();
  expect(Math.round(windowBox!.x)).toBe(12);
  expect(windowBox!.y).toBeGreaterThanOrEqual(64);
  expect(windowBox!.y + windowBox!.height).toBeLessThanOrEqual(844 - 96);

  await floating.getByRole('button', { name: '最小化成通話浮球' }).click();
  const bubble = page.locator('[data-testid="global-call-bubble"]');
  box = await bubble.boundingBox();
  await page.mouse.move(box!.x + 30, box!.y + 30);
  await page.mouse.down();
  await page.mouse.move(380, 500, { steps: 5 });
  await page.mouse.up();
  windowBox = await bubble.boundingBox();
  expect(windowBox!.x + windowBox!.width).toBeLessThanOrEqual(390 - 12 + 1);
  expect(windowBox!.y + windowBox!.height).toBeLessThanOrEqual(844 - 96);
  await expect(bubble).toBeVisible();
});

test('hangup outside chat ends and clears the one canonical session', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await boot(page);
  await page.goto(`${BASE}/calendar`, { waitUntil: 'load' });
  await page.locator('[data-testid="global-call-floating"]').getByRole('button', { name: '掛斷通話' }).click();
  await expect(page.getByRole('status')).toContainText('通話結束');
  await expect(page.locator('[data-testid="global-call-floating"]')).toHaveCount(0);
  await page.waitForTimeout(2100);
  expect(await page.evaluate(() => (window as any).__chatCallStore.getState().session)).toBeNull();
});

test('capture full, floating, voice and bubble evidence', async ({ page, browserName }) => {
  // Evidence-only capture. It seeds a video asset via `import('/src/store/assets.ts')`
  // inside page.evaluate, which WebKit cannot resolve (returns null). The call
  // runtime contract is covered by the other tests in this file on both engines.
  test.skip(browserName === 'webkit', 'dynamic import of a Vite source module is unsupported inside WebKit page.evaluate');
  await page.setViewportSize({ width: 1440, height: 900 });
  const conversationId = await boot(page);
  await page.evaluate(async () => {
    const response = await fetch('/branding/lunartide-logo-primary.png');
    const blob = await response.blob();
    const { saveAsset } = await import('/src/store/assets.ts');
    const id = await saveAsset(blob, blob.type || 'image/png');
    (window as any).__chatCallStore.getState().setVideoScene({ partnerVideoAssetId: id, partnerFit: 'contain', partnerPositionX: 50, partnerPositionY: 50 });
  });
  await expect(page.locator('.cc-active-video-img')).toBeVisible();
  await page.locator('[data-testid="active-call-view"]').screenshot({ path: 'e2e/screenshots/call-canonical-full-video.png' });
  await page.locator('[data-testid="call-video-stage"]').screenshot({ path: 'e2e/screenshots/call-canonical-remote-contain.png' });

  await page.goto(`${BASE}/calendar`, { waitUntil: 'load' });
  await expect(page.locator('[data-testid="global-call-floating"]')).toBeVisible();
  await page.locator('[data-testid="global-call-floating"]').screenshot({ path: 'e2e/screenshots/call-canonical-floating-video.png' });
  await page.locator('[data-testid="global-call-floating"]').getByRole('button', { name: '最小化成通話浮球' }).click();
  await page.locator('[data-testid="global-call-bubble"]').screenshot({ path: 'e2e/screenshots/call-canonical-bubble-desktop.png' });

  await page.evaluate((id) => {
    const store = (window as any).__chatCallStore;
    store.getState().dismissCall();
    store.getState().initiateOutgoingCall({ conversationId: id, mode: 'voice' });
    store.getState().activateCall();
  }, conversationId);
  await expect(page.locator('[data-testid="global-call-floating"]')).toBeVisible();
  await page.locator('[data-testid="global-call-floating"]').screenshot({ path: 'e2e/screenshots/call-canonical-floating-voice.png' });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-testid="global-call-floating"]').getByRole('button', { name: '最小化成通話浮球' }).click();
  await page.locator('[data-testid="global-call-bubble"]').screenshot({ path: 'e2e/screenshots/call-canonical-bubble-mobile.png' });
});
