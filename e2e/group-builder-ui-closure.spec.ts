import { test, expect, type Page, type ConsoleMessage } from '@playwright/test';
import { openGroupBuilder } from './helpers/chatNavigation';

function monitor(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message: ConsoleMessage) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

async function dismissUpdateCenter(page: Page) {
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  const close = page.locator('[aria-label="關閉更新公告"]');
  if (await close.count()) await close.click();
}

async function seed(page: Page, identities: unknown[], conversations: unknown[]) {
  await page.addInitScript(({ identities: ids, conversations: convs }) => {
    const now = Date.now();
    if (!localStorage.getItem('lunartide-identities')) {
      localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities: ids }, version: 0 }));
    }
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' }, partner: { name: 'Rune', avatarInitial: 'R', avatarColor: 'char' }, conversations: convs, activeConversationId: 'direct', messages: [], userName: '測試' }, version: 0 }));
    }
    localStorage.setItem('lunartide_update_notes_v1', '[]');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, { identities, conversations });
}

const PRESET_SEED = (id: string, displayName: string, bio: string, aliases: string[]) => ({
  id, kind: 'ai', displayName, avatarVariants: [], defaultAvatarVariantId: '', bio, personaPrompt: '',
  mentionAliases: aliases, allowManualSpeaking: true, archived: false, createdAt: 1, updatedAt: 1,
});

const DIRECT = { id: 'direct', title: 'Rune', kind: 'direct', type: 'direct', participantIds: ['self', 'rune'], messages: [], createdAt: 1, updatedAt: 1 };

test.describe('Group Builder UX Closure — Custom Identities Only', () => {
  test('library hides pure legacy presets and shows exactly one Self; empty state when no custom roles', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, [PRESET_SEED('lunaris', 'LUNARIS', '你的潮汐伴侶', ['lunaris', 'luna']), PRESET_SEED('mira', 'MIRA', '月亮觀測者', ['mira'])], [DIRECT]);
    await page.goto('/chat');
    await dismissUpdateCenter(page);
    await openGroupBuilder(page);
    await expect(page.getByRole('dialog', { name: '建立群聊' })).toBeVisible();
    await expect(page.locator('.gc-library-grid .gc-library-card')).toHaveCount(0);
    await expect(page.locator('[data-testid="gc-library-self"]')).toBeVisible();
    await expect(page.locator('[data-testid="gc-library-self"]')).toContainText('你');
    await expect(page.locator('[data-testid="gc-library-self"]')).toContainText('已自動加入');
    await expect(page.locator('[data-testid="gc-library-self"] .gc-library-check')).toHaveCount(0);
    await expect(page.locator('.gc-identity-kind-badge', { hasText: '你' })).toHaveCount(0);
    await expect(page.locator('.gc-library-grid')).not.toContainText('LUNARIS');
    await expect(page.locator('.gc-library-grid')).not.toContainText('MIRA');
    await expect(page.locator('[data-testid="gc-library-empty"]')).toBeVisible();
    await expect(page.locator('[data-testid="gc-library-empty"]')).toContainText('還沒有建立其他角色');
    await expect(page.locator('.gc-builder-count')).toContainText('已選擇 0 位角色，加上你共 1 人');
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('create custom identity → appears immediately auto-selected and survives reload', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, [], [DIRECT]);
    await page.goto('/chat');
    await dismissUpdateCenter(page);
    await openGroupBuilder(page);
    await page.getByRole('button', { name: '＋ 建立新角色' }).click();
    const editor = page.getByRole('dialog', { name: '建立角色' });
    await expect(editor).toBeVisible();
    await editor.locator('input[placeholder="這位角色叫什麼？"]').fill('小滿');
    await editor.getByRole('button', { name: '建立角色' }).click();
    await expect(page.getByRole('dialog', { name: '建立角色' })).toHaveCount(0);
    await expect(page.locator('.gc-library-grid .gc-library-card.is-selected:not(.is-self)')).toContainText('小滿');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-identities') || '{}').state.identities.map((i: { displayName: string }) => i.displayName));
    expect(stored).toContain('小滿');
    await page.reload();
    await dismissUpdateCenter(page);
    await openGroupBuilder(page);
    await expect(page.locator('.gc-library-grid')).toContainText('小滿');
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('select member → group creation completes with Self + custom identity', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, [], [DIRECT]);
    await page.goto('/chat');
    await dismissUpdateCenter(page);
    await openGroupBuilder(page);
    await page.getByRole('button', { name: '＋ 建立新角色' }).click();
    const editor = page.getByRole('dialog', { name: '建立角色' });
    await editor.locator('input[placeholder="這位角色叫什麼？"]').fill('小滿');
    await editor.getByRole('button', { name: '建立角色' }).click();
    await expect(page.locator('.gc-library-card.is-selected:not(.is-self)')).toContainText('小滿');
    const sheet = page.getByRole('dialog', { name: '建立群聊' });
    await sheet.getByRole('button', { name: '下一步' }).click();
    await sheet.getByPlaceholder('替這個群聊取個名字').fill('小滿的群');
    await sheet.getByRole('button', { name: '下一步' }).click();
    await sheet.getByRole('button', { name: '建立群聊' }).click();
    await expect.poll(() => page.evaluate(() => {
      const convs = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations;
      return Boolean(convs.find((c: { groupParticipants?: { identityId: string }[] }) => c.groupParticipants?.some((gp) => gp.identityId.startsWith('role-'))));
    })).toBe(true);
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('legacy preset referenced by an existing conversation stays in the library', async ({ page }) => {
    const runtime = monitor(page);
    const legacyGroup = { id: 'legacy-g', title: '舊群聊', kind: 'group', type: 'group', groupParticipants: [{ identityId: 'self', role: 'member', order: 0, joinedAt: 1, replyPolicy: 'mention' }, { identityId: 'lunaris', role: 'member', order: 1, joinedAt: 1, replyPolicy: 'mention' }], participants: [], participantIds: ['self', 'lunaris'], messages: [], createdAt: 1, updatedAt: 1 };
    await seed(page, [PRESET_SEED('lunaris', 'LUNARIS', '你的潮汐伴侶', ['lunaris', 'luna'])], [DIRECT, legacyGroup]);
    await page.goto('/chat');
    await dismissUpdateCenter(page);
    await openGroupBuilder(page);
    await expect(page.locator('.gc-library-grid')).toContainText('LUNARIS');
    await page.getByRole('dialog', { name: '建立群聊' }).locator('.gc-sheet-close').click();
    await page.goto('/chat/legacy-g');
    await dismissUpdateCenter(page);
    await expect(page.locator('.cw-pill-header')).toContainText('舊群聊');
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('viewport sweep: builder stays contained, one Self, no overflow, controls >= 44', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, [], [DIRECT]);
    await page.goto('/chat');
    await dismissUpdateCenter(page);
    for (const vp of [
      { width: 360, height: 800 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      await openGroupBuilder(page);
      const sheet = page.getByRole('dialog', { name: '建立群聊' });
      await expect(sheet).toBeVisible();
      const box = await sheet.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await expect(page.locator('[data-testid="gc-library-self"]')).toHaveCount(1);
      const stepBtn = sheet.getByRole('button', { name: '下一步' });
      const stepBox = await stepBtn.boundingBox();
      expect(stepBox!.height).toBeGreaterThanOrEqual(44);
      const createBtn = page.getByRole('button', { name: '＋ 建立新角色' });
      const createBox = await createBtn.boundingBox();
      expect(createBox!.height).toBeGreaterThanOrEqual(44);
      const closeBtn = sheet.locator('.gc-sheet-close');
      const closeBox = await closeBtn.boundingBox();
      expect(closeBox!.width).toBeGreaterThanOrEqual(44);
      expect(closeBox!.height).toBeGreaterThanOrEqual(44);
      await sheet.locator('.gc-sheet-close').click();
    }
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('badge contract: exactly one 你, custom user role shows 角色, AI identity shows AI', async ({ page }) => {
    // Builder library badges (library UI) keep 角色; identity surfaces use 成員.
    const runtime = monitor(page);
    await seed(page, [
      PRESET_SEED('lunaris', 'LUNARIS', '你的潮汐伴侶', ['lunaris', 'luna']),
      { id: 'custom-user', kind: 'user', displayName: '小滿', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [], allowManualSpeaking: true, archived: false, createdAt: 1, updatedAt: 1 },
      { id: 'custom-ai', kind: 'ai', displayName: '霜', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [], allowManualSpeaking: true, archived: false, createdAt: 1, updatedAt: 1 },
    ], [DIRECT]);
    await page.goto('/chat');
    await dismissUpdateCenter(page);
    await openGroupBuilder(page);
    await expect(page.locator('.gc-identity-kind-badge', { hasText: '你' })).toHaveCount(0);
    await expect(page.locator('.gc-library-self-label')).toHaveText('你');
    await expect(page.locator('.gc-library-grid .gc-identity-kind-badge', { hasText: '角色' })).toHaveCount(1);
    await expect(page.locator('.gc-library-grid .gc-identity-kind-badge', { hasText: 'AI' })).toHaveCount(1);
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('identity editor: simplified manual-only form, no AI fields, CTA = 建立角色', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, [], [DIRECT]);
    await page.goto('/chat');
    await dismissUpdateCenter(page);
    await openGroupBuilder(page);
    await page.getByRole('button', { name: '＋ 建立新角色' }).click();
    const editor = page.getByRole('dialog', { name: '建立角色' });
    await expect(editor.getByRole('button', { name: 'AI 進階設定' })).toHaveCount(0);
    await expect(editor.getByRole('group', { name: '角色類型' })).toHaveCount(0);
    await expect(editor.getByText('Persona prompt')).toHaveCount(0);
    await expect(editor.getByText('Provider')).toHaveCount(0);
    await expect(editor.getByText('Model')).toHaveCount(0);
    await expect(editor.locator('input[type="range"]')).toHaveCount(0);
    await expect(editor.locator('input[placeholder="這位角色叫什麼？"]')).toBeVisible();
    await expect(editor.locator('textarea[placeholder="一句話介紹這個角色"]')).toBeVisible();
    await expect(editor.locator('input[placeholder="以逗號分隔"]')).toBeVisible();
    await editor.locator('input[placeholder="這位角色叫什麼？"]').fill('小滿');
    await editor.getByRole('button', { name: '建立角色' }).click();
    await page.locator('.gc-library-grid .gc-identity-kind-badge', { hasText: '角色' }).first().waitFor();
    await expect(page.locator('.gc-library-grid .gc-identity-kind-badge', { hasText: '角色' })).toHaveCount(1);
    await expect(page.locator('.gc-library-grid .gc-identity-kind-badge', { hasText: 'AI' })).toHaveCount(0);
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('authenticated Chat never mounts Companion while builder remains usable', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, [], [DIRECT]);
    await page.goto('/chat');
    await dismissUpdateCenter(page);
    await expect(page.locator('.companion-pet-host')).toHaveCount(0);
    await openGroupBuilder(page);
    await expect(page.locator('.companion-pet-host')).toHaveCount(0);
    await page.getByRole('button', { name: '＋ 建立新角色' }).click();
    await expect(page.getByRole('dialog', { name: '建立角色' })).toBeVisible();
    await expect(page.locator('.companion-pet-host')).toHaveCount(0);
    await page.getByRole('dialog', { name: '建立角色' }).getByRole('button', { name: '取消' }).click();
    await expect(page.getByRole('dialog', { name: '建立群聊' })).toBeVisible();
    await expect(page.locator('.companion-pet-host')).toHaveCount(0);
    await page.getByRole('dialog', { name: '建立群聊' }).locator('.gc-sheet-close').click();
    await expect(page.locator('.companion-pet-host')).toHaveCount(0);
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('selector surfaces show secondary labels (你 / 成員 / AI)', async ({ page }) => {
    const runtime = monitor(page);
    const groupWithAll = { id: 'rel-all', title: '混合群', kind: 'group', type: 'group', groupParticipants: [
      { identityId: 'self', role: 'admin', order: 0, joinedAt: 1, replyPolicy: 'smart' },
      { identityId: 'custom-ai', role: 'member', order: 1, joinedAt: 1, replyPolicy: 'mention' },
      { identityId: 'custom-user', role: 'member', order: 2, joinedAt: 1, replyPolicy: 'mention' },
    ], participants: [], participantIds: ['self', 'custom-ai', 'custom-user'], messages: [], createdAt: 1, updatedAt: 1 };
    await seed(page, [
      { id: 'custom-ai', kind: 'ai', displayName: '霜', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [], allowManualSpeaking: true, archived: false, createdAt: 1, updatedAt: 1 },
      { id: 'custom-user', kind: 'user', displayName: '小滿', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [], allowManualSpeaking: true, archived: false, createdAt: 1, updatedAt: 1 },
    ], [DIRECT, groupWithAll]);
    await page.goto('/chat/rel-all');
    await dismissUpdateCenter(page);
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '閱讀視角' }).click();
    const perspectiveSheet = page.getByRole('dialog', { name: '閱讀視角' });
    await expect(perspectiveSheet.locator('.mc-perspective-list')).toContainText('你');
    await expect(perspectiveSheet.locator('.mc-perspective-list')).toContainText('AI');
    await expect(perspectiveSheet.locator('.mc-perspective-list')).toContainText('成員');
    await perspectiveSheet.getByRole('button', { name: '關閉' }).click();
    await page.locator('.current-speaker-trigger').click();
    const speakerSheet = page.getByRole('dialog', { name: '選擇發言身份' });
    await expect(speakerSheet.locator('.mc-speaker-card', { hasText: 'AI' })).toHaveCount(1);
    await expect(speakerSheet.locator('.mc-speaker-card', { hasText: '成員' })).toHaveCount(1);
    await speakerSheet.getByRole('button', { name: '關閉' }).click();
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '群聊資料' }).click();
    await expect(page.locator('.gc-member-participant-kind', { hasText: 'AI' })).toHaveCount(1);
    await expect(page.locator('.gc-member-participant-kind', { hasText: '成員' })).toHaveCount(1);
    await expect(page.locator('.gc-member-participant-kind', { hasText: '你' })).toHaveCount(1);
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });
});
