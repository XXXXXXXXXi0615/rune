import { expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { test, seedHeader, openHeader, readyHeader } from './helpers/headerClosure';

const credential = 'header-regression-fixture';
const evidence = '/Users/shidaoxiang/Documents/Codex/2026-10-21/rune-private-journal-j0-canonical-owner/outputs/journal-j1.1-p2-evidence';
const editor = (page: Page) => page.getByRole('dialog', { name: '札記編輯', exact: true });
const body = (page: Page) => page.getByLabel('札記內容', { exact: true });
const runtimeErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  runtimeErrors.set(page, errors);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) errors.push(message.text());
  });
});

test.afterEach(async ({ page }) => {
  expect(runtimeErrors.get(page) ?? []).toEqual([]);
});

interface FixtureEntry {
  id: string;
  occurredOn: string;
  content: string;
  title: string;
}

interface FixtureState {
  setTheme: (theme: string) => void;
  addJournalWorkspaceEntry: (entry: Record<string, unknown>) => string;
  journalWorkspaceEntries: FixtureEntry[];
  messages: unknown;
  memoryEntries: unknown;
}

type FixtureWindow = Window & { __store: { getState: () => FixtureState } };

function localDate(offset = 0): string {
  const value = new Date();
  value.setDate(value.getDate() + offset);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

async function enterJournal(page: Page, width: number, height: number, theme: 'light' | 'dark') {
  await page.setViewportSize({ width, height });
  await seedHeader(page);
  await openHeader(page);
  await page.evaluate(next => (window as unknown as FixtureWindow).__store.getState().setTheme(next), theme);
  await page.getByRole('button', { name: '聊天', exact: true }).click();
  await page.getByRole('link', { name: '私人札記', exact: true }).click();
}

async function unlock(page: Page) {
  await page.getByRole('button', { name: '解鎖札記', exact: true }).click();
  await page.getByLabel('Access Key', { exact: true }).fill(credential);
  await page.getByRole('button', { name: '解鎖', exact: true }).click();
  await expect(page.locator('.daily-log-library')).toBeVisible();
}

async function openToday(page: Page) {
  await page.getByRole('button', { name: /撰寫今天|開啟今天的札記/ }).click();
  await expect(editor(page)).toBeVisible();
  await expect(body(page)).toBeFocused();
  await editor(page).evaluate(async node => Promise.all(node.getAnimations().map(animation => animation.finished)));
}

for (const config of [
  { name: '360-light', width: 360, height: 800, theme: 'light' as const },
  { name: '390-light', width: 390, height: 844, theme: 'light' as const },
  { name: '390-dark', width: 390, height: 844, theme: 'dark' as const },
  { name: '430-dark', width: 430, height: 932, theme: 'dark' as const },
  { name: '1024-light', width: 1024, height: 768, theme: 'light' as const },
  { name: '390x500-light', width: 390, height: 500, theme: 'light' as const },
  { name: '1440-narrow-shell', width: 1440, height: 900, theme: 'light' as const },
]) {
  test(`${config.name}: paper editor stays aligned and reachable in its actual shell`, async ({ page }, info) => {
    await enterJournal(page, config.width, config.height, config.theme);
    await unlock(page);
    await openToday(page);

    const selectedDate = localDate();
    const sample = Array.from({ length: 28 }, (_, index) => `${index + 1}｜中文 English 貼上與長段落`).join('\n');
    await body(page).fill(sample);
    await body(page).evaluate((node: HTMLTextAreaElement) => { node.setSelectionRange(3, 15); node.scrollTop = 0; });

    await expect(editor(page).getByText(/PRIVATE JOURNAL|札記編輯|札記內容|\bDATE\b/)).toHaveCount(0);
    await expect(editor(page).getByRole('button', { name: '返回札記索引', exact: true })).toHaveText('');
    await expect(editor(page).locator(`time[datetime="${selectedDate}"]`)).toHaveText(selectedDate.replaceAll('-', '.'));
    await expect(editor(page).getByText(/No\.\s*001/i)).toHaveCount(0);
    await expect(body(page)).toHaveValue(sample);

    await mkdir(evidence, { recursive: true });
    await page.screenshot({ path: `${evidence}/after-${info.project.name}-${config.name}.png`, fullPage: false });
    await body(page).evaluate((node: HTMLTextAreaElement) => { node.scrollTop = node.scrollHeight; });

    const geometry = await editor(page).evaluate(node => {
      const root = node as HTMLElement;
      const textarea = root.querySelector('textarea')!;
      const writing = root.querySelector<HTMLElement>('.daily-log-writing-field')!;
      const app = document.getElementById('app')!;
      const bounds = root.getBoundingClientRect();
      const appBounds = app.getBoundingClientRect();
      const style = getComputedStyle(textarea);
      return {
        viewport: innerWidth,
        editor: { left: bounds.left, right: bounds.right, width: bounds.width, clientWidth: root.clientWidth, scrollWidth: root.scrollWidth },
        app: { left: appBounds.left, right: appBounds.right, width: appBounds.width, clientWidth: app.clientWidth, scrollWidth: app.scrollWidth },
        writing: { clientWidth: writing.clientWidth, scrollWidth: writing.scrollWidth },
        textarea: { lineHeight: style.lineHeight, backgroundAttachment: style.backgroundAttachment, backgroundImage: style.backgroundImage, scrollTop: textarea.scrollTop, scrollHeight: textarea.scrollHeight, clientHeight: textarea.clientHeight },
      };
    });
    expect(geometry.editor.left).toBeGreaterThanOrEqual(geometry.app.left - 1);
    expect(geometry.editor.right).toBeLessThanOrEqual(geometry.app.right + 1);
    expect(geometry.editor.scrollWidth).toBeLessThanOrEqual(geometry.editor.clientWidth + 1);
    expect(geometry.app.scrollWidth).toBeLessThanOrEqual(geometry.app.clientWidth + 1);
    expect(geometry.writing.scrollWidth).toBeLessThanOrEqual(geometry.writing.clientWidth + 1);
    expect(geometry.textarea.lineHeight).toBe('32px');
    expect(geometry.textarea.backgroundAttachment).toContain('local');
    expect(geometry.textarea.backgroundImage).toContain('repeating-linear-gradient');
    expect(geometry.textarea.scrollHeight).toBeGreaterThan(geometry.textarea.clientHeight);
    expect(geometry.textarea.scrollTop).toBeGreaterThan(0);
    if (config.name === '1440-narrow-shell') expect(geometry.app.width).toBeLessThanOrEqual(431);

    for (const button of await editor(page).getByRole('button').all()) {
      const bounds = await button.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.width).toBeGreaterThanOrEqual(44);
      expect(bounds!.height).toBeGreaterThanOrEqual(44);
    }
    const save = editor(page).getByRole('button', { name: '儲存', exact: true });
    await save.scrollIntoViewIfNeeded();
    await expect(save).toBeVisible();
    await expect(editor(page).getByRole('button', { name: '取消', exact: true })).toBeVisible();

  });
}

test('Close and Cancel keep one dirty guard; Save returns only after durable persistence', async ({ page }) => {
  await enterJournal(page, 390, 844, 'light');
  const fixture = await page.evaluate(({ today, yesterday }) => {
    const state = (window as unknown as FixtureWindow).__store.getState();
    const base = { purpose: 'daily-log', kind: 'diary', author: 'user', origin: 'user', source: 'manual', access: 'private', aiAccess: 'private', tags: ['j1.1-p2-fixture'], attachments: [], favorite: false, pinned: false, archived: false };
    const todayId = state.addJournalWorkspaceEntry({ ...base, occurredOn: today, title: 'today', content: '原始內容' });
    const yesterdayId = state.addJournalWorkspaceEntry({ ...base, occurredOn: yesterday, title: 'yesterday', content: '昨日保持不變' });
    return { todayId, yesterdayId, today, yesterday };
  }, { today: localDate(), yesterday: localDate(-1) });
  await unlock(page);
  await openToday(page);

  await body(page).fill('尚未儲存的內容');
  await editor(page).getByRole('button', { name: '返回札記索引', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByRole('button', { name: '繼續編輯', exact: true }).click();
  await expect(body(page)).toHaveValue('尚未儲存的內容');
  await expect(body(page)).toBeFocused();
  await editor(page).getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '捨棄變更', exact: true }).click();
  await page.getByRole('button', { name: '開啟今天的札記', exact: true }).click();
  await expect(body(page)).toHaveValue('原始內容');

  const saved = 'P2 已保存內容\n第二行 mixed English';
  await body(page).fill(saved);
  await editor(page).getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.locator('.daily-log-library')).toBeVisible();
  await expect(page.locator('.daily-log-library').getByRole('status')).toContainText(`${fixture.today.replaceAll('-', '.')} 已儲存`);

  const integrity = await page.evaluate(({ todayId, yesterdayId }) => {
    const state = (window as unknown as FixtureWindow).__store.getState();
    const today = state.journalWorkspaceEntries.find(entry => entry.id === todayId);
    const yesterday = state.journalWorkspaceEntries.find(entry => entry.id === yesterdayId);
    const raw = localStorage.getItem('lunartide_data');
    const persisted = raw ? JSON.parse(raw).state.journalWorkspaceEntries as FixtureEntry[] : [];
    return { today, yesterday, persistedToday: persisted.find(entry => entry.id === todayId), count: state.journalWorkspaceEntries.length, messages: JSON.stringify(state.messages), memories: JSON.stringify(state.memoryEntries) };
  }, fixture);
  expect(integrity.count).toBe(2);
  expect(integrity.today).toMatchObject({ id: fixture.todayId, occurredOn: fixture.today, content: saved });
  expect(integrity.yesterday).toMatchObject({ id: fixture.yesterdayId, occurredOn: fixture.yesterday, content: '昨日保持不變' });
  expect(integrity.persistedToday).toMatchObject({ id: fixture.todayId, occurredOn: fixture.today, content: saved });
  expect(integrity.messages).not.toContain(saved);
  expect(integrity.memories).not.toContain(saved);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await readyHeader(page);
  await page.getByRole('button', { name: '聊天', exact: true }).click();
  await page.getByRole('link', { name: '私人札記', exact: true }).click();
  await unlock(page);
  await openToday(page);
  await expect(body(page)).toHaveValue(saved);
});

test('Notebook controls expose press, keyboard focus and Reduced Motion states', async ({ page, browserName }) => {
  await enterJournal(page, 390, 844, 'dark');
  await unlock(page);
  await openToday(page);
  const close = editor(page).getByRole('button', { name: '返回札記索引', exact: true });
  await page.keyboard.press('Shift+Tab');
  await expect(close).toBeFocused();
  expect(await close.evaluate(node => getComputedStyle(node).outlineStyle)).not.toBe('none');
  const box = await close.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(130);
  expect(await close.evaluate(node => getComputedStyle(node).transform)).not.toBe('none');
  expect(await close.evaluate(node => getComputedStyle(node).transitionDuration)).toContain('0.13s');
  await page.mouse.up();
  await expect(page.locator('.daily-log-library')).toBeVisible();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openToday(page);
  const reducedClose = editor(page).getByRole('button', { name: '返回札記索引', exact: true });
  expect(await reducedClose.evaluate(node => getComputedStyle(node).transitionDuration)).toBe('0s');
  expect(browserName).toMatch(/chromium|webkit/);
});
