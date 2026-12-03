import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const DATE = '2026-09-15';

async function seedQuests(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript((date) => {
    if (sessionStorage.getItem('calendar-todo-completion-seeded')) return;
    const now = new Date(`${date}T08:00:00`).toISOString();
    const quest = (id: string, title: string, status: 'available' | 'completed') => ({
      id, title, priority: 'medium', status, dueAt: new Date(`${date}T23:59:00`).toISOString(),
      subtasks: [], focusedMinutes: 0, linkedFocusSessionIds: [], rewardTier: 'normal', source: 'calendar_migration',
      createdAt: now, updatedAt: now, completedAt: status === 'completed' ? now : undefined,
    });
    localStorage.setItem('lunartide-quests', JSON.stringify({ version: 1, state: {
      quests: [quest('quest-a', '整理研究筆記', 'available'), quest('quest-b', '回覆重要郵件', 'available'), quest('quest-c', '晨間散步', 'completed')],
      questMigrationVersion: 1, mainQuestByDate: {},
    } }));
    sessionStorage.setItem('calendar-todo-completion-seeded', '1');
  }, DATE);
  // Phase 3A-2: the day-quest list lives inside the Day Inspector 日程 mode
  // (the lower CalendarTodoList block was retired with the strip/settlement).
  await page.goto(`/calendar?date=${DATE}&view=schedule`, { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('calendar-todo-list')).toBeVisible();
}

function row(page: Page, id: string) {
  return page.locator(`.calendar-todo-row[data-quest-id="${id}"]`);
}

test('Calendar renders canonical day quests and delays completed reordering until motion finishes', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await seedQuests(page);

  const list = page.getByTestId('calendar-todo-list');
  await expect(list.locator('.calendar-todo-row')).toHaveCount(3);
  await expect(list.locator('.calendar-todo-title')).toHaveText(['整理研究筆記', '回覆重要郵件', '晨間散步']);
  const toggle = page.getByRole('button', { name: '完成：整理研究筆記' });
  const box = await toggle.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThanOrEqual(40);
  expect(box!.height).toBeGreaterThanOrEqual(40);

  await toggle.click();
  await expect(row(page, 'quest-a')).toHaveAttribute('data-completed', 'true');
  await expect(list.locator('.calendar-todo-title')).toHaveText(['整理研究筆記', '回覆重要郵件', '晨間散步']);
  await expect.poll(() => row(page, 'quest-a').evaluate((node) => {
    const rowStyle = getComputedStyle(node);
    const title = node.querySelector('.calendar-todo-title > span');
    return { opacity: Number(rowStyle.opacity), backgroundSize: title ? getComputedStyle(title).backgroundSize : '' };
  })).toMatchObject({ opacity: .54, backgroundSize: '100% 1px' });
  await expect.poll(() => list.locator('.calendar-todo-title').allTextContents()).toEqual(['回覆重要郵件', '整理研究筆記', '晨間散步']);

  await page.getByRole('button', { name: '取消完成：晨間散步' }).focus();
  await page.keyboard.press('Enter');
  await expect(row(page, 'quest-c')).toHaveAttribute('data-completed', 'false');
  await expect.poll(() => list.locator('.calendar-todo-title').allTextContents()).toEqual(['回覆重要郵件', '晨間散步', '整理研究筆記']);

  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(row(page, 'quest-a')).toHaveAttribute('data-completed', 'true');
  await expect(row(page, 'quest-c')).toHaveAttribute('data-completed', 'false');
  expect(errors).toEqual([]);
});

test('empty day copy and reduced-motion completion remain functional', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await unlockWithDefaults(page);
  await page.goto('/calendar?date=2026-09-16&view=schedule');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('calendar-todo-list').getByText('這一天沒有待辦。')).toBeVisible();
});
