import { expect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers/unlock';

/**
 * Home Identity — Presence-Owned Profile Editing (Phase contract):
 *  - Header user avatar retired from the render path (brand + appearance remain)
 *  - Presence Capsule user avatar = single Home identity entry (aria 編輯個人資料)
 *  - Compact floating profile editor: 顯示名稱 / 簽名 / 頭像, draft→commit
 *  - Presence intro consumes bio first, then signature; empty → no placeholder
 */
async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], activeConversationId: null, aiPrompting: { worldBookEntries: [] },
      partner: { id: 'agent-default', name: 'agent', displayName: '智能體', personalityNote: '', avatarInitial: '智', avatarColor: 'char' },
      profile: { displayName: '島鄉', status: '', bio: '', signature: '', avatarInitial: '島', avatarColor: 'user' },
    }, version: 0 }));
  });
}

async function ready(page: Page, path = '/', viewport?: { width: number; height: number }) {
  if (viewport) await page.setViewportSize(viewport);
  await page.goto(path);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
}

test.describe('Presence-owned profile editing', () => {
  test('header avatar retired; presence capsule is the single identity entry', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    const rejections: string[] = [];
    await page.addInitScript(() => window.addEventListener('unhandledrejection', (event) => console.error('UNHANDLED_REJECTION', event.reason)));
    page.on('console', (message) => { if (message.text().includes('UNHANDLED_REJECTION')) rejections.push(message.text()); });
    await seed(page);
    await ready(page, '/settings');
    await expect(page.getByText('身份與頭像', { exact: true })).toHaveCount(0);

    await ready(page, '/');
    // 1-3: header = brand + appearance only; avatar gone from render path
    await expect(page.locator('.stb-avatar-btn')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '帳號選單' })).toHaveCount(0);
    await expect(page.locator('.home-theme-toggle')).toBeVisible();
    await expect(page.locator('.system-top-bar')).toContainText('Rune');
    // 4: presence user avatar present
    const entry = page.locator('[data-testid="user-avatar"]');
    await expect(entry).toBeVisible();
    await expect(entry).toHaveAttribute('aria-label', '編輯個人資料');
    // hit target ≥ 44px
    const box = await entry.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
    // partner/char avatar is now its own identity entry; capsule itself is not the button
    const charEntry = page.locator('[data-testid="char-avatar"]');
    await expect(charEntry).toBeVisible();
    await expect(charEntry).toHaveAttribute('aria-label', '編輯角色資料');
    await expect(page.locator('[data-testid="home-presence-pill"]')).not.toHaveAttribute('role', 'button');
    await page.locator('[data-testid="home-presence-pill"]').click({ position: { x: 6, y: 20 }, force: true });
    await expect(page.locator('.profile-edit-overlay')).toHaveCount(0);
    await page.screenshot({ path: 'docs/reports/evidence/home-identity/presence-entry.png', fullPage: true });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(rejections).toEqual([]);
  });

  test('compact editor opens with draft fields; cancel reverts; save commits', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seed(page);
    await ready(page, '/');
    await page.locator('[data-testid="user-avatar"]').click();
    const overlay = page.locator('.profile-edit-overlay');
    await expect(overlay).toBeVisible();
    const sheet = page.locator('.profile-edit-sheet');

    // 5-6: compact floating geometry (430px app frame class viewport)
    const box = await sheet.boundingBox();
    expect(box!.width).toBeLessThanOrEqual(350);
    expect(box!.width).toBeGreaterThanOrEqual(280);

    // save disabled when clean (draft == canonical)
    await expect(sheet.locator('button[type="submit"]')).toBeDisabled();

    // 7: 顯示名稱 editable
    const nameInput = sheet.locator('input[type="text"]').first();
    await expect(nameInput).toHaveValue('島鄉');
    // 8: 簽名 editable (label 簽名)
    await expect(sheet.getByText('簽名', { exact: true })).toBeVisible();
    const signatureInput = sheet.locator('textarea');
    await signatureInput.fill('浪潮測試簽名');
    await expect(sheet.locator('button[type="submit"]')).toBeEnabled();

    // 10: cancel (dirty → discard confirm) does not persist
    await sheet.getByRole('button', { name: '取消' }).click();
    const discardCard = page.locator('.profile-edit-confirm-card');
    await expect(discardCard).toBeVisible();
    await discardCard.getByRole('button', { name: '捨棄修改' }).click();
    await expect(overlay).toHaveCount(0);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.profile);
    expect(stored.signature ?? '').toBe('');

    // 11: save commits single canonical update
    await page.locator('[data-testid="user-avatar"]').click();
    await page.locator('.profile-edit-sheet textarea').fill('浪潮測試簽名');
    await page.locator('.profile-edit-sheet button[type="submit"]').click();
    await expect(page.locator('.profile-edit-overlay')).not.toBeVisible({ timeout: 3000 });
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.profile);
    expect(saved.signature).toBe('浪潮測試簽名');
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('Presence intro renders canonical signature when bio is empty and clamps long copy', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seed(page);
    await ready(page, '/');
    // 14: empty signature → no placeholder node
    await expect(page.locator('[data-testid="user-presence-intro"]')).toHaveCount(0);

    // save a signature via the editor
    await page.locator('[data-testid="user-avatar"]').click();
    await page.locator('.profile-edit-sheet textarea').fill('跟著潮汐慢慢走');
    await page.locator('.profile-edit-sheet button[type="submit"]').click();
    await expect(page.locator('.profile-edit-overlay')).not.toBeVisible({ timeout: 3000 });

    // 13: centered muted single-line preview under the capsule
    const signature = page.locator('[data-testid="user-presence-intro"]');
    await expect(signature).toHaveText('跟著潮汐慢慢走');
    const styles = await signature.evaluate((el) => {
      const s = window.getComputedStyle(el);
      return { size: s.fontSize, overflow: s.textOverflow, maxWidth: s.maxWidth };
    });
    expect(parseFloat(styles.size)).toBeLessThanOrEqual(13);
    expect(styles.overflow).toBe('ellipsis');
    expect(parseFloat(styles.maxWidth)).toBeLessThanOrEqual(230);

    // 15: long signature ellipses within the max width
    await page.locator('[data-testid="user-avatar"]').click();
    await page.locator('.profile-edit-sheet textarea').fill('這是一段非常非常非常長的簽名內容用來驗證單行刪節與寬度上限的表現是否正常');
    await page.locator('.profile-edit-sheet button[type="submit"]').click();
    await expect(page.locator('.profile-edit-overlay')).not.toBeVisible({ timeout: 3000 });
    const longBox = await page.locator('[data-testid="user-presence-intro"]').boundingBox();
    expect(longBox!.width).toBeLessThanOrEqual(230);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: 'docs/reports/evidence/home-identity/signature-ellipsis.png', fullPage: false });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('editor persists across reload; avatar swap path intact; 390px operable', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seed(page);
    await ready(page, '/', { width: 390, height: 844 });
    await page.locator('[data-testid="user-avatar"]').click();
    const sheet = page.locator('.profile-edit-sheet');
    await expect(sheet).toBeVisible();
    // compact within 390 frame
    const box = await sheet.boundingBox();
    expect(box!.width).toBeLessThanOrEqual(390 - 32 + 1);
    await page.locator('.profile-edit-sheet input[type="text"]').first().fill('潮汐測試者');
    await page.locator('.profile-edit-sheet textarea').fill('手機上的簽名');
    await page.locator('.profile-edit-sheet button[type="submit"]').click();
    await expect(page.locator('.profile-edit-overlay')).not.toBeVisible({ timeout: 3000 });
    // 12: reload keeps profile
    await page.reload();
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator('[data-testid="user-presence-intro"]')).toHaveText('手機上的簽名');
    await page.locator('[data-testid="user-avatar"]').click();
    await expect(page.locator('.profile-edit-sheet input[type="text"]').first()).toHaveValue('潮汐測試者');
    // 9: avatar swap button present (upload/replace)
    await expect(page.getByRole('button', { name: /上傳照片|更換照片/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.profile-edit-overlay')).toHaveCount(0);
    // header stays avatar-free; no horizontal overflow
    await expect(page.locator('.stb-avatar-btn')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('custom tooltip appears on hover/focus with delay; Escape closes editor without writing', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seed(page);
    await ready(page, '/');
    const entry = page.locator('[data-testid="user-avatar"]');
    await entry.hover();
    await expect(page.locator('[data-testid="user-avatar-tooltip"]')).toHaveCount(0, { timeout: 150 });
    await expect(page.locator('[data-testid="user-avatar-tooltip"]')).toHaveText('編輯個人資料', { timeout: 800 });
    await page.mouse.move(10, 10);
    await expect(page.locator('[data-testid="user-avatar-tooltip"]')).toHaveCount(0, { timeout: 800 });

    await entry.focus();
    await expect(page.locator('[data-testid="user-avatar-tooltip"]')).toBeVisible({ timeout: 800 });

    await entry.click();
    await page.locator('.profile-edit-sheet textarea').fill('不會被保存的草稿');
    await page.keyboard.press('Escape');
    const discardCard = page.locator('.profile-edit-confirm-card');
    await expect(discardCard).toBeVisible();
    await discardCard.getByRole('button', { name: '捨棄修改' }).click();
    await expect(page.locator('.profile-edit-overlay')).toHaveCount(0);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.profile);
    expect(stored.signature ?? '').toBe('');
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
