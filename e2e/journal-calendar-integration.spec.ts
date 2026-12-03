import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page) {
  await page.addInitScript(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const date = `${y}-${m}-15`;
    const createdAt = new Date(y, now.getMonth(), 15, 20, 30).toISOString();
    const makeEntry = (id: string, origin: 'user' | 'system', content: string) => ({
      id, kind: origin === 'user' ? 'diary' : 'ai_diary', author: origin === 'user' ? 'user' : 'lunaris',
      content, createdAt, updatedAt: createdAt, occurredOn: date, origin, tags: [], attachments: [],
      favorite: false, pinned: false, archived: false, aiAccess: 'private', lifecycle: 'active', source: 'calendar',
    });
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
        profile: { displayName: '日期測試', avatarInitial: '日', avatarColor: 'user' },
        memoryEntries: [], diaryEntries: [], journalEntries: [], activityLogs: [], subscriptions: [],
        agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [],
        aiPrompting: { worldBookEntries: [] }, journalSchemaVersion: 2,
        journalWorkspaceEntries: [
          makeEntry('journal-a', 'user', '第一篇真實手記'),
          { ...makeEntry('journal-b', 'user', '第二篇真實手記'), updatedAt: new Date(y, now.getMonth(), 15, 21, 30).toISOString() },
          makeEntry('system-a', 'system', '系統記錄'),
        ],
      }, version: 0,
    }));
    (window as typeof window & { __journalTestDate?: string }).__journalTestDate = date;
  });
}

async function waitForApp(page: Page) {
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
}

const pageErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => window.addEventListener('unhandledrejection', () => {
    (window as typeof window & { __unhandled?: number }).__unhandled = ((window as typeof window & { __unhandled?: number }).__unhandled || 0) + 1;
  }));
  await seed(page);
});

test.afterEach(async ({ page }) => {
  expect(pageErrors.get(page) || []).toEqual([]);
  if (!page.isClosed()) expect(await page.evaluate(() => (window as typeof window & { __unhandled?: number }).__unhandled || 0)).toBe(0);
});

test('journal dates are buttons, update details, create on selected date and support aria keyboard', async ({ page }) => {
  await page.goto('/journal/calendar');
  await waitForApp(page);
  const date = await page.evaluate(() => (window as typeof window & { __journalTestDate: string }).__journalTestDate);
  const day = page.getByRole('gridcell', { name: new RegExp(`^${date}`) });
  await expect(day).toHaveAttribute('aria-label', /2 篇個人手記/);
  await day.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('journal-day-history')).toHaveAttribute('data-date-key', date);
  await expect(page.getByTestId('journal-day-history')).toContainText('第一篇真實手記');
  await expect(page.getByTestId('journal-day-history')).toContainText('系統記錄');
  await day.dblclick();
  await expect(page).toHaveURL(new RegExp(`/journal/overview\\?create=1&date=${date}`));
  const count = await page.evaluate(() => (window as typeof window & { __store?: { getState: () => { journalWorkspaceEntries: unknown[] } } }).__store?.getState().journalWorkspaceEntries.length);
  expect(count).toBe(3);
});

test('main calendar reads live journal summaries and reflects deletion without copies', async ({ page }) => {
  await page.goto('/calendar');
  await waitForApp(page);
  const date = await page.evaluate(() => (window as typeof window & { __journalTestDate: string }).__journalTestDate);
  await page.getByRole('gridcell', { name: new RegExp(`^${date}`) }).click();
  const summary = page.getByTestId('calendar-journal-summary');
  await expect(summary).toContainText('第二篇真實手記');
  await expect(page.locator('.timehub-day-stats')).toContainText('3 手記');
  await page.evaluate(() => {
    (window as typeof window & { __store: { getState: () => { deleteJournalWorkspaceEntry: (id: string) => void } } }).__store.getState().deleteJournalWorkspaceEntry('journal-b');
  });
  await expect(page.locator('.timehub-day-stats')).toContainText('2 手記');
  await expect(summary).not.toContainText('第二篇真實手記');
  await expect(summary).toContainText('第一篇真實手記');
});

test('journal calendar is centered and has no horizontal overflow at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/journal/calendar');
  await waitForApp(page);
  await expect(page.getByRole('button', { name: '日期' })).toHaveAttribute('aria-current', 'page');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await expect(page.getByTestId('journal-day-history')).toBeVisible();
});
