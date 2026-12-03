import { expect, test, type Page } from '@playwright/test';
import { pbkdf2Sync } from 'node:crypto';
import { mkdirSync } from 'node:fs';

const RECEPTION_KEY = 'rune-moon-gate-reception-v1';
const PASSCODE = 'moon-gate-local';
const EVIDENCE_DIR = 'docs/reports/evidence/moon-gate-reception-v1a';

mkdirSync(EVIDENCE_DIR, { recursive: true });
test.use({ hasTouch: true });

function initializedReceptionState() {
  const salt = Buffer.from('reception-test-salt');
  const verifier = pbkdf2Sync(PASSCODE, salt, 310_000, 32, 'sha256');
  return JSON.stringify({
    version: 1,
    passcode: {
      algorithm: 'pbkdf2-sha256-v1',
      salt: salt.toString('base64'),
      verifier: verifier.toString('base64'),
      iterations: 310_000,
      createdAt: 1,
    },
    activeSessionId: null,
    sessions: [],
  });
}

async function seedLocked(page: Page, withReception = false) {
  await page.addInitScript(({ receptionKey, receptionState }) => {
    if (sessionStorage.getItem('__receptionV1aSeeded')) return;
    sessionStorage.setItem('__receptionV1aSeeded', 'true');
    sessionStorage.removeItem('lunartide_auth_unlocked');
    sessionStorage.removeItem('lunartide_session');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: true, username: 'QA', passwordHash: '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d', isUnlocked: false },
        memoryEntries: [], todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [],
        agentTools: [], chatContacts: [], providers: [], aiPrompting: { worldBookEntries: [] },
      },
      version: 3,
    }));
    if (receptionState) localStorage.setItem(receptionKey, receptionState);
    else localStorage.removeItem(receptionKey);
  }, { receptionKey: RECEPTION_KEY, receptionState: withReception ? initializedReceptionState() : '' });
}

async function seedOwner(page: Page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('__receptionV1aSeeded')) return;
    sessionStorage.setItem('__receptionV1aSeeded', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: true, username: 'QA', passwordHash: '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d', isUnlocked: false },
        memoryEntries: [], todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [],
        agentTools: [], chatContacts: [], providers: [], aiPrompting: { worldBookEntries: [] },
      },
      version: 3,
    }));
    localStorage.removeItem('rune-moon-gate-reception-v1');
  });
}

async function unlockReception(page: Page) {
  await page.getByLabel('留言箱通行密碼').click();
  await page.getByLabel('留言箱通行密碼').pressSequentially(PASSCODE);
  await page.getByRole('button', { name: '開啟留言箱' }).click();
  await expect(page.getByTestId('reception-conversation')).toBeVisible();
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`login reception entry opens the shared floating surface at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seedLocked(page);
    await page.goto('/login');
    await expect(page.getByTestId('guest-lounge-trigger')).toBeVisible();
    await page.getByTestId('guest-lounge-trigger').click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId('reception-floating-panel')).toHaveJSProperty('open', true);
    await expect(page.getByTestId('reception-owner-required')).toBeVisible();
    await expect(page.getByTestId('guest-lounge-panel')).toHaveCount(0);
    await expect(page.getByTestId('guest-lounge-unavailable')).toHaveCount(0);

    await page.getByRole('button', { name: '關閉留言箱' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  });
}

test('login entry uses the independent initialized Reception Passcode and stays pre-auth', async ({ page }) => {
  await seedLocked(page, true);
  await page.goto('/login');
  await page.getByTestId('guest-lounge-trigger').click();
  await expect(page.getByTestId('reception-passcode-gate')).toBeVisible();
  await unlockReception(page);
  await page.getByTestId('reception-message-input').click();
  await page.getByTestId('reception-message-input').pressSequentially('entry wiring message');
  await page.getByRole('button', { name: '保存留言' }).click();
  await expect(page.getByTestId('reception-message')).toContainText('僅保存在此裝置 · 尚未送達');
  await page.getByRole('button', { name: '關閉留言箱' }).click();
  await expect(page.getByRole('dialog', { name: '放棄尚未保存的留言？' })).toBeVisible();
  await page.getByRole('button', { name: '放棄留言並離開' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/calendar');
  await expect(page).toHaveURL(/\/login$/);
});

async function setTextareaValue(page: Page, value: string) {
  await page.getByTestId('reception-message-input').evaluate((element, nextValue) => {
    const field = element as HTMLTextAreaElement;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(field, nextValue);
    field.dispatchEvent(new InputEvent('input', { bubbles: true, data: nextValue, inputType: 'insertText' }));
  }, value);
}

test('anonymous visitors cannot initialize reception and private routes remain protected', async ({ page }, testInfo) => {
  await seedLocked(page);
  await page.goto('/reception');
  await expect(page.getByTestId('reception-owner-required')).toBeVisible();
  await expect(page.getByTestId('reception-passcode-setup')).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), RECEPTION_KEY)).toBeNull();

  if (testInfo.project.name === 'chromium') {
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await page.screenshot({ path: `${EVIDENCE_DIR}/01-before-owner-initialization.png`, fullPage: true });
  }

  await page.goto('/calendar');
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/reception');
  await expect(page).toHaveURL(/\/reception$/);
});

test('verified owner initializes a separate passcode without changing formal data', async ({ page }) => {
  await seedOwner(page);
  await page.goto('/reception');
  await expect(page.getByTestId('reception-passcode-setup')).toBeVisible();
  const formalBefore = await page.evaluate(() => localStorage.getItem('lunartide_data'));

  await page.getByLabel('新的通行密碼').click();
  await page.getByLabel('新的通行密碼').pressSequentially(PASSCODE);
  await page.getByLabel('再次輸入').click();
  await page.getByLabel('再次輸入').pressSequentially(PASSCODE);
  await page.getByRole('button', { name: '完成設定' }).click();
  await expect(page.getByTestId('reception-passcode-gate')).toBeVisible();

  const result = await page.evaluate(({ key, plaintext }) => ({
    formal: localStorage.getItem('lunartide_data'),
    reception: localStorage.getItem(key),
    containsPlaintext: localStorage.getItem(key)?.includes(plaintext),
  }), { key: RECEPTION_KEY, plaintext: PASSCODE });
  expect(result.formal).toBe(formalBefore);
  expect(result.reception).toContain('pbkdf2-sha256-v1');
  expect(result.containsPlaintext).toBe(false);
});

test('offline messages persist safely, make no transport request, and end/clear deterministically', async ({ page }, testInfo) => {
  await seedLocked(page, true);
  await page.goto('/reception');
  const formalBefore = await page.evaluate(() => localStorage.getItem('lunartide_data'));
  await unlockReception(page);

  const transportRequests: string[] = [];
  page.on('request', request => {
    if (['fetch', 'xhr', 'websocket', 'eventsource'].includes(request.resourceType())) transportRequests.push(request.url());
  });
  const xss = '<img src=x onerror="window.__receptionXss=1">';
  await setTextareaValue(page, xss);
  await page.getByRole('button', { name: '保存留言' }).click();
  const message = page.getByTestId('reception-message');
  await expect(message).toContainText(xss);
  await expect(message).toContainText('僅保存在此裝置 · 尚未送達');
  await expect(message.locator('img')).toHaveCount(0);
  expect(await page.evaluate(() => (window as Window & { __receptionXss?: number }).__receptionXss)).toBeUndefined();
  expect(transportRequests).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('lunartide_data'))).toBe(formalBefore);

  await page.reload();
  await unlockReception(page);
  await expect(page.getByTestId('reception-message')).toContainText(xss);
  if (testInfo.project.name === 'chromium') {
    await page.screenshot({ path: `${EVIDENCE_DIR}/02-after-offline-message.png`, fullPage: true });
  }

  await page.getByRole('button', { name: '結束會話' }).click();
  await unlockReception(page);
  await expect(page.getByTestId('reception-message')).toHaveCount(0);
  await page.getByRole('button', { name: '清除本機會話' }).click();
  await expect(page.getByText('這會永久刪除目前會話的所有本機留言。')).toBeVisible();
  await page.getByRole('button', { name: '確認清除' }).click();
  const state = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), RECEPTION_KEY);
  expect(state.activeSessionId).toBeNull();
  expect(state.sessions).toHaveLength(1);
  expect(state.sessions[0].endedAt).toEqual(expect.any(Number));
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
  { width: 390, height: 500 },
]) {
  test(`responsive keyboard/touch/reduced-motion contract at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seedLocked(page, true);
    await page.goto('/reception');
    await page.getByLabel('留言箱通行密碼').click();
    await page.getByLabel('留言箱通行密碼').pressSequentially(PASSCODE);
    await page.getByLabel('留言箱通行密碼').press('Enter');
    await expect(page.getByTestId('reception-conversation')).toBeVisible();
    await page.getByTestId('reception-message-input').tap();
    await page.getByTestId('reception-message-input').pressSequentially('touch and keyboard');
    await page.getByRole('button', { name: '保存留言' }).tap();
    await expect(page.getByTestId('reception-message')).toHaveCount(1);
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      returnVisible: Boolean(document.querySelector('.reception-return')),
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
    expect(metrics.returnVisible).toBe(true);
  });
}
