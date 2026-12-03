import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * RUNE HEADER — PAIR IDENTITY EDITOR CONSOLIDATION
 *
 * The Home header's User / Agent avatars are one compact identity entry whose
 * two slots open the SAME floating editor (`UnifiedIdentityEditor`) as a
 * single card: S → 我的資料, 智 → 智能體. There is no tab switcher.
 * This spec is the acceptance gate for:
 *
 *   1  user avatar   → 我的資料 card only
 *   2  agent avatar  → 智能體 card only
 *   3  one shared modal shell
 *   4  never two editors at once
 *   5  user edits commit (profile) and do not wipe signature
 *   6  agent edits commit (partner)
 *   7  the two cards never cross-write the canonical records
 *   8  avatar replace / remove still work on both cards
 *   9  智能體 card no longer shows 人格與語氣 or 完整智能體設定
 *  10  only the opened card is mounted; a user save never cross-writes the agent
 *  11  Escape / Close / Cancel behave (dirty drafts are never silently dropped)
 *  12  light / dark text contrast measured from real pixels
 *
 * Material and geometry fixtures come from the shell's own CSS; nothing here
 * touches Auth / Chat / TIDEWATCH / Daily Status / Companion / Rune Orb.
 */

const WIDTHS = [360, 390, 430, 1440] as const;
const AVATAR_FIXTURE = 'public/branding/rune/rune-logo-neutral.png';

/**
 * Three known non-product families are excluded from the strict console audit:
 *  - the offline C1/C2 Codex relay at `127.0.0.1:47832` — Chromium reports it as
 *    `net::ERR_CONNECTION_REFUSED`, WebKit as "Could not connect to the server."
 *  - in-flight module/asset aborts during navigation.
 * Product console errors are never filtered here.
 */
function isKnownEnvironmentNoise(text: string): boolean {
  return /net::ERR_[A-Z_]+/.test(text)
    || /ERR_(FAILED|CONNECTION_CLOSED|RESET|REFUSED)/.test(text)
    || /Could not connect to the server/.test(text)
    || /Importing a module script failed/.test(text);
}

interface Runtime {
  unhandled: string[];
  errors: { consoleErrors: string[]; pageErrors: string[] };
}

function expectCleanRuntime(runtime: Runtime) {
  const consoleErrors = runtime.errors.consoleErrors.filter((text) => !isKnownEnvironmentNoise(text));
  if (runtime.errors.pageErrors.length > 0) {
    throw new Error(`pageerror(s) detected:\n${runtime.errors.pageErrors.join('\n')}`);
  }
  if (consoleErrors.length > 0) {
    throw new Error(`console.error(s) detected:\n${consoleErrors.join('\n')}`);
  }
  if (runtime.unhandled.length > 0) {
    throw new Error(`unhandled rejection(s) detected:\n${runtime.unhandled.join('\n')}`);
  }
}

async function boot(page: Page, width: number, theme: 'light' | 'dark'): Promise<Runtime> {
  const errors = collectErrors(page);
  const unhandled: string[] = [];
  page.on('unhandledrejection', (error) => unhandled.push(String(error)));
  await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
  await unlockWithDefaults(page);
  await page.addInitScript((value) => {
    if (sessionStorage.getItem('uid-acceptance-seeded') === 'true') return;
    const raw = localStorage.getItem('lunartide_data');
    if (!raw) return;
    const persisted = JSON.parse(raw);
    persisted.state = {
      ...persisted.state,
      theme: value,
      userName: '島鄉',
      profile: { displayName: '島鄉', avatarInitial: '島', avatarColor: 'user', status: '', signature: '', bio: '' },
      partner: {
        id: 'agent-default', name: 'agent', displayName: '智能體', avatarInitial: '智',
        avatarColor: 'char', status: '', bio: '', personalityNote: '', signature: '',
      },
    };
    localStorage.setItem('lunartide_data', JSON.stringify(persisted));
    sessionStorage.setItem('uid-acceptance-seeded', 'true');
  }, theme);
  await page.goto('/');
  await prepareInteractiveApp(page);
  if (await page.locator('html').getAttribute('data-theme') !== theme) {
    await page.locator('.home-theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  }
  return { errors, unhandled };
}

function readState(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state);
}

function panes(page: Page) {
  return {
    user: page.locator('#uid-pane-user'),
    agent: page.locator('#uid-pane-agent'),
  };
}

/** Composited WCAG contrast of the brightest (text) and darkest (surface) pixel
 *  inside a rendered strip — measured from real pixels, not from CSS values. */
async function measureTextContrast(page: Page, selector: string) {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`no bounding box for ${selector}`);
  const shot = await page.screenshot({
    clip: {
      x: Math.floor(box.x), y: Math.floor(box.y),
      width: Math.max(2, Math.ceil(box.width)), height: Math.max(2, Math.ceil(box.height)),
    },
  });
  return page.evaluate(async (base64) => {
    const response = await fetch(`data:image/png;base64,${base64}`);
    const bitmap = await createImageBitmap(await response.blob());
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('2d context unavailable');
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    const channel = (value: number) => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    let min = 1;
    let max = 0;
    for (let i = 0; i < data.length; i += 4) {
      const luminance = 0.2126 * channel(data[i]) + 0.7152 * channel(data[i + 1]) + 0.0722 * channel(data[i + 2]);
      if (luminance < min) min = luminance;
      if (luminance > max) max = luminance;
    }
    return { min, max, ratio: (max + 0.05) / (min + 0.05) };
  }, shot.toString('base64'));
}


async function openIdentityEditor(page: Page, tab: 'user' | 'agent') {
  const trigger = tab === 'user'
    ? page.getByTestId('user-avatar')
    : page.getByTestId('agent-avatar-button');
  const card = page.getByTestId(`profile-popover-${tab}`);
  await trigger.click();
  await expect(card).toBeVisible();
  await card.click();
  const editor = page.getByTestId('profile-editor');
  await expect(editor).toBeVisible();
  await expect(editor).toHaveAttribute('data-identity-target', tab);
  return editor;
}

test.describe('Header pair identity → unified identity editor', () => {
  test('A + B — each avatar opens the shared shell on its own card', async ({ page }) => {
    const runtime =     await boot(page, 1440, 'dark');
    await expect(page.getByTestId('pair-identity-capsule')).toBeVisible();
    await expect(page.getByTestId('route-status-island')).toHaveCount(1);

    // A — user avatar → frosted card → 我的資料
    await page.getByTestId('user-avatar').click();
    await expect(page.getByTestId('profile-popover-user')).toBeVisible();
    await expect(page.getByTestId('profile-editor')).toHaveCount(0);
    await expect(page.getByTestId('user-avatar')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('agent-avatar-button')).toHaveAttribute('aria-expanded', 'false');
    // One card at a time: opening the agent card hides the user card.
    await page.getByTestId('agent-avatar-button').click();
    await expect(page.getByTestId('profile-popover-agent')).toBeVisible();
    await expect(page.getByTestId('profile-popover-shell-user')).not.toHaveClass(/is-open/);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('profile-popover-agent')).toBeHidden();
    await expect(page.getByTestId('agent-avatar-button')).toBeFocused();

    await page.getByTestId('user-avatar').click();
    await page.getByTestId('profile-popover-user').click();
    const editor = page.getByTestId('profile-editor');
    await expect(editor).toHaveAttribute('data-editor-kind', 'unified');
    await expect(editor).toHaveAttribute('data-identity-target', 'user');
    await expect(page.getByTestId('identity-card-title')).toHaveText('我的資料');
    await expect(page.getByTestId('identity-tab-user')).toHaveCount(0);
    await expect(page.getByTestId('identity-tab-agent')).toHaveCount(0);
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await expect(page.getByTestId('user-avatar')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('agent-avatar-button')).toHaveAttribute('aria-expanded', 'false');
    await expect(panes(page).user).toBeVisible();
    await expect(panes(page).agent).toHaveCount(0);
    await expect(panes(page).user.locator('input[type="text"]')).toHaveValue('島鄉');
    await expect(panes(page).user.getByRole('textbox', { name: '簽名', exact: true })).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(editor).toHaveCount(0);
    await expect(page.getByTestId('user-avatar')).toBeFocused();

    // B — agent avatar → frosted card → 智能體, same shell component
    await openIdentityEditor(page, 'agent');
    await expect(editor).toHaveAttribute('data-identity-target', 'agent');
    await expect(page.getByTestId('identity-card-title')).toHaveText('智能體');
    await expect(page.getByTestId('identity-tab-agent')).toHaveCount(0);
    await expect(page.getByTestId('identity-tab-user')).toHaveCount(0);
    await expect(page.getByTestId('agent-avatar-button')).toHaveAttribute('aria-expanded', 'true');
    await expect(panes(page).agent).toBeVisible();
    await expect(panes(page).user).toHaveCount(0);
    await expect(panes(page).agent.locator('input[type="text"]')).toHaveValue('智能體');
    await expect(panes(page).agent.getByText('人格與語氣', { exact: true })).toHaveCount(0);
    await expect(panes(page).agent.getByTestId('agent-full-settings-entry')).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(editor).toHaveCount(0);
    await expect(page.getByTestId('agent-avatar-button')).toBeFocused();

    expectCleanRuntime(runtime);
  });

  test('C + 4 — one shell, one editor at a time, one card body mounted', async ({ page }) => {
    const runtime = await boot(page, 1440, 'dark');

    const panel = await openIdentityEditor(page, 'user');
    await expect(panel).toHaveCount(1);
    await expect(panel.locator('[role="tabpanel"]')).toHaveCount(0);
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await expect(page.locator('.uid-panel')).toHaveCount(1);
    await expect(page.getByTestId('unified-identity-overlay')).toHaveCount(1);
    await expect(panes(page).user).toBeVisible();
    await expect(panes(page).agent).toHaveCount(0);
    await expect(page.getByTestId('identity-card-title')).toHaveText('我的資料');

    await page.keyboard.press('Escape');
    await expect(page.locator('.uid-panel')).toHaveCount(0);

    await openIdentityEditor(page, 'agent');
    await expect(page.getByTestId('profile-editor')).toHaveCount(1);
    await expect(page.getByTestId('profile-editor')).toHaveAttribute('data-editor-kind', 'unified');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('profile-editor')).toHaveCount(0);

    expectCleanRuntime(runtime);
  });

  test('5 + 7 — a user edit commits to profile only, never into the agent record', async ({ page }) => {
    const runtime = await boot(page, 1440, 'dark');
    const before = await readState(page);

    await openIdentityEditor(page, 'user');
    const user = panes(page).user;
    await user.locator('input[type="text"]').fill('潮汐測試者');
    await expect(user.getByRole('textbox', { name: '簽名', exact: true })).toHaveCount(0);
    await expect(user.getByRole('button', { name: '儲存', exact: true })).toBeEnabled();
    await user.getByRole('button', { name: '儲存', exact: true }).click();
    await expect(page.getByTestId('profile-editor')).toHaveCount(0, { timeout: 5000 });

    const after = await readState(page);
    expect(after.profile.displayName).toBe('潮汐測試者');
    expect(after.profile.signature ?? '').toBe(before.profile.signature ?? '');
    expect(after.partner.displayName).toBe(before.partner.displayName);
    expect(after.partner.name).toBe(before.partner.name);
    expect(after.partner.personalityNote ?? '').toBe(before.partner.personalityNote ?? '');

    // Canonical identity ids are untouched by the consolidation.
    expect(after.partner.id).toBe('agent-default');
    expectCleanRuntime(runtime);
  });

  test('6 + 7 — an agent edit commits to partner only, never into the profile record', async ({ page }) => {
    const runtime = await boot(page, 1440, 'dark');

    await openIdentityEditor(page, 'agent');
    const agent = panes(page).agent;
    await agent.locator('input[type="text"]').fill('小潮');
    await expect(agent.locator('textarea')).toHaveCount(0);
    await agent.getByRole('button', { name: '儲存', exact: true }).click();
    await expect(page.getByTestId('profile-editor')).toHaveCount(0, { timeout: 5000 });

    const after = await readState(page);
    expect(after.partner.displayName).toBe('小潮');
    expect(after.partner.personalityNote ?? '').toBe('');
    expect(after.partner.name).toBe('agent');
    expect(after.profile.displayName).toBe('島鄉');
    expect(after.profile.signature ?? '').toBe('');
    expectCleanRuntime(runtime);
  });

  test('10 — only the opened card is mounted, and a user save never cross-writes the agent', async ({ page }) => {
    const runtime = await boot(page, 1440, 'dark');

    await openIdentityEditor(page, 'user');
    const user = panes(page).user;
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await expect(page.getByTestId('identity-tab-agent')).toHaveCount(0);
    await expect(panes(page).agent).toHaveCount(0);
    await user.locator('input[type="text"]').fill('DRAFT-USER');
    await user.getByRole('button', { name: '儲存', exact: true }).click();
    await expect(page.getByTestId('profile-editor')).toHaveCount(0, { timeout: 5000 });

    const after = await readState(page);
    expect(after.profile.displayName).toBe('DRAFT-USER');
    expect(after.partner.displayName).toBe('智能體');
    expect(after.partner.personalityNote ?? '').toBe('');
    expectCleanRuntime(runtime);
  });

  test('8 — avatar replace and remove still work on both cards', async ({ page }) => {
    const runtime = await boot(page, 430, 'dark');

    // User tab: upload → replace → remove (confirmed).
    await openIdentityEditor(page, 'user');
    const user = panes(page).user;
    await user.locator('input[type="file"]').setInputFiles(AVATAR_FIXTURE);
    await expect(user.locator('.capsule-avatar img')).toBeVisible();
    await expect(user.getByRole('button', { name: '更換照片', exact: true })).toBeVisible();
    await page.getByTestId('user-avatar-remove').click();
    const removeCard = page.getByTestId('user-avatar-remove-confirm');
    await expect(removeCard).toBeVisible();
    await removeCard.getByRole('button', { name: '移除', exact: true }).click();
    await expect(user.locator('.capsule-avatar img')).toHaveCount(0);
    await expect(user.locator('.capsule-avatar svg')).toBeVisible();
    await user.getByRole('button', { name: '取消', exact: true }).click();
    await expect(page.getByTestId('profile-editor')).toHaveCount(0);

    // Agent tab: upload → remove (immediate, unchanged agent behaviour).
    await openIdentityEditor(page, 'agent');
    const agent = panes(page).agent;
    await agent.locator('input[type="file"]').setInputFiles(AVATAR_FIXTURE);
    await expect(agent.locator('.capsule-avatar img')).toBeVisible();
    await page.getByTestId('agent-avatar-remove').click();
    await expect(agent.locator('.capsule-avatar img')).toHaveCount(0);
    await expect(agent.locator('.capsule-avatar svg')).toBeVisible();
    // Nothing was committed: the canonical agent avatar is still unset.
    expect((await readState(page)).partner.avatarImage ?? null).toBeNull();

    // Committed avatar replacement actually lands in the canonical record.
    await agent.locator('input[type="file"]').setInputFiles(AVATAR_FIXTURE);
    await expect(agent.locator('.capsule-avatar img')).toBeVisible();
    await agent.getByRole('button', { name: '儲存', exact: true }).click();
    await expect(page.getByTestId('profile-editor')).toHaveCount(0, { timeout: 5000 });
    await expect.poll(async () => (await readState(page)).partner.avatarImage?.key ?? null).not.toBeNull();

    expectCleanRuntime(runtime);
  });

  test('9 — 智能體 card no longer exposes 人格與語氣 or 完整智能體設定', async ({ page }) => {
    const runtime = await boot(page, 390, 'dark');
    await openIdentityEditor(page, 'agent');
    const agent = panes(page).agent;
    await expect(agent.locator('input[type="text"]')).toBeVisible();
    await expect(agent.getByText('人格與語氣', { exact: true })).toHaveCount(0);
    await expect(agent.getByTestId('agent-full-settings-entry')).toHaveCount(0);
    await expect(agent.getByText('完整智能體設定')).toHaveCount(0);
    expectCleanRuntime(runtime);
  });

  test('13 — saved user and agent data restore from canonical persistence after reload', async ({ page }) => {
    const runtime = await boot(page, 1440, 'dark');

    await openIdentityEditor(page, 'user');
    const user = panes(page).user;
    await user.locator('input[type="text"]').fill('重載使用者');
    await user.getByRole('button', { name: '儲存', exact: true }).click();
    await expect(page.getByTestId('profile-editor')).toHaveCount(0, { timeout: 5000 });

    await openIdentityEditor(page, 'agent');
    const agent = panes(page).agent;
    await agent.locator('input[type="text"]').fill('重載智能體');
    await agent.getByRole('button', { name: '儲存', exact: true }).click();
    await expect(page.getByTestId('profile-editor')).toHaveCount(0, { timeout: 5000 });

    await page.reload();
    await prepareInteractiveApp(page);
    await openIdentityEditor(page, 'user');
    await expect(panes(page).user.locator('input[type="text"]')).toHaveValue('重載使用者');
    await expect(panes(page).user.locator('textarea')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await openIdentityEditor(page, 'agent');
    await expect(panes(page).agent.locator('input[type="text"]')).toHaveValue('重載智能體');
    await expect(panes(page).agent.locator('textarea')).toHaveCount(0);
    await page.keyboard.press('Escape');

    const restored = await readState(page);
    expect(restored.profile.displayName).toBe('重載使用者');
    expect(restored.profile.signature ?? '').toBe('');
    expect(restored.partner.displayName).toBe('重載智能體');
    expect(restored.partner.personalityNote ?? '').toBe('');
    expect(restored.partner.id).toBe('agent-default');
    expectCleanRuntime(runtime);
  });

  test('11 — Escape / Close / Cancel never drop a dirty draft without asking', async ({ page }) => {
    const runtime = await boot(page, 390, 'dark');

    // Clean Escape closes the frosted card, then the editor, immediately.
    await page.getByTestId('user-avatar').click();
    await expect(page.getByTestId('profile-popover-user')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('profile-popover-user')).toBeHidden();
    await expect(page.getByTestId('profile-editor')).toHaveCount(0);
    await expect(page.getByTestId('user-avatar')).toBeFocused();

    await openIdentityEditor(page, 'user');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('profile-editor')).toHaveCount(0);

    // Dirty Escape asks first; 繼續編輯 keeps the draft alive.
    await openIdentityEditor(page, 'user');
    const user = panes(page).user;
    await user.locator('input[type="text"]').fill('不該被保存');
    await page.keyboard.press('Escape');
    const discard = page.getByRole('alertdialog', { name: '未儲存的修改' });
    await expect(discard).toBeVisible();
    await discard.getByRole('button', { name: '繼續編輯', exact: true }).click();
    await expect(page.getByTestId('profile-editor')).toHaveCount(1);
    await expect(user.locator('input[type="text"]')).toHaveValue('不該被保存');

    // Close button with a dirty draft asks too; 捨棄修改 discards without writing.
    await page.getByRole('button', { name: '關閉' }).click();
    await expect(discard).toBeVisible();
    await discard.getByRole('button', { name: '捨棄修改', exact: true }).click();
    await expect(page.getByTestId('profile-editor')).toHaveCount(0);
    expect((await readState(page)).profile.displayName).toBe('島鄉');

    // Cancel behaves like Close on the agent tab.
    await openIdentityEditor(page, 'agent');
    const agent = panes(page).agent;
    await agent.locator('input[type="text"]').fill('不要保存');
    await agent.getByRole('button', { name: '取消', exact: true }).click();
    await expect(discard).toBeVisible();
    await discard.getByRole('button', { name: '捨棄修改', exact: true }).click();
    await expect(page.getByTestId('profile-editor')).toHaveCount(0);
    expect((await readState(page)).partner.displayName).toBe('智能體');

    expectCleanRuntime(runtime);
  });

  for (const width of WIDTHS) {
    for (const theme of ['light', 'dark'] as const) {
      test(`I — ${width}px ${theme}: material, geometry, footer and no scroll-through`, async ({ page }) => {
        const runtime = await boot(page, width, theme);
        const panel = await openIdentityEditor(page, 'user');
        await expect(panel).toBeVisible();
        await expect(panel).toHaveAttribute('data-identity-target', 'user');
        // Wait on the editor's canonical lifecycle seam. Individual decorative
        // animations may be cancelled as `opening` settles to `open`.
        await expect(panel).toHaveAttribute('data-motion-phase', 'open');

        const material = await panel.evaluate((node) => {
          const style = getComputedStyle(node);
          return {
            background: style.backgroundColor,
            backdrop: style.backdropFilter || style.webkitBackdropFilter,
            radius: style.borderRadius,
            borderWidth: style.borderTopWidth,
            borderColor: style.borderTopColor,
            shadow: style.boxShadow,
            opacity: style.opacity,
          };
        });
        // Theme-local Rune material: Moonmilk in light, Dark Pearl in dark.
        expect(material.background).toBe(theme === 'light' ? 'rgba(246, 238, 225, 0.82)' : 'rgba(32, 38, 43, 0.55)');
        expect(material.backdrop).toContain('blur(24px)');
        expect(material.backdrop).toContain('saturate(1.12)');
        expect(material.radius).toBe('28px');
        expect(material.borderWidth).toBe('1px');
        expect(material.borderColor).toBe(theme === 'light' ? 'rgba(132, 101, 64, 0.28)' : 'rgba(235, 225, 210, 0.24)');
        expect(material.shadow).not.toBe('none');
        // The panel is never dimmed as a whole — copy keeps full opacity.
        expect(material.opacity).toBe('1');

        const layout = await page.evaluate(() => {
          const rect = (selector: string) => {
            const node = document.querySelector<HTMLElement>(selector);
            if (!node) return null;
            const box = node.getBoundingClientRect();
            return { x: box.x, y: box.y, right: box.right, bottom: box.bottom, width: box.width, height: box.height };
          };
          const scroller = document.querySelector<HTMLElement>('.app-main') ?? document.documentElement;
          return {
            panel: rect('.uid-panel'),
            footer: rect('.uid-footer'),
            label: rect('.uid-label'),
            viewport: { width: innerWidth, height: innerHeight },
            overflowX: document.documentElement.scrollWidth - innerWidth,
            scrollerTag: scroller.tagName,
          };
        });

        expect(layout.panel).not.toBeNull();
        expect(layout.footer).not.toBeNull();
        expect(layout.overflowX).toBeLessThanOrEqual(0);
        expect(layout.panel!.x).toBeGreaterThanOrEqual(0);
        expect(layout.panel!.right).toBeLessThanOrEqual(layout.viewport.width + 1);
        expect(layout.panel!.y).toBeGreaterThanOrEqual(-1);
        expect(layout.panel!.bottom).toBeLessThanOrEqual(layout.viewport.height + 1);
        // Footer is never clipped by the viewport.
        expect(layout.footer!.bottom).toBeLessThanOrEqual(layout.viewport.height + 1);
        expect(layout.footer!.height).toBeGreaterThanOrEqual(44 * 1);
        // Avatars never collide with the name field.
        expect(layout.label!.width).toBeGreaterThan(0);
        if (width === 1440) expect(layout.panel!.width).toBeLessThanOrEqual(620);
        if (width <= 600) expect(layout.panel!.height).toBeLessThanOrEqual(layout.viewport.height * 0.8 + 2);

        // No background scroll-through. The lock (inline body overflow) is a
        // best-effort courtesy — the enforced mechanism is the portal overlay
        // covering the whole viewport plus `overscroll-behavior: contain`.
        const overlayBox = await page.locator('.uid-overlay').boundingBox();
        expect(overlayBox!.x).toBeLessThanOrEqual(0);
        expect(overlayBox!.y).toBeLessThanOrEqual(0);
        expect(overlayBox!.width).toBeGreaterThanOrEqual(layout.viewport.width);
        expect(overlayBox!.height).toBeGreaterThanOrEqual(layout.viewport.height);
        const overlayOverscroll = await page.locator('.uid-overlay').evaluate((node) => getComputedStyle(node).overscrollBehavior);
        expect(overlayOverscroll).toBe('contain');
        const bodyOverscroll = await page.locator('.uid-body').first().evaluate((node) => getComputedStyle(node).overscrollBehavior);
        expect(bodyOverscroll).toBe('contain');

        /* Make the app's own scroll container genuinely scrollable, park it at a
           known offset, then wheel over the editor: the surface must not move. */
        await page.evaluate(() => { document.querySelector<HTMLElement>('.app-main')!.style.paddingBottom = '1200px'; });
        const scrollerState = await page.evaluate(() => {
          const scroller = document.querySelector<HTMLElement>('.app-main') ?? document.documentElement;
          scroller.scrollTop = 120;
          return { scrollTop: scroller.scrollTop, scrollable: scroller.scrollHeight > scroller.clientHeight + 4 };
        });
        expect(scrollerState.scrollable).toBe(true);
        expect(scrollerState.scrollTop).toBe(120);
        await page.mouse.move(layout.viewport.width / 2, Math.max(20, layout.viewport.height / 2));
        await page.mouse.wheel(0, 600);
        await page.waitForTimeout(200);
        const scrollTopAfterWheel = await page.evaluate(() => (document.querySelector<HTMLElement>('.app-main') ?? document.documentElement).scrollTop);
        expect(scrollTopAfterWheel).toBe(120);
        await page.evaluate(() => { document.querySelector<HTMLElement>('.app-main')!.style.paddingBottom = ''; });

        // Text contrast measured from real pixels (label on the pearl surface).
        const contrast = await measureTextContrast(page, '#uid-pane-user .uid-label');
        expect(contrast.ratio, `label contrast ${contrast.ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);

        // Input text keeps its own higher-contrast well.
        const inputContrast = await measureTextContrast(page, '#uid-pane-user input[type="text"]');
        expect(inputContrast.ratio, `input contrast ${inputContrast.ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);

        if (width === 390 || width === 1440) {
          await page.screenshot({ path: `test-results/uid-consolidation/uid-${width}-${theme}.png` });
          await page.keyboard.press('Escape');
          await expect(page.getByTestId('profile-editor')).toHaveCount(0);
          await openIdentityEditor(page, 'agent');
          await page.screenshot({ path: `test-results/uid-consolidation/uid-agent-${width}-${theme}.png` });
        }

        expectCleanRuntime(runtime);
      });
    }
  }
});
