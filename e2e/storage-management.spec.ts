import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';

async function unlock(page: Page, { seedIdb = true } = {}) {
  await page.addInitScript(async ({ seedIdb }) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, messages: [{ id: 'protected-message' }], memoryEntries: [{ id: 'protected-memory' }], todos: [{ id: 'protected-task' }], providers: [{ id: 'protected-provider' }], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
    }
    localStorage.setItem('lunartide-weather-cache', JSON.stringify({ value: 'sunny' }));
    localStorage.setItem('lunartide-model-metadata-cache', JSON.stringify({ models: ['local-test'] }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    if (!seedIdb) return;
    // Pre-boot IDB seeding: the storage page must first mount with the
    // thumbnail records already present, otherwise the persisted category
    // selection is trimmed before the spec can exercise the thumbnail clean.
    await new Promise<void>((resolve) => {
      const request = indexedDB.open('lunartide-assets', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('assets')) request.result.createObjectStore('assets', { keyPath: 'id' });
      };
      request.onerror = () => resolve();
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('assets')) { db.close(); resolve(); return; }
        const transaction = db.transaction('assets', 'readwrite');
        const store = transaction.objectStore('assets');
        store.put({ id: 'original-image', data: new Blob(['original']), fileType: 'image/png', createdAt: new Date().toISOString() });
        store.put({ id: 'derived-thumbnail', data: new Blob(['thumbnail']), fileType: 'image/webp', kind: 'thumbnail', isDerived: true, createdAt: new Date().toISOString() });
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onerror = () => { db.close(); resolve(); };
      };
    });
  }, { seedIdb });
}

test('storage management clears only registered cache and restores focus', async ({ page }, testInfo) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(`${message.text()} ${message.location().url}`); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  // WebKit cannot persist Blob records into IndexedDB (documented platform
  // limit); the IDB verification segment runs on Chromium.
  const seedIdb = testInfo.project.name !== 'webkit';
  await unlock(page, { seedIdb });
  await page.goto('/settings/data/storage');
  await prepareInteractiveApp(page);

  await page.reload();
  await prepareInteractiveApp(page);
  await page.evaluate(async () => {
    const shell = await caches.open('lunartide-v3');
    await shell.put('/offline-test', new Response('current shell'));
  });

  await expect(page.locator('.settings-shared-header h1')).toHaveText('儲存空間');
  await expect(page.getByText('浏览器估算空间')).toBeVisible();
  await expect(page.locator('.storage-cache-row')).toHaveCount(8);
  await expect(page.locator('.liquid-dock-shell')).toHaveCount(0);
  await expect(page.getByText('Conversations', { exact: true })).toHaveCount(0);
  await expect(page.locator('.storage-danger-zone')).not.toHaveAttribute('open', '');
  await page.screenshot({ path: 'screenshots/storage-management-desktop.png' });

  const trigger = page.locator('.storage-primary-action-card .storage-clear-primary');
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: '清除暂存资料？' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.click();
  await dialog.getByRole('button', { name: /^清除/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/已清除 .*暂存资料/)).toBeVisible();
  const storage = await page.evaluate(() => ({
    app: localStorage.getItem('lunartide_data'),
    weather: localStorage.getItem('lunartide-weather-cache'),
    models: localStorage.getItem('lunartide-model-metadata-cache'),
  }));
  expect(storage.app).toContain('protected-message');
  expect(storage.app).toContain('protected-memory');
  expect(storage.app).toContain('protected-task');
  expect(storage.app).toContain('protected-provider');
  expect(storage.weather).toBeNull();
  expect(storage.models).toBeNull();
  if (seedIdb) {
    const assets = await page.evaluate(async () => {
      const shellPreserved = await caches.has('lunartide-v3');
      const records = await new Promise<{ original: boolean; thumbnail: boolean }>((resolve, reject) => {
        const request = indexedDB.open('lunartide-assets', 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const transaction = db.transaction('assets', 'readonly');
          const store = transaction.objectStore('assets');
          const original = store.get('original-image');
          const thumbnail = store.get('derived-thumbnail');
          transaction.oncomplete = () => { db.close(); resolve({ original: Boolean(original.result), thumbnail: Boolean(thumbnail.result) }); };
        };
      });
      return { shellPreserved, ...records };
    });
    expect(assets).toEqual({ shellPreserved: true, original: true, thumbnail: false });
  } else {
    // WebKit: IDB is not verified (Blob storage unsupported); only the shell cache survives check.
    expect(await page.evaluate(() => caches.has('lunartide-v3'))).toBe(true);
  }
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('390px storage management has safe footer and no overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await unlock(page);
  await page.goto('/settings/data/storage');
  await expect(page.getByText('儲存空間', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('浏览器估算空间')).toBeVisible();
  await expect(page.locator('.storage-cache-row')).toHaveCount(8);
  await expect(page.locator('.storage-primary-action-card .storage-clear-primary')).toBeVisible();
  await expect(page.locator('.liquid-dock-shell')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'screenshots/storage-management-390.png' });

  const weather = page.locator('.storage-cache-row').filter({ hasText: '天气资料' });
  if (!(await weather.locator('input').isChecked())) await weather.click();
  await page.locator('.storage-primary-action-card .storage-clear-primary').click();
  await page.getByRole('dialog').getByRole('button', { name: /^清除/ }).click();
  await expect(page.getByText(/已清除 .*暂存资料/)).toBeVisible();
  await page.locator('.ios-detail-scroll').evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect(page.getByText('进阶资料管理')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
