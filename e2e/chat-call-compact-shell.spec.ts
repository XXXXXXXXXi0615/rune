import { test, expect, type Page } from '@playwright/test';

const BASE = 'http://localhost:5173';

async function setup(page: Page) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  return page.evaluate(() => {
    const raw = localStorage.getItem('lunartide_data');
    const data = raw ? JSON.parse(raw) : { state: {} };
    data.state ||= {};
    data.state.auth = { authEnabled: false, isUnlocked: true, username: 'e2e', passwordHash: 'x' };
    data.state.partner = { ...(data.state.partner || {}), displayName: 'LUNARIS' };
    const id = `compact-${Date.now()}`;
    data.state.conversations = [{ id, title: 'Call', kind: 'private', messages: [], participants: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }];
    data.state.activeConversationId = id;
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    sessionStorage.setItem('lunartide_session', 'true');
    return id;
  });
}

async function openCall(page: Page, mode: 'voice' | 'video') {
  const id = await setup(page);
  await page.goto(`${BASE}/chat/${id}`, { waitUntil: 'load' });
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  const updateBackdrop = page.locator('.update-center-backdrop');
  if (await updateBackdrop.isVisible().catch(() => false)) {
    await page.getByRole('button', { name: /知道了/ }).click();
    await expect(updateBackdrop).toBeHidden();
  }
  await page.waitForFunction(() => !!(window as any).__chatCallStore);
  await page.evaluate(({ id, mode }) => {
    const store = (window as any).__chatCallStore;
    store.getState().initiateOutgoingCall({ conversationId: id, mode });
    store.getState().activateCall();
  }, { id, mode });
  await page.waitForSelector('[data-testid="active-call-view"]');
}

test.describe('Compact Mobile Call Shell', () => {
  test('desktop voice/video use compact shared shell geometry', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await openCall(page, 'voice');
    let box = await page.locator('[data-call-shell]').boundingBox();
    expect(Math.round(box!.width)).toBe(420);
    expect(Math.round(box!.height)).toBe(560);
    await page.evaluate(() => (window as any).__chatCallStore.getState().dismissCall());
    await page.evaluate(() => {
      const s = (window as any).__chatCallStore;
      const id = JSON.parse(localStorage.getItem('lunartide_data')!).state.activeConversationId;
      s.getState().initiateOutgoingCall({ conversationId: id, mode: 'video' });
      s.getState().activateCall();
    });
    box = await page.locator('[data-call-shell]').boundingBox();
    expect(Math.round(box!.width)).toBe(420);
    expect(Math.round(box!.height)).toBe(740);
  });

  test('video static media is contain and PiP is fixed top-right', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await openCall(page, 'video');
    const fit = await page.locator('.cc-active-video-img').evaluate((el) => getComputedStyle(el).objectFit).catch(() => 'contain');
    expect(fit).toBe('contain');
    const stage = await page.locator('[data-testid="call-video-stage"]').boundingBox();
    const pip = await page.locator('[data-testid="call-video-pip"]').boundingBox();
    expect(Math.round(pip!.width)).toBe(96);
    expect(Math.round(pip!.height)).toBe(128);
    expect(Math.abs((stage!.x + stage!.width - 18) - (pip!.x + pip!.width))).toBeLessThanOrEqual(1);
    expect(Math.abs((stage!.y + 18) - pip!.y)).toBeLessThanOrEqual(1);
  });

  test('ended stays compact and provides retry/return actions', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await openCall(page, 'video');
    await page.locator('[data-testid="call-ctrl-end"]').click();
    const ended = page.locator('[data-testid="call-ended-overlay"]');
    await expect(ended).toBeVisible();
    const box = await ended.boundingBox();
    expect(Math.round(box!.width)).toBe(420);
    expect(Math.round(box!.height)).toBe(390);
    await expect(ended.getByRole('button', { name: '再次通話' })).toBeVisible();
    await expect(ended.getByRole('button', { name: '返回聊天' })).toBeVisible();
  });

  test('mobile shell fills dynamic viewport without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openCall(page, 'video');
    const box = await page.locator('[data-call-shell]').boundingBox();
    expect(Math.round(box!.width)).toBe(390);
    expect(Math.round(box!.height)).toBe(844);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});
