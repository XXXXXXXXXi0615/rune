import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const viewports = [
  { width: 360, height: 800 }, { width: 390, height: 844 },
  { width: 430, height: 932 }, { width: 1440, height: 900 },
];

async function ready(page: Page, route: string) {
  await unlockWithDefaults(page);
  await page.goto(route);
  await prepareInteractiveApp(page);
}

function errorsFor(page: Page) {
  const errors = collectErrors(page);
  const rejections: string[] = [];
  page.on('pageerror', (error) => { if (/unhandledrejection/i.test(error.message)) rejections.push(error.message); });
  return { ...errors, rejections };
}

async function persistedIdentity(page: Page) {
  return page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state;
    return { profile: state.profile, partner: state.partner, aiPrompting: state.aiPrompting, providers: state.providers,
      hasSettingsIdentity: Object.prototype.hasOwnProperty.call(state, 'settingsIdentity') };
  });
}

test('User and Rune routes read canonical owners; cancel is zero-write', async ({ page }) => {
  const errors = errorsFor(page);
  await ready(page, '/settings');
  await expect(page.locator('[data-settings-group="us"]')).toContainText('我的資料');
  await expect(page.locator('[data-settings-group="us"]')).toContainText('Rune 的資料');
  const before = await persistedIdentity(page);

  await page.locator('[data-settings-row="user-profile"]').click();
  const userEditor = page.locator('[data-testid="profile-editor"][data-identity-target="user"]');
  await expect(userEditor).toBeVisible();
  await expect(userEditor.getByLabel('顯示名稱')).toHaveValue(before.profile.displayName);
  await userEditor.getByRole('button', { name: '取消' }).click();
  await expect(page).toHaveURL(/\/settings$/);

  await page.locator('[data-settings-row="rune-profile"]').click();
  const runeEditor = page.locator('[data-testid="profile-editor"][data-identity-target="rune"]');
  await expect(runeEditor).toBeVisible();
  await expect(runeEditor.getByLabel('顯示名稱')).toHaveValue(before.partner.displayName || '智能體');
  await runeEditor.getByRole('button', { name: '取消' }).click();
  expect(await persistedIdentity(page)).toEqual(before);
  expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]); expect(errors.rejections).toEqual([]);
});

test('Settings saves both identities through canonical owners and Home updates without reload', async ({ page }) => {
  const errors = errorsFor(page);
  await ready(page, '/settings/us/user');
  const before = await persistedIdentity(page);
  let editor = page.locator('[data-testid="profile-editor"]');
  await editor.getByLabel('顯示名稱').fill('Hibiki Phase1C');
  await editor.getByLabel('簽名').fill('今天在這裡');
  await editor.getByRole('button', { name: '儲存' }).click();
  await expect(page).toHaveURL(/\/settings$/, { timeout: 3000 });

  await page.goto('/settings/us/rune');
  await prepareInteractiveApp(page);
  editor = page.locator('[data-testid="profile-editor"]');
  await editor.getByLabel('顯示名稱').fill('Rune Phase1C');
  await editor.getByLabel('簽名').fill('正在陪著你');
  await editor.getByRole('button', { name: '儲存' }).click();
  await expect(page).toHaveURL(/\/settings$/, { timeout: 3000 });

  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.locator('[data-presence-user-entry] .home-presence-pill__name')).toHaveText('Hibiki Phase1C');
  await expect(page.locator('[data-presence-char-entry] .home-presence-pill__name')).toHaveText('Rune Phase1C');
  const stored = await persistedIdentity(page);
  expect(stored.profile.displayName).toBe('Hibiki Phase1C');
  expect(stored.profile.signature).toBe('今天在這裡');
  expect(stored.partner.displayName).toBe('Rune Phase1C');
  expect(stored.partner.signature).toBe('正在陪著你');
  expect(stored.hasSettingsIdentity).toBe(false);
  expect(stored.aiPrompting).toEqual(before.aiPrompting);
  expect(stored.providers).toEqual(before.providers);

  await page.reload(); await prepareInteractiveApp(page);
  await expect(page.locator('[data-presence-char-entry] .home-presence-pill__name')).toHaveText('Rune Phase1C');
  expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]); expect(errors.rejections).toEqual([]);
});

test('avatar replacement stores Blob in canonical IndexedDB and metadata in profile only', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright WebKit cannot persist Blob values in IndexedDB');
  await ready(page, '/settings/us/user');
  await page.locator('[data-testid="profile-editor"] input[type="file"]').setInputFiles('public/branding/rune/rune-logo-neutral.png');
  await expect(page.locator('[data-testid="profile-editor"]')).toContainText('更換照片');
  await page.getByRole('button', { name: '儲存' }).click();
  const proof = await page.evaluate(async () => {
    const profile = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.profile;
    const meta = profile.avatarImage;
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const request = indexedDB.open('lunartide-pet-images', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result; const get = db.transaction('images').objectStore('images').get(meta.key);
        get.onsuccess = () => { db.close(); resolve(get.result); }; get.onerror = () => reject(get.error);
      };
    });
    return { meta, blobSize: blob?.size || 0, inlineBase64: JSON.stringify(profile).includes('data:image') };
  });
  expect(proof.meta.storage).toBe('indexeddb'); expect(proof.meta.key).toMatch(/^avatar-user-/);
  expect(proof.blobSize).toBeGreaterThan(0); expect(proof.inlineBase64).toBe(false);
});

for (const viewport of viewports) {
  test(`${viewport.width}x${viewport.height} editors remain inside viewport with 44px controls`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await ready(page, '/settings/us/rune');
    const editor = page.locator('[data-testid="profile-editor"]');
    const box = await editor.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= viewport.width).toBeTruthy();
    const controls = await editor.locator('button, input:not([type="file"]), textarea').evaluateAll((nodes) => nodes.map((node) => {
      const rect = node.getBoundingClientRect(); return { width: rect.width, height: rect.height };
    }));
    expect(controls.every(({ width, height }) => width >= 44 && height >= 44)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}
