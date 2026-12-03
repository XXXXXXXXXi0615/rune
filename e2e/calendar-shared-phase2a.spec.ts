import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';

async function seed(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript((selectedTheme) => {
    if (sessionStorage.getItem('calendar-phase2a-seeded')) return;
    const date = new Date().toLocaleDateString('sv-SE');
    const now = new Date().toISOString();
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.08.09');
    localStorage.setItem('lunartide_data', JSON.stringify({ version: 0, state: {
      auth: { authEnabled: false }, theme: selectedTheme, todos: [], countdowns: [], timeEvents: [], healthRecords: [], diaryEntries: [], journalEntries: [], focusSessionLog: [], conversations: [], messages: [], providers: [], memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], aiPrompting: { worldBookEntries: [] },
      customEvents: [
        { id: 'user-event', type: 'event', date, title: '整理今日安排', completed: false, description: '', isAllDay: false, startTime: '10:00', author: 'user', revision: 1, createdAt: now, updatedAt: now },
        { id: 'lunaris-event', type: 'event', date, title: '一起看月亮', completed: false, description: '由 Calendar Tool 建立', isAllDay: false, startTime: '20:00', author: 'lunaris', revision: 1, createdAt: now, updatedAt: now },
      ],
      calendarNotes: [{ id: 'note-1', dateKey: date, eventId: 'lunaris-event', author: 'lunaris', content: '晚一點記得帶外套。', createdAt: now, updatedAt: now }],
      calendarChanges: [], calendarPermissions: { read: true, create: false, update: false, delete: false, comment: true }, lastSeenCalendarRevision: 0,
    } }));
    sessionStorage.setItem('calendar-phase2a-seeded', '1');
  }, theme);
}

for (const theme of ['light', 'dark'] as const) {
  test(`shared calendar authorship and notes render in ${theme}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1440, height: 1000 });
    await seed(page, theme);
    await page.goto('/calendar');
    await prepareInteractiveApp(page);
    await expect(page.locator('.timehub-event-card').filter({ hasText: '一起看月亮' })).toBeVisible();
    await expect(page.locator('.calendar-author-mark.is-lunaris')).toContainText('LUNARIS');
    const note = page.locator('[data-calendar-note-author="lunaris"]');
    await expect(note).toContainText('晚一點記得帶外套。');
    await note.getByRole('button', { name: '喜歡便簽' }).click();
    await expect(note.getByRole('button', { name: '取消喜歡便簽' })).toBeVisible();
    await page.reload();
    await prepareInteractiveApp(page);
    await expect(page.getByRole('button', { name: '取消喜歡便簽' })).toBeVisible();
    await page.screenshot({ path: `e2e/screenshots/calendar-shared-${theme}-desktop.png`, fullPage: true });
    expect(errors).toEqual([]);
  });
}

test('shared calendar is overflow-free at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, 'light');
  await page.goto('/calendar');
  await prepareInteractiveApp(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: 'e2e/screenshots/calendar-shared-mobile-390.png', fullPage: true });
});
