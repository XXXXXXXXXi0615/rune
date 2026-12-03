import { test, expect, type Page, type ConsoleMessage } from '@playwright/test';
import { openGroupBuilder } from './helpers/chatNavigation';

const HOOK_ERROR_PATTERNS = [
  'Rendered more hooks',
  'Rendered fewer hooks',
  'change in the order of Hooks',
];

type Captured = {
  consoleErrors: string[];
  pageErrors: string[];
};

function captureErrors(page: Page): Captured {
  const captured: Captured = { consoleErrors: [], pageErrors: [] };
  page.on('console', (message: ConsoleMessage) => {
    if (message.type() === 'error') captured.consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => {
    captured.pageErrors.push(String(error));
  });
  return captured;
}

function identity(id: string, kind: 'user' | 'ai', displayName: string) {
  const now = Date.now();
  return {
    id,
    kind,
    displayName,
    avatarVariants: [],
    defaultAvatarVariantId: '',
    bio: '',
    personaPrompt: '',
    mentionAliases: [id],
    allowManualSpeaking: true,
    archived: false,
    createdAt: now,
    updatedAt: now,
  };
}

async function seedIdentities(page: Page, ids: Array<{ id: string; kind: 'user' | 'ai'; name: string }>) {
  // External font CDN may be unreachable in CI/offline runs and would block the window load event.
  await page.route('**://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', (route) => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
  const identities = ids.map((entry) => identity(entry.id, entry.kind, entry.name));
  await page.addInitScript((payload) => {
    window.localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities: payload }, version: 0 }));
    window.localStorage.setItem('lunartide_data', JSON.stringify({
      state: { auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false } },
      version: 0,
    }));
    window.localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, identities);
}

async function createGroup(page: Page, memberPicks = 2) {
  const back = page.getByRole('button', { name: '返回聊天列表' });
  if (await back.count()) await back.click();
  await openGroupBuilder(page);
  const sheet = page.getByRole('dialog', { name: '建立群聊' });
  const cards = page.locator('.gc-library-card');
  // The library hides untouched legacy presets, so only user-created roles are
  // selectable. Tests that seed a single role pick exactly one member.
  for (let index = 0; index < memberPicks; index += 1) await cards.nth(index).click();
  await sheet.getByRole('button', { name: '下一步' }).click();
  await sheet.getByPlaceholder('替這個群聊取個名字').fill('Composer Runtime Group');
  await sheet.getByRole('button', { name: '下一步' }).click();
  await sheet.getByRole('button', { name: '建立群聊', exact: true }).click();
  await expect(page.locator('.gc-sheet')).toHaveCount(0);
}

async function openFreshDirectConversation(page: Page) {
  await page.goto('/chat');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  const updateClose = page.getByRole('button', { name: '關閉更新公告' });
  if (await updateClose.count()) await updateClose.click();
  await page.getByRole('button', { name: '新建私聊' }).click();
  await page.waitForSelector('.chat-workspace', { timeout: 10000 });
}

function assertClean(captured: Captured) {
  const hookErrors = [...captured.consoleErrors, ...captured.pageErrors]
    .filter((text) => HOOK_ERROR_PATTERNS.some((pattern) => text.includes(pattern)));
  expect(hookErrors, 'hooks order errors').toEqual([]);
  expect(captured.pageErrors, 'pageerror should be empty').toEqual([]);
  expect(captured.consoleErrors, 'console.error should be empty').toEqual([]);
}

test.describe('Chat Runtime P0 — SpeakerSheet hooks & ChatComposerShell', () => {
  test('desktop: private + group composer, SpeakerSheet open/close/switch, rapid toggle', async ({ page }) => {
    const captured = captureErrors(page);
    await seedIdentities(page, [
      { id: 'self', kind: 'user', name: '我' },
      { id: 'lunaris', kind: 'ai', name: 'LUNARIS' },
      { id: 'clawd', kind: 'ai', name: 'CLAWD' },
    ]);

    // 1-2. open /chat — private composer
    await openFreshDirectConversation(page);
    await expect(page.locator('.chat-composer-shell')).toHaveCount(1);
    await expect(page.locator('.current-speaker-trigger')).toHaveCount(0);
    await expect(page.locator('.mc-speaker-strip')).toHaveCount(0);
    await expect(page.locator('.luna-offline-banner')).toHaveCount(0);
    await page.screenshot({ path: 'screenshots/p0-desktop-private-composer.png' });

    // 3. group composer
    await createGroup(page);
    await expect(page.locator('.chat-composer-shell')).toHaveCount(1);
    const trigger = page.locator('.current-speaker-trigger');
    await expect(trigger).toHaveCount(1);
    await expect(trigger).toHaveAttribute('aria-label', /目前以 .+ 身分發言，點擊切換/);
    await page.screenshot({ path: 'screenshots/p0-desktop-group-composer.png' });

    // 4. open SpeakerSheet
    await trigger.click();
    await expect(page.locator('.mc-speaker-sheet')).toBeVisible();
    await page.screenshot({ path: 'screenshots/p0-desktop-speaker-sheet.png' });

    // 6. switch speaker → LUNARIS (new groups no longer expose narrator)
    await page.locator('.mc-speaker-card', { hasText: 'LUNARIS' }).click();
    await expect(page.locator('.mc-speaker-sheet')).toHaveCount(0);
    await expect(page.locator('.mc-overlay')).toHaveCount(0);
    await expect(trigger).toHaveAttribute('aria-label', /目前以 LUNARIS 身分發言/);
    await page.screenshot({ path: 'screenshots/p0-desktop-after-switch.png' });

    // 5+10. rapid open/close 10x
    for (let i = 0; i < 10; i += 1) {
      await trigger.click();
      await expect(page.locator('.mc-speaker-sheet')).toBeVisible();
      await page.locator('.mc-speaker-sheet .mc-icon-button[aria-label="關閉"]').click();
      await expect(page.locator('.mc-speaker-sheet')).toHaveCount(0);
    }
    await expect(page.locator('.mc-overlay')).toHaveCount(0);

    // Old structures stay gone
    await expect(page.locator('.mc-speaker-strip')).toHaveCount(0);
    await expect(page.locator('.mc-composer-stack')).toHaveCount(0);
    await expect(page.locator('.luna-offline-banner')).toHaveCount(0);

    // No text bounding box overlaps composer input
    const composerBox = await page.locator('.cw-main .tg-composer').boundingBox();
    const noticeCount = await page.locator('.chat-composer-notice').count();
    if (noticeCount > 0 && composerBox) {
      const noticeBox = await page.locator('.chat-composer-notice').boundingBox();
      expect(noticeBox!.y + noticeBox!.height).toBeLessThanOrEqual(composerBox.y + 1);
    }

    assertClean(captured);
  });

  test('desktop: user identities remain valid speaker choices without legacy linking UI', async ({ page }) => {
    const captured = captureErrors(page);
    // Only user-kind identities: the group has no AI friend → empty state
    await seedIdentities(page, [
      { id: 'self', kind: 'user', name: '我' },
      { id: 'guest', kind: 'user', name: '訪客' },
    ]);
    await openFreshDirectConversation(page);
    await createGroup(page, 1);

    const trigger = page.locator('.current-speaker-trigger');
    await expect(trigger).toHaveCount(1);
    await trigger.click();
    await expect(page.locator('.mc-speaker-sheet')).toBeVisible();
    await expect(page.locator('.mc-speaker-grid')).toBeVisible();
    await expect(page.locator('.mc-speaker-card')).toHaveCount(2);
    await expect(page.locator('.mc-speaker-sheet')).not.toContainText('連結月潮');
    await page.screenshot({ path: 'screenshots/p0-desktop-empty-state.png' });

    await page.locator('.mc-speaker-sheet .mc-icon-button[aria-label="關閉"]').click();

    assertClean(captured);
  });

  test('390px: composer layout, bottom sheet, no horizontal overflow', async ({ page }) => {
    const captured = captureErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedIdentities(page, [
      { id: 'self', kind: 'user', name: '我' },
      { id: 'lunaris', kind: 'ai', name: 'LUNARIS' },
      { id: 'clawd', kind: 'ai', name: 'CLAWD' },
    ]);
    await openFreshDirectConversation(page);

    await createGroup(page);

    await expect(page.locator('.chat-composer-shell')).toHaveCount(1);
    const trigger = page.locator('.current-speaker-trigger');
    await expect(trigger).toBeVisible();

    // trigger collapses to avatar (name hidden) and keeps >=44px touch target
    await expect(page.locator('.current-speaker-name')).toBeHidden();
    const triggerBox = await trigger.boundingBox();
    expect(triggerBox!.height).toBeGreaterThanOrEqual(44);

    // input capsule not squeezed
    const capsule = await page.locator('.cw-main .tg-input-capsule').boundingBox();
    expect(capsule!.width).toBeGreaterThan(120);

    // no horizontal overflow
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    await page.screenshot({ path: 'screenshots/p0-390-group-composer.png' });

    // bottom sheet
    await trigger.click();
    await expect(page.locator('.mc-speaker-sheet')).toBeVisible();
    await page.screenshot({ path: 'screenshots/p0-390-speaker-sheet.png' });
    await page.locator('.mc-speaker-sheet .mc-icon-button[aria-label="關閉"]').click();
    await expect(page.locator('.mc-overlay')).toHaveCount(0);

    // composer bottom stays inside viewport (not hidden behind dock — dock is not rendered on /chat)
    const shellBox = await page.locator('.chat-composer-shell').boundingBox();
    expect(shellBox!.y + shellBox!.height).toBeLessThanOrEqual(844);

    assertClean(captured);
  });

  test('dark mode: group composer + speaker sheet render without errors', async ({ page }) => {
    const captured = captureErrors(page);
    await seedIdentities(page, [
      { id: 'self', kind: 'user', name: '我' },
      { id: 'lunaris', kind: 'ai', name: 'LUNARIS' },
      { id: 'clawd', kind: 'ai', name: 'CLAWD' },
    ]);
    await openFreshDirectConversation(page);
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await createGroup(page);
    await expect(page.locator('.chat-composer-shell')).toHaveCount(1);
    await page.screenshot({ path: 'screenshots/p0-desktop-dark-group-composer.png' });
    await page.locator('.current-speaker-trigger').click();
    await expect(page.locator('.mc-speaker-sheet')).toBeVisible();
    assertClean(captured);
  });
});
