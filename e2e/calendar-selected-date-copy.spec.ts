import { expect, test } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

for (const date of ['2026-10-06', '2026-10-08', '2026-10-04']) {
  test(`selected day empty copy and reload ${date}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.install({ time: new Date('2026-10-06T10:00:00+08:00') });
    await unlockWithDefaults(page);
    await page.addInitScript((selected) => {
      if (sessionStorage.getItem('selected-copy-seeded')) return;
      sessionStorage.setItem('selected-copy-seeded', '1');
      // A real quest on a different day must not leak into selected-day copy.
      const other = selected === '2026-10-06' ? '2026-10-08' : '2026-10-06';
      const now = `${other}T08:00:00+08:00`;
      localStorage.setItem('lunartide-quests', JSON.stringify({ version:1, state: {
        quests:[{ id:'other-day-quest',title:'其他日期待辦',priority:'medium',status:'available',dueAt:`${other}T23:59:00+08:00`,subtasks:[],focusedMinutes:0,linkedFocusSessionIds:[],rewardTier:'normal',source:'calendar_migration',createdAt:now,updatedAt:now }],
        questMigrationVersion:1,mainQuestByDate:{},
      } }));
    }, date);
    await page.goto(`/calendar?date=${date}&view=schedule`);
    await prepareInteractiveApp(page);
    const panel = page.locator('#calendar-utility-panel');
    const list = page.getByTestId('calendar-todo-list');
    await expect(panel).toContainText(date.replaceAll('-', '.'));
    await expect(list).toHaveText('這一天沒有待辦。');
    await expect(list.locator('.calendar-todo-row')).toHaveCount(0);
    await expect(panel).not.toContainText('今天沒有待辦');
    await page.reload();
    await prepareInteractiveApp(page);
    await expect(page).toHaveURL(new RegExp(`date=${date}`));
    await expect(list).toHaveText('這一天沒有待辦。');
    await page.getByRole('button', {name:'上個月'}).click();
    await expect(page.locator('.cal-month-label')).toContainText('2026年9月');
    await expect(panel).toContainText(date.replaceAll('-', '.'));
    await expect(list).toHaveText('這一天沒有待辦。');
    await page.getByRole('button', {name:'下個月'}).click();
    await expect(page.locator('.cal-month-label')).toContainText('2026年10月');
    await expect(list).toHaveText('這一天沒有待辦。');
    // Selection, rather than the system day, drives both the list and its empty copy.
    const other = date === '2026-10-06' ? '2026-10-08' : '2026-10-06';
    await page.locator(`[data-date="${other}"]`).click();
    await expect(list).toContainText('其他日期待辦');
    await page.locator(`[data-date="${date}"]`).click();
    await expect(list).toHaveText('這一天沒有待辦。');
    expect(errors).toEqual([]);
  });
}
