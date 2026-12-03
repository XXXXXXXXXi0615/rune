import { expect, test, type Page } from '@playwright/test';
import { pbkdf2Sync } from 'node:crypto';

const STORAGE_KEY = 'rune-moon-gate-reception-v1';
const PASSCODE = 'd2-local-passcode';
const AUTH_HASH = '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d';

function seededReception(messages: Array<{ id: string; content: string; createdAt: number; status: 'local-unsent' }> = []) {
  const salt = Buffer.from('message-box-d2-synthetic-salt');
  const session = { id: 'd2-synthetic-session', createdAt: 1, messages };
  return JSON.stringify({
    version: 1,
    passcode: {
      algorithm: 'pbkdf2-sha256-v1',
      salt: salt.toString('base64'),
      verifier: pbkdf2Sync(PASSCODE, salt, 310_000, 32, 'sha256').toString('base64'),
      iterations: 310_000,
      createdAt: 1,
    },
    activeSessionId: session.id,
    sessions: [session],
  });
}

async function seed(page: Page, options: { reception?: string | null; theme?: 'light' | 'dark' } = {}) {
  const theme = options.theme ?? 'dark';
  await page.addInitScript(({ receptionKey, receptionState, theme, hash }) => {
    if (sessionStorage.getItem('__messageBoxD2Seeded')) return;
    localStorage.clear();
    sessionStorage.clear();
    sessionStorage.setItem('__messageBoxD2Seeded', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      theme,
      auth: { authEnabled: true, onboardingComplete: true, username: 'D2 QA', passwordHash: hash, isUnlocked: false },
      memoryEntries: [], todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], aiPrompting: { worldBookEntries: [] },
    }, version: 3 }));
    sessionStorage.removeItem('lunartide_auth_unlocked');
    sessionStorage.removeItem('lunartide_session');
    if (receptionState === null) localStorage.removeItem(receptionKey);
    else localStorage.setItem(receptionKey, receptionState);
    document.documentElement.setAttribute('data-theme', theme);
  }, { receptionKey: STORAGE_KEY, receptionState: options.reception === undefined ? seededReception() : options.reception, theme, hash: AUTH_HASH });
}

async function openPanel(page: Page) {
  await page.goto('/login');
  await expect(page.getByTestId('guest-lounge-trigger')).toBeVisible();
  await page.getByTestId('guest-lounge-trigger').click();
  await expect(page.getByTestId('reception-floating-panel')).toHaveJSProperty('open', true);
}

async function unlock(page: Page) {
  const passcode = page.getByLabel('留言箱通行密碼');
  await passcode.click();
  await passcode.pressSequentially(PASSCODE);
  await expect(passcode).toHaveValue(PASSCODE);
  await page.getByRole('button', { name: '開啟留言箱' }).click();
  await expect(page.getByTestId('reception-conversation')).toBeVisible();
}

test('formal Message Box preserves owner gate and keeps the existing local history readable', async ({ page }, testInfo) => {
  const previousMessage = { id: 'legacy-message', content: '舊本機留言', createdAt: 1_700_000_000_000, status: 'local-unsent' as const };
  await seed(page, { reception: seededReception([previousMessage]) });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/reception');
  await expect(page.getByRole('heading', { name: '留言箱' })).toBeVisible();
  await expect(page.getByText('Message Box', { exact: true })).toBeVisible();
  await expect(page.getByTestId('reception-message-input')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '確認清除' })).toHaveCount(0);
  const passcode = page.getByLabel('留言箱通行密碼');
  await passcode.click();
  await passcode.pressSequentially(PASSCODE);
  await expect(passcode).toHaveValue(PASSCODE);
  await page.getByRole('button', { name: '開啟留言箱' }).click();
  await expect(page.getByTestId('reception-message')).toContainText('舊本機留言');
  await expect(page.locator('.reception-surface')).not.toContainText(/模擬|原型：/);
  const asset = page.locator('.reception-rune-perch');
  await expect(asset).toBeVisible();
  expect(await asset.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  await expect(page.getByTestId('reception-message-input')).toHaveAttribute('maxlength', '2000');
  if (testInfo.project.name === 'chromium') {
    await page.screenshot({ path: testInfo.outputPath('message-box-d2-reception-1440x900-dark.png'), fullPage: true });
  }
});

test('save writes through the existing key, clears only after success, reloads, and sends no network request', async ({ page }, testInfo) => {
  await seed(page, { theme: 'light' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await openPanel(page);
  await expect(page.getByRole('heading', { name: '留言箱' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await unlock(page);

  const formalBefore = await page.evaluate(() => localStorage.getItem('lunartide_data'));
  const requests: string[] = [];
  page.on('request', request => {
    if (['fetch', 'xhr', 'websocket', 'eventsource'].includes(request.resourceType())) requests.push(request.url());
  });
  const text = '正式本機留言\n保留第二行';
  await page.getByTestId('reception-message-input').fill(text);
  expect(await page.evaluate(() => Object.keys(localStorage))).toContain(STORAGE_KEY);
  await page.getByRole('button', { name: '保存留言' }).dblclick();
  await expect(page.getByTestId('reception-save-success')).toContainText('已保存在此裝置 · 尚未送達');
  await expect(page.getByTestId('reception-message-input')).toHaveValue('');
  await expect(page.getByTestId('reception-message')).toContainText('正式本機留言');
  expect(await page.evaluate(() => localStorage.getItem('lunartide_data'))).toBe(formalBefore);
  const savedState = JSON.parse((await page.evaluate(key => localStorage.getItem(key), STORAGE_KEY)) ?? '{}');
  expect(savedState.sessions[0].messages.at(-1).content).toBe(text);
  expect(savedState.sessions[0].messages.filter((message: { content: string }) => message.content === text)).toHaveLength(1);
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('message-box')))).toEqual([]);
  expect(requests).toEqual([]);

  if (testInfo.project.name === 'chromium') {
    await page.screenshot({ path: testInfo.outputPath('message-box-d2-login-panel-light-desktop.png'), fullPage: true });
  }
  await page.reload();
  await expect(page.getByTestId('reception-floating-panel')).toHaveCount(0);
  await openPanel(page);
  await unlock(page);
  await expect(page.getByTestId('reception-message')).toContainText('正式本機留言');
});

test('login floating panel uses the accepted Message Box presentation on a phone-sized viewport', async ({ page }, testInfo) => {
  await seed(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openPanel(page);
  await unlock(page);
  const dialog = page.getByTestId('reception-floating-panel');
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  await expect(page.getByTestId('reception-message-input')).toHaveAttribute('maxlength', '2000');
  if (testInfo.project.name === 'chromium') {
    await page.screenshot({ path: testInfo.outputPath('message-box-d2-login-panel-390x844-dark.png') });
  }
});

test('storage failure retains the exact draft and allows a successful retry', async ({ page }) => {
  await seed(page);
  await page.goto('/reception');
  await unlock(page);
  const original = '失敗後保留：  空格、換行\n以及原文。';
  await page.getByTestId('reception-message-input').fill(original);
  await page.evaluate(key => {
    const nativeSetItem = Storage.prototype.setItem;
    (window as Window & { __d2NativeSetItem?: typeof Storage.prototype.setItem }).__d2NativeSetItem = nativeSetItem;
    Storage.prototype.setItem = function (name: string, value: string) {
      if (name === key) throw new DOMException('synthetic quota failure', 'QuotaExceededError');
      return nativeSetItem.call(this, name, value);
    };
  }, STORAGE_KEY);

  await page.getByRole('button', { name: '保存留言' }).click();
  await expect(page.getByTestId('reception-save-error')).toContainText('保存失敗');
  await expect(page.getByTestId('reception-message-input')).toHaveValue(original);
  await page.evaluate(() => {
    const nativeSetItem = (window as Window & { __d2NativeSetItem?: typeof Storage.prototype.setItem }).__d2NativeSetItem;
    if (nativeSetItem) Storage.prototype.setItem = nativeSetItem;
  });
  await page.getByRole('button', { name: '保存留言' }).click();
  await expect(page.getByTestId('reception-save-success')).toBeVisible();
  await expect(page.getByTestId('reception-message-input')).toHaveValue('');
  await expect(page.getByTestId('reception-message')).toContainText(original);
});

test('IME composition cannot submit until composition ends; Enter remains a newline', async ({ page }) => {
  await seed(page);
  await page.goto('/reception');
  await unlock(page);
  const textarea = page.getByTestId('reception-message-input');
  await textarea.fill('組字前');
  await textarea.dispatchEvent('compositionstart', { data: '漢' });
  await expect(page.getByRole('button', { name: '保存留言' })).toBeDisabled();
  await expect(textarea).toHaveValue('組字前');
  await expect(page.getByTestId('reception-message')).toHaveCount(0);
  await textarea.dispatchEvent('compositionend', { data: '漢' });
  await expect(page.getByRole('button', { name: '保存留言' })).toBeEnabled();
  await textarea.press('Enter');
  await expect(textarea).toHaveValue('組字前\n');
  await expect(page.getByTestId('reception-message')).toHaveCount(0);
  await page.getByRole('button', { name: '保存留言' }).click();
  await expect(page.getByTestId('reception-message')).toContainText('組字前');
});

test('panel close, Escape, and backdrop share draft confirmation and focus restoration', async ({ page }) => {
  await seed(page);
  await openPanel(page);
  await unlock(page);
  const textarea = page.getByTestId('reception-message-input');
  await textarea.fill('保護這份浮窗草稿');

  await page.getByRole('button', { name: '關閉留言箱' }).click();
  const confirmation = page.getByRole('dialog', { name: '放棄尚未保存的留言？' });
  await expect(confirmation).toBeVisible();
  await page.getByRole('button', { name: '繼續編輯' }).click();
  await expect(textarea).toHaveValue('保護這份浮窗草稿');
  await expect(textarea).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(confirmation).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(confirmation).toHaveCount(0);
  await expect(page.getByTestId('reception-floating-panel')).toHaveJSProperty('open', true);
  await expect(textarea).toHaveValue('保護這份浮窗草稿');

  await page.mouse.click(5, 5);
  await expect(confirmation).toBeVisible();
  await page.getByRole('button', { name: '放棄留言並離開' }).click();
  await expect(page.getByTestId('reception-floating-panel')).toHaveCount(0);
  await expect(page.getByTestId('guest-lounge-trigger')).toBeFocused();
});

test('direct route return and browser Back both guard an uncommitted draft', async ({ page }) => {
  await seed(page);
  await page.goto('/login');
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  await page.evaluate(() => {
    const state = { ...(history.state ?? {}), idx: (history.state?.idx ?? 0) + 1, key: 'd2-reception-entry' };
    history.pushState(state, '', '/reception');
    window.dispatchEvent(new PopStateEvent('popstate', { state }));
  });
  await expect(page.getByTestId('moon-gate-reception')).toBeVisible();
  await unlock(page);
  const textarea = page.getByTestId('reception-message-input');
  await textarea.fill('保護返回登入的草稿');
  await page.getByTestId('reception-page-return').click();
  await expect(page.getByRole('dialog', { name: '放棄尚未保存的留言？' })).toBeVisible();
  await page.getByRole('button', { name: '繼續編輯' }).click();
  await expect(page).toHaveURL(/\/reception$/);
  await expect(textarea).toHaveValue('保護返回登入的草稿');

  await page.evaluate(() => history.back());
  const backGuard = page.getByRole('dialog', { name: '放棄尚未保存的留言？' });
  await expect(backGuard).toBeVisible();
  await page.getByRole('button', { name: '放棄留言並離開' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

for (const viewport of [
  { width: 320, height: 740 },
  { width: 375, height: 812 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 390, height: 500 },
]) {
  test(`message composer, role art, and actions remain reachable at ${viewport.width}x${viewport.height}`, async ({ page }, testInfo) => {
    await seed(page, { theme: viewport.width === 375 ? 'light' : 'dark' });
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/reception');
    await unlock(page);
    const surface = page.getByTestId('moon-gate-reception');
    const textarea = page.getByTestId('reception-message-input');
    await textarea.fill('手機留言，文字與輸入保持可讀。');
    const layout = await page.evaluate(() => {
      const input = document.querySelector<HTMLTextAreaElement>('#reception-message-input')!;
      const character = document.querySelector<HTMLImageElement>('.reception-rune-perch')!;
      const noticeTitle = document.querySelector<HTMLElement>('.reception-notice strong')!;
      const card = document.querySelector<HTMLElement>('.reception-surface')!;
      return {
        width: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        input: input.getBoundingClientRect().toJSON(),
        character: character.getBoundingClientRect().toJSON(),
        noticeTitle: noticeTitle.getBoundingClientRect().toJSON(),
        card: card.getBoundingClientRect().toJSON(),
        reducedMotion: getComputedStyle(character).animationDuration,
        paper: getComputedStyle(input).backgroundColor,
        paperInk: getComputedStyle(input).color,
      };
    });
    expect(layout.scrollWidth).toBe(layout.width);
    expect(layout.input.x).toBeGreaterThanOrEqual(0);
    expect(layout.input.right).toBeLessThanOrEqual(viewport.width + 1);
    expect(layout.character.y).toBeGreaterThanOrEqual(0);
    expect(layout.character.bottom).toBeLessThanOrEqual(layout.noticeTitle.y + 1);
    await expect(page.getByRole('button', { name: '保存留言' })).toBeVisible();
    await expect(page.getByRole('button', { name: '結束會話' })).toBeVisible();
    await expect(page.getByTestId('reception-page-return')).toBeVisible();
    await expect(surface).toHaveAttribute('data-phase', 'open');
    if (viewport.width === 390 && viewport.height === 500 && testInfo.project.name === 'chromium') {
      await page.screenshot({ path: testInfo.outputPath('message-box-d2-reception-390x500-dark.png'), fullPage: true });
    }
    if (viewport.width === 390 && viewport.height === 844 && testInfo.project.name === 'chromium') {
      await page.screenshot({ path: testInfo.outputPath('message-box-d2-reception-390x844-dark.png'), fullPage: true });
    }
    expect(layout.character.width).toBeLessThanOrEqual(110);
    expect(Number.parseFloat(layout.reducedMotion)).toBeLessThanOrEqual(0.00001);
    expect(layout.paper).toBe('rgb(242, 234, 219)');
    expect(layout.paperInk).toBe('rgb(40, 54, 76)');
    if (viewport.width === 390 && viewport.height === 500) {
      const saveButton = page.getByRole('button', { name: '保存留言' });
      await saveButton.scrollIntoViewIfNeeded();
      const buttonBox = await saveButton.boundingBox();
      expect(buttonBox).not.toBeNull();
      expect(buttonBox!.y).toBeGreaterThanOrEqual(0);
      expect(buttonBox!.y + buttonBox!.height).toBeLessThanOrEqual(viewport.height);
    }
  });
}
