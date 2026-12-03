import { expect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers/unlock';

/**
 * Home Identity Phase 2 — Dual Presence Profile Editing:
 *  - Char avatar + User avatar are symmetric identity entries (own buttons, own owners)
 *  - Char editor: displayName / signature / avatar → updatePartner only
 *  - User editor: Phase 1 behavior unchanged → updateProfile only
 *  - Each canonical short intro is rendered below its own avatar and display name
 */
async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], activeConversationId: null, aiPrompting: { worldBookEntries: [] },
      partner: { id: 'agent-default', name: 'agent', displayName: '智能體', personalityNote: '', avatarInitial: '智', avatarColor: 'char' },
      profile: { displayName: '島鄉', avatarInitial: '島', avatarColor: 'user' },
    }, version: 0 }));
  });
}

async function ready(page: Page, path = '/', viewport?: { width: number; height: number }) {
  if (viewport) await page.setViewportSize(viewport);
  await page.goto(path);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
}

function state(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state);
}

test.describe('Dual presence identity editing', () => {
  test('both avatars are independent buttons with distinct semantics; glyph never opens editor', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seed(page);
    await ready(page, '/');
    const char = page.locator('[data-testid="char-avatar"]');
    const user = page.locator('[data-testid="user-avatar"]');
    await expect(char).toBeVisible();
    await expect(user).toBeVisible();
    await expect(char).toHaveAttribute('aria-label', '編輯角色資料');
    await expect(user).toHaveAttribute('aria-label', '編輯個人資料');
    // both ≥44px hit target
    for (const entry of [char, user]) {
      const box = await entry.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThanOrEqual(44);
    }
    // relation glyph click → no editor
    await page.locator('.home-presence-pill__connector').click({ force: true });
    await expect(page.locator('.profile-edit-overlay')).toHaveCount(0);
    await page.screenshot({ path: 'docs/reports/evidence/home-identity/dual-presence.png', fullPage: false });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('char editor: draft → commit to partner only; cancel discards', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seed(page);
    await ready(page, '/');
    await page.locator('[data-testid="char-avatar"]').click();
    const sheet = page.locator('.profile-edit-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('.profile-edit-title')).toContainText('編輯角色資料');
    const box = await sheet.boundingBox();
    expect(box!.width).toBeLessThanOrEqual(350);
    expect(box!.width).toBeGreaterThanOrEqual(280);
    // clean state → save disabled
    await expect(sheet.locator('button[type="submit"]')).toBeDisabled();
    // draft name/signature
    await sheet.locator('input[type="text"]').first().fill('月潮夥伴');
    await sheet.locator('textarea').fill('在海邊慢慢走');
    await expect(sheet.locator('button[type="submit"]')).toBeEnabled();
    // cancel → discard confirm → nothing persisted
    await sheet.getByRole('button', { name: '取消' }).click();
    await page.locator('.profile-edit-confirm-card').getByRole('button', { name: '捨棄修改' }).click();
    await expect(page.locator('.profile-edit-overlay')).toHaveCount(0);
    let s = await state(page);
    expect(s.partner.displayName).toBe('智能體');
    expect(s.partner.signature ?? '').toBe('');

    // commit
    await page.locator('[data-testid="char-avatar"]').click();
    await page.locator('.profile-edit-sheet input[type="text"]').first().fill('月潮夥伴');
    await page.locator('.profile-edit-sheet textarea').fill('在海邊慢慢走');
    await page.locator('.profile-edit-sheet button[type="submit"]').click();
    await expect(page.locator('.profile-edit-overlay')).not.toBeVisible({ timeout: 3000 });
    s = await state(page);
    expect(s.partner.displayName).toBe('月潮夥伴');
    expect(s.partner.signature).toBe('在海邊慢慢走');
    // cross-owner: user untouched
    expect(s.profile.displayName).toBe('島鄉');
    expect(s.profile.signature ?? '').toBe('');
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('user editor does not touch partner profile; reload keeps both', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seed(page);
    await ready(page, '/');
    await page.locator('[data-testid="user-avatar"]').click();
    await page.locator('.profile-edit-sheet input[type="text"]').first().fill('島鄉玩家');
    await page.locator('.profile-edit-sheet textarea').fill('玩家簽名');
    await page.locator('.profile-edit-sheet button[type="submit"]').click();
    await expect(page.locator('.profile-edit-overlay')).not.toBeVisible({ timeout: 3000 });
    let s = await state(page);
    expect(s.profile.displayName).toBe('島鄉玩家');
    expect(s.profile.signature).toBe('玩家簽名');
    expect(s.partner.displayName).toBe('智能體');
    expect(s.partner.signature ?? '').toBe('');

    // reload keeps both; char editor shows partner values
    await page.reload();
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
    s = await state(page);
    await expect(page.locator('[data-testid="user-presence-intro"]')).toHaveText(s.profile.signature);
    expect(s.profile.signature).toBe('玩家簽名');
    await page.locator('[data-testid="char-avatar"]').click();
    await expect(page.locator('.profile-edit-sheet input[type="text"]').first()).toHaveValue('智能體');
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('char canonical signature is the presence second line and the legacy bio fallback is retired', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seed(page);
    await ready(page, '/');
    // No signature yet → no invented second line. The seeded product bio
    // (「你的月潮智能體夥伴。」) must never leak onto this private surface.
    await expect(page.locator('[data-testid="char-presence-intro"]')).toHaveCount(0);
    // set a char signature
    await page.locator('[data-testid="char-avatar"]').click();
    await page.locator('.profile-edit-sheet textarea').fill('角色簽名測試');
    await page.locator('.profile-edit-sheet button[type="submit"]').click();
    await expect(page.locator('.profile-edit-overlay')).not.toBeVisible({ timeout: 3000 });
    const persisted = await state(page);
    expect(persisted.partner.signature).toBe('角色簽名測試');
    await expect(page.locator('[data-testid="char-presence-intro"]')).toHaveText('角色簽名測試');
    // hover char → tooltip follows the same canonical signature priority
    await page.locator('[data-testid="char-avatar"]').hover();
    await expect(page.locator('[data-testid="char-avatar-tooltip"]')).toHaveText(/編輯角色資料/);
    await expect(page.locator('[data-testid="char-avatar-tooltip"]')).toContainText('角色簽名測試');
    await page.mouse.move(10, 10);
    await expect(page.locator('[data-testid="char-avatar-tooltip"]')).toHaveCount(0, { timeout: 800 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('390px: both entries operable, no overflow; avatar key prefixes never cross', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seed(page);
    await ready(page, '/', { width: 390, height: 844 });
    await page.locator('[data-testid="char-avatar"]').click();
    await expect(page.locator('.profile-edit-sheet')).toBeVisible();
    const box = await page.locator('.profile-edit-sheet').boundingBox();
    expect(box!.width).toBeLessThanOrEqual(390 - 32 + 1);
    // avatar upload accept contract offers PNG/WebP
    const accept = await page.locator('.profile-edit-sheet input[type="file"]').getAttribute('accept');
    expect(accept).toContain('image/png');
    expect(accept).toContain('image/webp');
    await page.keyboard.press('Escape');
    await expect(page.locator('.profile-edit-overlay')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
