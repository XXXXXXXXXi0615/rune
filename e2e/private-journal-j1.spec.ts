import { expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { test, seedHeader, openHeader } from './helpers/headerClosure';

const evidence = '/Users/shidaoxiang/Documents/Codex/2026-10-21/rune-private-journal-j0-canonical-owner/outputs/journal-j1.1-p1-evidence/regression-notebook';
const credential = 'header-regression-fixture';
const body = (page: Parameters<typeof openHeader>[0]) => page.getByLabel('札記內容', { exact: true });

async function openJournal(page: Parameters<typeof openHeader>[0], width: number, height: number, theme: 'light' | 'dark') {
  await page.setViewportSize({ width, height });
  await seedHeader(page);
  await openHeader(page);
  await page.evaluate((nextTheme) => (window as typeof window & { __store: { getState: () => { setTheme: (theme: string) => void } } }).__store.getState().setTheme(nextTheme), theme);
  await page.getByRole('button', { name: '聊天', exact: true }).click();
  await page.getByRole('link', { name: '私人札記', exact: true }).click();
  await page.getByRole('button', { name: '解鎖札記', exact: true }).click();
  await page.getByLabel('Access Key', { exact: true }).fill(credential);
  await page.getByRole('button', { name: '解鎖', exact: true }).click();
  await page.getByRole('button', { name: /撰寫今天|開啟今天的札記/ }).click();
  await expect(body(page)).toBeFocused();
  await page.locator('.daily-log-notebook-editor').evaluate(async node => { await Promise.all(node.getAnimations().map(animation => animation.finished)); });
}

for (const width of [360, 390, 430, 1024, 1440]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${width} ${theme}: spiral notebook remains usable inside the Rune shell`, async ({ page }, info) => {
      await openJournal(page, width, width <= 430 ? 844 : 900, theme);
      const sample = '今天的月色很安靜。\nRune journal — 中文與 English 並排。\n\n長段落會留在真正的輸入欄位裡，而不是排版假字。';
      await body(page).fill(sample);
      await body(page).evaluate((node: HTMLTextAreaElement) => node.setSelectionRange(6, 13));

      const editor = page.getByRole('dialog', { name: '札記編輯', exact: true });
      const app = page.locator('#app');
      const geometry = await editor.evaluate((node) => {
        const textarea = node.querySelector('textarea')!;
        const style = getComputedStyle(textarea);
        const bounds = node.getBoundingClientRect();
        const appBounds = document.getElementById('app')!.getBoundingClientRect();
        const index = node.querySelector('.daily-log-index-control')!;
        const spiral = node.querySelector('.daily-log-spiral')!;
        return {
          editor: { x: bounds.x, right: bounds.right, width: bounds.width, scrollWidth: (node as HTMLElement).scrollWidth, clientWidth: (node as HTMLElement).clientWidth },
          app: { x: appBounds.x, right: appBounds.right, width: appBounds.width },
          textarea: { lineHeight: style.lineHeight, backgroundAttachment: style.backgroundAttachment, backgroundImage: style.backgroundImage, scrollHeight: textarea.scrollHeight, clientHeight: textarea.clientHeight },
          indexPointerEvents: getComputedStyle(index).pointerEvents,
          spiralPointerEvents: getComputedStyle(spiral).pointerEvents,
          interactiveTabs: index.querySelectorAll('button,a,input,[tabindex]').length,
        };
      });
      expect(geometry.editor.x).toBeGreaterThanOrEqual(geometry.app.x - 1);
      expect(geometry.editor.right).toBeLessThanOrEqual(geometry.app.right + 1);
      expect(geometry.editor.scrollWidth).toBeLessThanOrEqual(geometry.editor.clientWidth + 1);
      expect(await app.evaluate((node: HTMLElement) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
      expect(geometry.textarea.lineHeight).toBe('32px');
      expect(geometry.textarea.backgroundAttachment).toContain('local');
      expect(geometry.textarea.backgroundImage).toContain('repeating-linear-gradient');
      expect(geometry.indexPointerEvents).not.toBe('none');
      expect(geometry.spiralPointerEvents).toBe('none');
      expect(geometry.interactiveTabs).toBe(0);
      await expect(editor.getByText(/No\.\s*001/i)).toHaveCount(0);
      await expect(editor.getByRole('button')).toHaveCount(5);
      await expect(editor.getByText(/PRIVATE JOURNAL|札記編輯|札記內容/)).toHaveCount(0);
      await expect(editor.getByRole('button', { name: '返回札記索引', exact: true })).toHaveText('');
      for (const control of await editor.locator('button,textarea').all()) {
        const bounds = await control.boundingBox();
        expect(bounds).not.toBeNull();
        if (await control.evaluate((node) => node.tagName === 'BUTTON')) {
          expect(bounds!.width).toBeGreaterThanOrEqual(44);
          expect(bounds!.height).toBeGreaterThanOrEqual(44);
        }
      }

      await mkdir(evidence, { recursive: true });
      await page.screenshot({ path: `${evidence}/after-${info.project.name}-${width}-${theme}.png` });
      await page.getByRole('button', { name: '取消', exact: true }).click();
      await page.getByRole('button', { name: '捨棄變更', exact: true }).click();
    });
  }
}

for (const theme of ['light', 'dark'] as const) {
  test(`390x500 ${theme}: short window keeps writing and actions reachable`, async ({ page }, info) => {
    await openJournal(page, 390, 500, theme);
    await body(page).fill(Array.from({ length: 24 }, (_, index) => `第 ${index + 1} 行 mixed text`).join('\n'));
    await body(page).evaluate((node: HTMLTextAreaElement) => { node.scrollTop = node.scrollHeight; });
    await expect(page.getByRole('button', { name: '儲存', exact: true })).toBeVisible();
    const editor = page.getByRole('dialog', { name: '札記編輯', exact: true });
    const bounds = await editor.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.y).toBeGreaterThanOrEqual(-1);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(501);
    expect(await body(page).evaluate((node: HTMLTextAreaElement) => ({ scrollTop: node.scrollTop, scrollHeight: node.scrollHeight, clientHeight: node.clientHeight }))).toMatchObject({ scrollTop: expect.any(Number) });
    expect(await body(page).evaluate((node: HTMLTextAreaElement) => node.scrollTop > 0 && node.scrollHeight > node.clientHeight)).toBe(true);
    await mkdir(evidence, { recursive: true });
    await page.screenshot({ path: `${evidence}/after-${info.project.name}-390x500-${theme}.png` });
  });
}

test('wide viewport keeps the notebook inside the real 430px Rune shell', async ({ page }, info) => {
  await openJournal(page, 1440, 900, 'light');
  const measured = await page.evaluate(() => {
    const app = document.getElementById('app')!;
    const editor = document.querySelector<HTMLElement>('.daily-log-notebook-editor')!;
    return { viewport: innerWidth, app: app.getBoundingClientRect().width, editor: editor.getBoundingClientRect().width, appScroll: app.scrollWidth, appClient: app.clientWidth };
  });
  expect(measured.viewport).toBe(1440);
  expect(measured.app).toBeLessThanOrEqual(431);
  expect(measured.editor).toBeLessThanOrEqual(measured.app + 1);
  expect(measured.appScroll).toBeLessThanOrEqual(measured.appClient + 1);
  await mkdir(evidence, { recursive: true });
  await page.screenshot({ path: `${evidence}/after-${info.project.name}-1440-constrained-shell.png` });
});

test('save, cancel, reload and date isolation preserve canonical records', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 844 });
  await seedHeader(page);
  await openHeader(page);
  await page.getByRole('button', { name: '聊天', exact: true }).click();
  await page.getByRole('link', { name: '私人札記', exact: true }).click();
  const fixture = await page.evaluate(() => {
    const store = (window as typeof window & { __store: { getState: () => any } }).__store.getState();
    const today = new Date();
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const other = new Date(today); other.setDate(other.getDate() - 1);
    const otherKey = `${other.getFullYear()}-${String(other.getMonth() + 1).padStart(2, '0')}-${String(other.getDate()).padStart(2, '0')}`;
    const base = { purpose: 'daily-log', kind: 'diary', author: 'user', origin: 'user', source: 'manual', access: 'private', aiAccess: 'private', tags: ['fixture-stable'], attachments: [], favorite: false, pinned: false, archived: false };
    const todayId = store.addJournalWorkspaceEntry({ ...base, occurredOn: todayKey, title: 'stable title', content: '原始內容' });
    const otherId = store.addJournalWorkspaceEntry({ ...base, occurredOn: otherKey, title: 'other date', content: '另一日期不可污染' });
    return { todayKey, otherKey, todayId, otherId };
  });
  const unlock = async () => {
    await page.getByRole('button', { name: '解鎖札記', exact: true }).click();
    await page.getByLabel('Access Key', { exact: true }).fill(credential);
    await page.getByRole('button', { name: '解鎖', exact: true }).click();
    await page.getByRole('button', { name: '開啟今天的札記', exact: true }).click();
    await expect(body(page)).toBeFocused();
  };
  await unlock();
  await expect(body(page)).toHaveValue('原始內容');
  await body(page).fill('未保存內容');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '捨棄變更', exact: true }).click();
  await page.getByRole('button', { name: '開啟今天的札記', exact: true }).click();
  await expect(body(page)).toHaveValue('原始內容');
  await body(page).fill('已保存內容\n第二行 mixed English');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await page.reload();
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
  await page.getByRole('button', { name: '聊天', exact: true }).click();
  await page.getByRole('link', { name: '私人札記', exact: true }).click();
  await unlock();
  await expect(body(page)).toHaveValue('已保存內容\n第二行 mixed English');
  const integrity = await page.evaluate(({ todayId, otherId }) => {
    const state = (window as typeof window & { __store: { getState: () => any } }).__store.getState();
    const project = (entry: any) => ({ id: entry.id, purpose: entry.purpose, kind: entry.kind, author: entry.author, origin: entry.origin, source: entry.source, access: entry.access, aiAccess: entry.aiAccess, occurredOn: entry.occurredOn, title: entry.title, content: entry.content, createdAt: entry.createdAt, tags: entry.tags, attachments: entry.attachments, favorite: entry.favorite, pinned: entry.pinned, archived: entry.archived });
    const raw = localStorage.getItem('lunartide_data') ?? '';
    return { today: project(state.journalWorkspaceEntries.find((entry: any) => entry.id === todayId)), other: project(state.journalWorkspaceEntries.find((entry: any) => entry.id === otherId)), rawContainsSaved: raw.includes('已保存內容'), messages: JSON.stringify(state.messages), memories: JSON.stringify(state.memoryEntries) };
  }, fixture);
  expect(integrity.today).toMatchObject({ id: fixture.todayId, occurredOn: fixture.todayKey, title: 'stable title', content: '已保存內容\n第二行 mixed English', purpose: 'daily-log', access: 'private', aiAccess: 'private', tags: ['fixture-stable'] });
  expect(integrity.other).toMatchObject({ id: fixture.otherId, occurredOn: fixture.otherKey, title: 'other date', content: '另一日期不可污染', purpose: 'daily-log', access: 'private', aiAccess: 'private', tags: ['fixture-stable'] });
  expect(integrity.rawContainsSaved).toBe(true);
  expect(integrity.messages).not.toContain('已保存內容');
  expect(integrity.memories).not.toContain('已保存內容');
});

test('reduced motion disables notebook animation without changing controls', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openJournal(page, 390, 844, 'dark');
  const editor = page.getByRole('dialog', { name: '札記編輯', exact: true });
  expect(await editor.evaluate((node) => getComputedStyle(node).animationName)).toBe('none');
  await expect(editor.getByRole('button', { name: '取消', exact: true })).toBeVisible();
  await expect(editor.getByRole('button', { name: '儲存', exact: true })).toBeVisible();
});
