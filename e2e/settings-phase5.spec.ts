import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { SETTINGS_GROUPS } from '../src/features/settings/settingsRegistry';
import { fileURLToPath } from 'node:url';
const evidence = fileURLToPath(new URL('../reports/rune-settings-phase5-2026-10-18/', import.meta.url));
async function boot(page: Page, path = '/settings') {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('settings-phase5-seeded')) {
      localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, theme: 'dark', language: 'zh-TW', userName: 'QA', profile: { displayName: 'Settings QA', signature: 'user signature', bio: 'KEEP USER BIO', avatarInitial: 'Q', avatarColor: 'user' }, partner: { name: 'Rune', displayName: 'Rune QA', signature: 'KEEP RUNE SIGNATURE', personalityNote: 'KEEP PERSONALITY', avatarInitial: 'R', avatarColor: 'char' }, themeConfig: { fontScale: 1.1 }, providers: [], todos: [], conversations: [], messages: [] }, version: 0 }));
      sessionStorage.setItem('settings-phase5-seeded', '1');
    }
    sessionStorage.setItem('lunartide_session', 'true'); sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  });
  await page.goto(path); await page.locator('#pre-splash').waitFor({ state: 'hidden' }); await page.getByRole('button', { name: '關閉更新公告' }).click({ timeout: 2000 }).catch(() => {});
}
async function values(page: Page) { return page.evaluate(() => { const s = JSON.parse(localStorage.getItem('lunartide_data')!).state; return { profile: s.profile, partner: s.partner, theme: s.theme, scale: s.themeConfig.fontScale }; }); }
for (const width of [360, 390, 430, 1200]) test(`Settings progressive disclosure ${width}`, async ({ page }, info) => {
  test.setTimeout(90000); mkdirSync(evidence, { recursive: true }); await page.setViewportSize({ width, height: 800 });
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', e => { if (e.type() === 'error' && !e.location().url.startsWith('http://127.0.0.1:47832/')) errors.push(e.text()); });
  await boot(page); const before = await values(page); const prefix = `${process.env.SETTINGS_BASELINE ? 'before' : 'after'}-${info.project.name}-${width}`;
  const measure = () => page.evaluate(() => ['#app', '.app-main', '#settings-view', '.settings-grid-scroll', '.settings-grid-layout', '.mobile-dock-host'].map(selector => { const e = document.querySelector(selector)! as HTMLElement, c = getComputedStyle(e); return { selector, rect: e.getBoundingClientRect().toJSON(), clientWidth: e.clientWidth, scrollWidth: e.scrollWidth, clientHeight: e.clientHeight, scrollHeight: e.scrollHeight, overflow: c.overflow, padding: c.padding }; }));
  const geometry = await measure(); await page.screenshot({ path: `${evidence}${prefix}-home.png` });
  const rows = await page.locator('[data-settings-row]').count();
  if (process.env.SETTINGS_BASELINE) { writeFileSync(`${evidence}${prefix}.json`, JSON.stringify({ rows, geometry }, null, 2)); return; }
  await expect(page.locator('[data-settings-category]')).toHaveCount(4); expect(rows).toBe(17);
  // P1 accordion host: every detail row exists but is collapsed and inert until its category opens.
  await expect(page.locator('.settings-acc-panel[inert]')).toHaveCount(4);
  expect(await page.locator('.settings-acc-panel').evaluateAll(nodes => nodes.map(n => Math.round(n.getBoundingClientRect().height)))).toEqual([0, 0, 0, 0]);
  for (const e of geometry) expect(e.scrollWidth, e.selector).toBeLessThanOrEqual(e.clientWidth + 1);
  const inventory: { category: string; entries: { key: string | null; title: string | null }[] }[] = [];
  for (const category of ['appearance', 'chat', 'data', 'advanced']) {
    const trigger = page.getByTestId(`settings-acc-trigger-${category}`);
    await trigger.click(); await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(page).toHaveURL(/\/settings$/);
    const group = page.locator(`[data-settings-accordion-group="${category}"]`);
    await expect(group.locator('[data-settings-row]').first()).toBeVisible();
    const entries = await group.locator('[data-settings-row]').evaluateAll(es => es.map(e => ({ key: e.getAttribute('data-settings-row'), title: e.textContent })));
    expect(entries.length).toBeGreaterThan(0); inventory.push({ category, entries });
    if (category === 'appearance') await page.screenshot({ path: `${evidence}${prefix}-appearance.png` });
    await trigger.click(); await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(page).toHaveURL(/\/settings$/);
  }
  const keys = inventory.flatMap(x => x.entries.map(e => e.key)); expect(keys.length).toBe(17); expect(new Set(keys).size).toBe(keys.length); expect(keys).not.toContain('user-profile'); expect(keys).not.toContain('color-transparency'); expect(keys).toContain('rune-profile');
  await page.locator('[data-settings-category="appearance"]').focus(); await page.keyboard.press('Enter');
  await expect(page.getByTestId('settings-acc-trigger-appearance')).toHaveAttribute('aria-expanded', 'true');
  await page.locator('[data-settings-row="theme-background"]').click();
  await expect(page.getByRole('tab', { name: '主題', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: '背景', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: '色彩', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: '動效', exact: true })).toBeVisible();
  await expect(page.getByTestId('appearance-theme-panel')).toBeVisible();
  await page.getByRole('tab', { name: '背景', exact: true }).click(); await expect(page.getByRole('tabpanel')).toContainText('主題皮膚');
  await page.getByRole('tab', { name: '文字', exact: true }).click(); await expect(page.getByRole('tabpanel')).toContainText('文字與排版');
  await page.getByRole('button', { name: '返回', exact: true }).click(); await expect(page).toHaveURL(/\/settings\/appearance$/); await expect(page.locator('[data-settings-accordion-group="appearance"] [data-settings-row]').first()).toBeVisible();
  // Back from the category route returns home; Escape-first collapse is covered by settings-ux-s1.spec.ts.
  await page.getByRole('button', { name: '返回', exact: true }).click(); await expect(page).toHaveURL(/\/settings$/);
  await page.locator('.settings-grid-scroll').evaluate(e => { e.scrollTop = e.scrollHeight; });
  expect(await page.getByTestId('exit-rune-row').evaluate(e => { const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e === h || e.contains(h); })).toBe(true);
  await page.locator('.home-theme-toggle').click(); await page.waitForTimeout(300); await page.screenshot({ path: `${evidence}${prefix}-light.png` }); await page.locator('.home-theme-toggle').click();
  expect(await values(page)).toEqual(before); await page.reload(); await expect(page.locator('[data-settings-category]')).toHaveCount(4); expect(await values(page)).toEqual(before);
  writeFileSync(`${evidence}${prefix}.json`, JSON.stringify({ rows, geometry, inventory, before, after: await values(page), errors }, null, 2)); expect(errors).toEqual([]);
});
test('profile capabilities and canonical persistence audit', async ({ page }, info) => {
  test.setTimeout(90000); mkdirSync(evidence, { recursive: true }); await boot(page, '/');
  const initial = await values(page); await page.getByTestId('user-avatar').click();
  await page.getByTestId('profile-popover-user').click();
  const pane = page.locator('#uid-pane-user'); await expect(pane.getByLabel('顯示名稱', { exact: true })).toHaveValue('Settings QA'); await expect(pane.getByRole('textbox', { name: '簽名', exact: true })).toHaveCount(0);
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 20; c.height = 20; c.getContext('2d')!.fillRect(0, 0, 20, 20); return c.toDataURL('image/png').split(',')[1]; });
  await pane.locator('input[type="file"]').setInputFiles({ name: 'isolated-avatar.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  // Upload is async (compress → IndexedDB); the remove action appears once the draft avatar exists.
  await expect(pane.getByTestId('user-avatar-remove')).toBeVisible();
  await pane.getByLabel('顯示名稱', { exact: true }).fill('Edited in Home'); await pane.locator('button[type="submit"]').click();
  await expect.poll(async () => (await values(page)).profile.displayName).toBe('Edited in Home');
  const saved = await values(page); expect(saved.profile.avatarImage?.key).toBeTruthy(); expect(saved.profile.bio).toBe(initial.profile.bio); expect(saved.profile.signature).toBe('user signature'); expect(saved.partner).toEqual(initial.partner);
  await page.goto('/settings/us/user'); await expect(page.getByRole('dialog', { name: '編輯個人資料', exact: true })).toBeVisible();
  await expect(page.getByPlaceholder('你的名稱')).toHaveValue('Edited in Home'); await expect(page.locator('.profile-edit-sheet textarea')).toHaveValue('user signature');
  await page.keyboard.press('Escape'); expect((await values(page)).profile).toEqual(saved.profile);
  await page.goto('/'); await page.getByTestId('agent-avatar-button').click();
  await page.getByTestId('profile-popover-agent').click();
  const agent = page.locator('#uid-pane-agent'); await expect(agent.getByRole('textbox', { name: '人格與語氣', exact: true })).toHaveCount(0); expect(await agent.getByLabel('簽名', { exact: true }).count()).toBe(0); expect((await values(page)).partner.personalityNote).toBe('KEEP PERSONALITY');
  await page.keyboard.press('Escape'); await page.goto('/settings/us/rune'); await expect(page.getByRole('dialog', { name: '編輯角色資料', exact: true })).toBeVisible();
  await expect(page.locator('.profile-edit-sheet textarea')).toHaveValue('KEEP RUNE SIGNATURE');
  await page.locator('.profile-edit-sheet textarea').fill('Isolated Rune signature'); await page.locator('.profile-edit-sheet button[type="submit"]').click();
  await expect.poll(async () => (await values(page)).partner.signature).toBe('Isolated Rune signature'); expect((await values(page)).partner.personalityNote).toBe('KEEP PERSONALITY');
  await page.reload(); expect((await values(page)).partner.signature).toBe('Isolated Rune signature'); expect((await values(page)).profile).toEqual(saved.profile);
  writeFileSync(`${evidence}identity-${info.project.name}.json`, JSON.stringify({ initial, saved, final: await values(page), userDuplicate: true, runeSignatureIsUnique: true }, null, 2));
});

test('every existing detail is reachable through its category without data mutation', async ({ page }, info) => {
  test.setTimeout(120000); await boot(page); const initial = await values(page), reached: string[] = [];
  for (const group of SETTINGS_GROUPS) {
    for (const row of group.rows) {
      const trigger = page.getByTestId(`settings-acc-trigger-${group.key}`);
      await expect(trigger).toBeVisible();
      // Category state persists across detail round-trips; clicking an open trigger would collapse it.
      if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
      await expect(trigger).toHaveAttribute('aria-expanded', 'true');
      await page.locator(`[data-settings-row="${row.key}"]`).click();
      await expect(page).toHaveURL(row.route!);
      await expect(page.locator('.settings-shared-header h1')).toHaveText(row.title);
      await expect(page.getByText('未知的設定頁面', { exact: true })).toHaveCount(0);
      await expect(page.getByText('設定頁載入失敗', { exact: true })).toHaveCount(0);
      if (row.key === 'rune-profile') { await expect(page.locator('.profile-edit-sheet')).toBeVisible(); await page.locator('.profile-edit-close').click(); }
      else if (row.key === 'memory-worldbook') { await expect(page.locator('.mwp')).toBeVisible(); await page.locator('.mwp-back').click(); }
      else await page.getByRole('button', { name: '返回', exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/settings/${group.key}$`));
      await expect(page.locator(`[data-settings-accordion-group="${group.key}"] [data-settings-row]`).first()).toBeVisible();
      await page.getByRole('button', { name: '返回', exact: true }).click(); await expect(page).toHaveURL(/\/settings$/); reached.push(row.route!);
    }
  }
  expect(await values(page)).toEqual(initial); writeFileSync(`${evidence}all-details-${info.project.name}.json`, JSON.stringify({ reached, preserved: true }, null, 2));
});
