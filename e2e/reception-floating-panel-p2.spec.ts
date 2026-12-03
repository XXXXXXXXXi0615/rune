import { expect, test, type Page } from '@playwright/test';
import { pbkdf2Sync } from 'node:crypto';

const RECEPTION_KEY = 'rune-moon-gate-reception-v1';
const PASSCODE = 'moon-gate-local';
const LEGACY_HASH = '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d';

function initializedReceptionState() {
  const salt = Buffer.from('reception-test-salt');
  return JSON.stringify({
    version: 1,
    passcode: {
      algorithm: 'pbkdf2-sha256-v1',
      salt: salt.toString('base64'),
      verifier: pbkdf2Sync(PASSCODE, salt, 310_000, 32, 'sha256').toString('base64'),
      iterations: 310_000,
      createdAt: 1,
    },
    activeSessionId: null,
    sessions: [],
  });
}

async function seed(page: Page, initialized = true, theme: 'light' | 'dark' = 'dark') {
  await page.addInitScript(({ receptionKey, receptionState, hash, theme }) => {
    if (sessionStorage.getItem('__receptionP2Seeded')) return;
    sessionStorage.clear();
    sessionStorage.setItem('__receptionP2Seeded', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      theme,
      auth: { authEnabled: true, onboardingComplete: true, username: 'QA', passwordHash: hash, isUnlocked: false },
      memoryEntries: [], todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], aiPrompting: { worldBookEntries: [] },
    }, version: 3 }));
    if (receptionState) localStorage.setItem(receptionKey, receptionState);
    else localStorage.removeItem(receptionKey);
    document.documentElement.setAttribute('data-theme', theme);
  }, { receptionKey: RECEPTION_KEY, receptionState: initialized ? initializedReceptionState() : '', hash: LEGACY_HASH, theme });
}

async function openLogin(page: Page, viewport = { width: 1440, height: 900 }, initialized = true, theme: 'light' | 'dark' = 'dark') {
  await page.setViewportSize(viewport);
  await seed(page, initialized, theme);
  await page.goto('/login');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('guest-lounge-trigger')).toBeVisible();
}

async function openPanel(page: Page) {
  await page.getByTestId('guest-lounge-trigger').click();
  const dialog = page.getByTestId('reception-floating-panel');
  await expect(dialog).toHaveJSProperty('open', true);
  await expect(page).toHaveURL(/\/login$/);
  return dialog;
}

async function unlock(page: Page) {
  await page.getByLabel('留言箱通行密碼').fill(PASSCODE);
  await page.getByRole('button', { name: '開啟留言箱' }).click();
  await expect(page.getByTestId('reception-conversation')).toBeVisible();
}

test('native modal keeps the URL, locks background interaction, and restores opener focus', async ({ page }) => {
  await openLogin(page, undefined, false);
  const dialog = await openPanel(page);
  await expect(page.getByTestId('reception-owner-required')).toBeVisible();
  await expect(page.getByTestId('reception-passcode-setup')).toHaveCount(0);
  expect(await dialog.evaluate(element => element.matches(':modal'))).toBe(true);
  await expect(page.locator('.rlg-panel')).toHaveAttribute('data-drag-enabled', 'false');
  await expect(page.locator('.companion-pet-host')).toHaveCount(0);
  expect(await page.evaluate(() => document.querySelector('[data-testid="reception-floating-panel"]')?.contains(document.activeElement))).toBe(true);
  await page.getByRole('button', { name: '關閉留言箱' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('guest-lounge-trigger')).toBeFocused();
  await expect(page.locator('.rlg-panel')).toHaveAttribute('data-drag-enabled', 'true');
});

test('wrong and correct passcodes preserve modal focus containment and the original unlock contract', async ({ page }) => {
  await openLogin(page);
  const dialog = await openPanel(page);

  await page.getByLabel('留言箱通行密碼').fill('wrong-reception-passcode');
  await page.getByRole('button', { name: '開啟留言箱' }).click();
  await expect(page.getByRole('alert')).toContainText('留言箱通行密碼不正確');
  await expect(page.getByTestId('reception-conversation')).toHaveCount(0);

  await page.getByLabel('留言箱通行密碼').fill(PASSCODE);
  await page.getByRole('button', { name: '開啟留言箱' }).click();
  await expect(page.getByTestId('reception-conversation')).toBeVisible();

  for (let index = 0; index < 12; index += 1) {
    await page.keyboard.press(index === 11 ? 'Shift+Tab' : 'Tab');
    expect(await dialog.evaluate(element => {
      const active = document.activeElement;
      return element.contains(active) || active === document.body;
    })).toBe(true);
  }

  await page.getByTestId('rune-login-theme-toggle').evaluate(element => (element as HTMLElement).focus());
  expect(await dialog.evaluate(element => {
    const active = document.activeElement;
    return element.contains(active) || active === document.body;
  })).toBe(true);
});

test('saved session survives close and reopen while unsaved draft is discarded', async ({ page }) => {
  await openLogin(page);
  await openPanel(page);
  await unlock(page);
  await page.getByTestId('reception-message-input').fill('saved offline message');
  await page.getByRole('button', { name: '保存留言' }).click();
  await expect(page.getByTestId('reception-message')).toContainText('僅保存在此裝置 · 尚未送達');
  await page.getByTestId('reception-message-input').fill('discard this draft');
  await page.getByRole('button', { name: '關閉留言箱' }).click();
  await expect(page.getByRole('dialog', { name: '放棄尚未保存的留言？' })).toBeVisible();
  await page.getByRole('button', { name: '放棄留言並離開' }).click();

  await openPanel(page);
  await expect(page.getByTestId('reception-passcode-gate')).toBeVisible();
  await unlock(page);
  await expect(page.getByTestId('reception-message')).toContainText('saved offline message');
  await expect(page.getByTestId('reception-message-input')).toHaveValue('');

  await page.reload();
  await expect(page.getByTestId('reception-floating-panel')).toHaveCount(0);
  await openPanel(page);
  await unlock(page);
  await expect(page.getByTestId('reception-message')).toContainText('saved offline message');
});

test('Escape cancels clear confirmation before it closes the modal', async ({ page }) => {
  await openLogin(page);
  await openPanel(page);
  await unlock(page);
  await page.getByRole('button', { name: '清除本機會話' }).click();
  await expect(page.getByRole('button', { name: '確認清除' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: '確認清除' })).toHaveCount(0);
  await expect(page.getByTestId('reception-floating-panel')).toHaveJSProperty('open', true);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('reception-floating-panel')).toHaveCount(0);
  await expect(page.getByTestId('guest-lounge-trigger')).toBeFocused();
});

test('opening Reception cancels Entry Ritual and never unlocks Rune', async ({ page }) => {
  await openLogin(page);
  await page.getByTestId('rune-access-input').fill('wrong-access-key');
  await page.getByTestId('rune-enter').click();
  await expect(page.getByTestId('rune-entry-challenge')).toBeVisible();
  const generation = await page.getByTestId('rune-entry-challenge').getAttribute('data-generation-id');
  await page.getByTestId('guest-lounge-trigger').click();
  await expect(page.getByTestId('rune-entry-challenge')).toHaveCount(0);
  await page.getByRole('button', { name: '關閉留言箱' }).click();
  await expect(page.getByTestId('rune-access-input')).toBeEditable();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/calendar');
  await expect(page).toHaveURL(/\/login$/);
  expect(generation).not.toBeNull();
});

for (const viewport of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
  { width: 390, height: 500 },
]) {
  test(`${viewport.width}x${viewport.height} uses reachable modal geometry without overflow`, async ({ page }) => {
    await openLogin(page, viewport);
    const dialog = await openPanel(page);
    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 0.5);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 0.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
    if (viewport.width < 900) expect(box!.y + box!.height).toBeCloseTo(viewport.height, 0);
    await expect(page.getByRole('button', { name: '關閉留言箱' })).toBeVisible();
  });
}

test('wide viewport with a 430px Rune shell uses the bottom sheet', async ({ page }) => {
  await openLogin(page);
  await page.addStyleTag({ content: 'html,body,#root{width:430px!important;max-width:430px!important;margin-inline:auto!important}' });
  const dialog = await openPanel(page);
  const box = await dialog.boundingBox();
  expect(box!.width).toBeCloseTo(430, 0);
  expect(box!.x).toBeCloseTo(505, 0);
  expect(box!.y + box!.height).toBeCloseTo(900, 0);
});

test('theme parity and offline transport isolation preserve formal data', async ({ page }) => {
  await openLogin(page, { width: 1440, height: 900 }, true, 'light');
  const formalBefore = await page.evaluate(() => localStorage.getItem('lunartide_data'));
  const transport: string[] = [];
  page.on('request', request => {
    if (['fetch', 'xhr', 'websocket'].includes(request.resourceType())) transport.push(request.url());
  });
  await openPanel(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByTestId('moon-gate-reception')).toHaveCSS('color', 'rgb(20, 39, 67)');
  await unlock(page);
  await page.getByTestId('reception-message-input').fill('<img src=x onerror="window.__p2xss=1">');
  await page.getByRole('button', { name: '保存留言' }).click();
  await expect(page.getByTestId('reception-message')).toContainText('<img src=x');
  expect(await page.evaluate(() => (window as Window & { __p2xss?: number }).__p2xss)).toBeUndefined();
  expect(transport).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('lunartide_data'))).toBe(formalBefore);
});
