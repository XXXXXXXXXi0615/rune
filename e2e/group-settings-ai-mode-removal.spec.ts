import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Group Settings — 「默認 AI 回應方式」 presentation removal.
 *
 * The per-group default reply-mode control (label + select + its row) is retired from
 * `GroupProfileDrawer`. `replyPolicy` itself is NOT retired: it stays the schema/runtime
 * compatibility carrier (storage migration, `groupAiModeFromLegacy`, `selectGroupResponders`,
 * tray projection), and this spec proves those readers still work.
 *
 * Contract:
 *   1. the control is absent from the DOM (no hidden/disabled remnant) while every
 *      neighbouring control survives
 *   2. no orphaned layout space is left between the surrounding fields
 *   3. browsing the drawer writes nothing, and the stored policy is still projected
 *      at runtime (tray metric) and still persisted for a surviving edit path
 *   4. dark/light × 390/430/1440 evidence
 */

type Kind = 'user' | 'ai';

const MEMBER_NAMES = ['星河', 'AHRI', 'Owl', '阿澈', 'Nova', '小滿', 'Kaede', '凛', 'Milo'];
const RETIRED_LABEL = '默認 AI 回應方式';
const RETIRED_OPTIONS = ['只在被點名時', '智能選擇', '輪流回應', '指定成員回應'];
const DRAWER = '.mc-group-drawer';
const EVIDENCE = 'docs/reports/evidence/group-settings-ai-mode-removal';

function identity(id: string, kind: Kind, displayName: string) {
  const now = Date.now();
  return {
    id, kind, displayName,
    avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '',
    mentionAliases: [id], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now,
  };
}

/** Group seeded with a stored `replyPolicy` so the compatibility carrier is exercised. */
async function seed(page: Page, theme: 'light' | 'dark', replyPolicy = 'smart') {
  const now = Date.now();
  const memberIds = ['self', ...MEMBER_NAMES.map((_, index) => `m${index + 1}`)];
  const group = {
    id: 'tray-group', kind: 'group', type: 'group',
    title: '潮汐議事廳', customTitle: '潮汐議事廳',
    announcement: '今晚的觀測排程已更新。',
    messages: [
      { id: 'g-1', type: 'text', sender: 'me', senderParticipantId: 'self', senderSnapshot: { identityId: 'self', displayName: '我', fallbackSeed: 'self', kind: 'user' }, content: '第一則', time: new Date(now - 60000).toISOString(), status: 'read' },
      { id: 'g-2', type: 'text', sender: 'assistant', senderParticipantId: 'm1', senderSnapshot: { identityId: 'm1', displayName: '星河', fallbackSeed: 'm1', kind: 'ai' }, content: '第二則', time: new Date(now - 30000).toISOString(), status: 'read' },
    ],
    createdAt: now, updatedAt: now, lastMessageAt: now,
    participantIds: memberIds,
    participants: memberIds.map((memberId) => ({ id: memberId, name: memberId, avatarInitial: 'M', avatarColor: 'char', controlMode: memberId === 'self' ? 'user' : 'auto', isSelf: memberId === 'self' })),
    groupParticipants: memberIds.map((identityId, order) => ({ identityId, order, joinedAt: now, role: identityId === 'self' ? 'admin' : 'member', replyPolicy: 'smart', aiParticipationMode: 'automatic' })),
    currentSpeakerParticipantId: 'self',
    replyPolicy,
    muted: false,
    savedToContacts: true,
  };
  const direct = { id: 'tray-direct', kind: 'direct', type: 'direct', title: 'LUNARIS', messages: [], createdAt: now, updatedAt: now, participantIds: ['self', 'lunaris'] };

  await page.addInitScript(({ seededTheme, identities, conversations }) => {
    localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities }, version: 0 }));
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      theme: seededTheme,
      auth: { authEnabled: true, username: '測試', passwordHash: 'test', isUnlocked: false },
      profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
      conversations, activeConversationId: 'tray-group', messages: [], userName: '測試',
    }, version: 0 }));
    localStorage.setItem('lunartide_update_notes_v1', '[]');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, {
    seededTheme: theme,
    identities: [identity('self', 'user', '我'), identity('lunaris', 'ai', 'LUNARIS'), ...MEMBER_NAMES.map((name, index) => identity(`m${index + 1}`, 'ai' as const, name))],
    conversations: [direct, group],
  });
}

function monitor(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message: ConsoleMessage) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

async function openGroup(page: Page) {
  await page.route('**://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', (route) => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
  await page.goto('/chat/tray-group');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  const close = page.locator('[aria-label="關閉更新公告"]');
  if (await close.count()) await close.click();
  await expect(page.locator('.cw-pill-header')).toBeVisible();
}

async function openDrawer(page: Page) {
  await page.locator('.cw-conversation-title-button').click();
  await expect(page.locator(DRAWER)).toBeVisible();
  await expect(page.locator(`${DRAWER} .mc-group-drawer-body`)).toBeVisible();
  return page.locator(DRAWER);
}

/** The drawer's own dismissal owner is the header close control (no Escape handler). */
async function closeDrawer(page: Page) {
  await page.locator(`${DRAWER} button[aria-label="關閉"]`).click();
  await expect(page.locator(DRAWER)).toHaveCount(0);
}

function writeEvidence(name: string, payload: unknown) {
  fs.mkdirSync(EVIDENCE, { recursive: true });
  fs.writeFileSync(path.join(EVIDENCE, name.replace(/\.json$/, '') + `.${test.info().project.name}.json`), JSON.stringify(payload, null, 2));
}

/** Reads the persisted group conversation out of the canonical app store payload. */
async function persistedGroup(page: Page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem('lunartide_data');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const conversations = parsed?.state?.conversations || [];
    return conversations.find((item: { id: string }) => item.id === 'tray-group') || null;
  });
}

/** Structurally counts selects that still carry any retired option. */
async function retiredSelectCount(page: Page) {
  return page.evaluate((options) => {
    const drawer = document.querySelector('.mc-group-drawer');
    if (!drawer) return -1;
    return Array.from(drawer.querySelectorAll('select')).filter((select) =>
      Array.from(select.options).some((option) => options.includes(option.textContent?.trim() || '')),
    ).length;
  }, RETIRED_OPTIONS);
}

test.describe('Group Settings — 默認 AI 回應方式 removal', () => {
  test('1. the control is gone from the DOM while every neighbouring control survives', async ({ page }) => {
    const runtime = monitor(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, 'light');
    await openGroup(page);
    const drawer = await openDrawer(page);

    // Retired presentation: absent structurally, never hidden/disabled.
    await expect(drawer.getByText(RETIRED_LABEL)).toHaveCount(0);
    expect(await retiredSelectCount(page)).toBe(0);
    const text = await drawer.innerText();
    for (const option of RETIRED_OPTIONS) expect(text).not.toContain(option);
    await expect(drawer.locator(`select`)).not.toHaveCount(0);

    // Surviving controls are untouched.
    await expect(drawer.locator('label.mc-field', { hasText: '群聊名稱' }).locator('input')).toHaveValue('潮汐議事廳');
    await expect(drawer.locator('label.mc-field', { hasText: '群公告' }).locator('textarea')).toHaveValue('今晚的觀測排程已更新。');
    const statusField = drawer.locator('.gc-field', { hasText: '群聊狀態' });
    await expect(statusField.locator('select')).toHaveValue('auto');
    await expect(statusField.locator('option')).toHaveCount(2);
    await expect(statusField.locator('option').first()).toHaveText(/^自動（\d+ 人在線）$/);
    await expect(statusField.locator('option').nth(1)).toHaveText('自訂');
    await expect(drawer.locator('.gc-relationship-entry')).toBeVisible();
    // The per-participant response control is a different, still-live contract.
    await expect(drawer.locator('select[aria-label*="的回應方式"]').first()).toBeVisible();

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('2. no orphaned layout space is left between the surrounding fields', async ({ page }) => {
    const runtime = monitor(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, 'light');
    await openGroup(page);
    await openDrawer(page);

    const layout = await page.evaluate(() => {
      const body = document.querySelector('.mc-group-drawer .mc-group-drawer-body') as HTMLElement;
      const rows = Array.from(body.children) as HTMLElement[];
      const describe = (element: HTMLElement) => {
        const rect = element.getBoundingClientRect();
        const label = element.querySelector('.mc-field > span, .gc-field-label, .gc-field > span');
        return {
          tag: element.tagName.toLowerCase(),
          className: element.className,
          label: element.querySelector('span')?.textContent?.trim() || label?.textContent?.trim() || '',
          top: rect.top, bottom: rect.bottom, height: rect.height,
          marginTop: parseFloat(getComputedStyle(element).marginTop),
          marginBottom: parseFloat(getComputedStyle(element).marginBottom),
        };
      };
      const described = rows.map(describe);
      const index = (needle: string) => described.findIndex((row) => row.label === needle);
      const announcementIndex = index('群公告');
      return {
        order: described.map((row) => `${row.tag}.${String(row.className).split(' ')[0]}${row.label ? `:${row.label}` : ''}`),
        announcementBottom: described[announcementIndex]?.bottom ?? 0,
        statusTop: described[announcementIndex + 1]?.top ?? 0,
        announcementMarginBottom: described[announcementIndex]?.marginBottom ?? 0,
        statusMarginTop: described[announcementIndex + 1]?.marginTop ?? 0,
        // Canonical rhythm of the same drawer: name field → announcement field.
        nameBottom: described[index('群聊名稱')]?.bottom ?? 0,
        nameMarginBottom: described[index('群聊名稱')]?.marginBottom ?? 0,
        announcementMarginTop: described[announcementIndex]?.marginTop ?? 0,
      };
    });
    writeEvidence('drawer-field-layout', layout);

    // The neighbours are adjacent in the flow: 群公告 → 群聊狀態 → 角色關係.
    const statusIndex = layout.order.findIndex((entry) => entry.endsWith(':群聊狀態'));
    expect(statusIndex).toBeGreaterThan(0);
    expect(layout.order[statusIndex - 1]).toContain(':群公告');
    expect(layout.order[statusIndex + 1]).toContain('角色關係');

    // Their separation is exactly the CSS margins of the two neighbours — no leftover row.
    const gap = layout.statusTop - layout.announcementBottom;
    const canonical = Math.max(layout.announcementMarginBottom, layout.statusMarginTop);
    expect(gap).toBeCloseTo(canonical, 0);
    expect(gap).toBeLessThanOrEqual(Math.max(canonical + 0.5, layout.nameBottom - layout.announcementBottom));

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('3. the schema/runtime compatibility owner is intact', async ({ page }) => {
    const runtime = monitor(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, 'light', 'smart');
    await openGroup(page);

    const before = await persistedGroup(page);
    expect(before?.replyPolicy).toBe('smart');

    const drawer = await openDrawer(page);
    await expect(drawer.getByText(RETIRED_LABEL)).toHaveCount(0);
    await closeDrawer(page);

    // Browsing writes nothing — the stored policy and its neighbours are byte-identical.
    expect(await persistedGroup(page)).toEqual(before);

    // The stored policy is still projected at runtime by a canonical consumer (header tray).
    const tray = page.locator('[data-testid="group-quick-tray"]');
    await page.locator('[data-testid="group-quick-settings-trigger"]').click();
    await expect(tray).toHaveClass(/is-open/);
    await expect(tray.locator('.cw-quick-tray-metric').nth(1)).toContainText('AI 回應方式');
    await expect(tray.locator('.cw-quick-tray-metric').nth(1)).toContainText('自動回應');
    await page.keyboard.press('Escape');

    // A surviving edit path still persists through the same owner.
    await openDrawer(page);
    await page.locator(`${DRAWER} .gc-field select`).first().selectOption('custom');
    await expect.poll(async () => (await persistedGroup(page))?.statusConfig?.mode).toBe('custom');
    const after = await persistedGroup(page);
    expect(after?.replyPolicy).toBe('smart');
    expect(after?.customTitle).toBe('潮汐議事廳');
    expect(after?.announcement).toBe('今晚的觀測排程已更新。');

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('4. dark / light × 390 / 430 / 1440', async ({ page }) => {
    test.setTimeout(180_000);
    const runtime = monitor(page);
    fs.mkdirSync(EVIDENCE, { recursive: true });

    for (const theme of ['light', 'dark'] as const) {
      for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
        await page.setViewportSize(viewport);
        await seed(page, theme);
        await openGroup(page);
        const drawer = await openDrawer(page);

        await expect(drawer.getByText(RETIRED_LABEL)).toHaveCount(0);
        expect(await retiredSelectCount(page)).toBe(0);
        const box = (await drawer.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

        await page.screenshot({ path: `${EVIDENCE}/drawer-${viewport.width}-${theme}-${test.info().project.name}.png` });
        await closeDrawer(page);
      }
    }

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });
});
