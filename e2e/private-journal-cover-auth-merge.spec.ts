import { expect, type Page } from '@playwright/test';
import { test, seedHeader, openHeader, readyHeader } from './helpers/headerClosure';

const credential = 'header-regression-fixture';
const cover = (page: Page) => page.getByTestId('daily-log-entry');
const gate = (page: Page) => page.getByRole('dialog', { name: '私人札記', exact: true });
const editor = (page: Page) => page.getByRole('dialog', { name: '札記編輯', exact: true });

async function boot(page: Page, width: number, height = 844) {
  await page.setViewportSize({ width, height });
  await seedHeader(page);
  await openHeader(page);
  await page.getByRole('button', { name: '聊天', exact: true }).click();
  await page.getByRole('link', { name: '私人札記', exact: true }).click();
  await expect(cover(page)).toBeVisible();
}

async function unlock(page: Page) {
  await page.getByRole('button', { name: '解鎖札記', exact: true }).click();
  await page.getByLabel('Access Key', { exact: true }).fill(credential);
  await gate(page).getByRole('button', { name: '解鎖', exact: true }).click();
}

for (const width of [360, 390, 430]) {
  test(`${width}px: Access Key expands inside the single cover without overflow`, async ({ page }) => {
    await boot(page, width);
    await page.getByRole('button', { name: '解鎖札記', exact: true }).click();

    await expect(gate(page)).toBeVisible();
    await expect(cover(page).locator('.daily-log-cover-gate')).toHaveCount(1);
    await expect(page.locator('.daily-log-gate-overlay')).toHaveCount(0);
    await expect(page.locator('#app')).not.toHaveAttribute('data-mobile-overlay-active', /.+/);
    await expect(page.getByLabel('Access Key', { exact: true })).toBeFocused();

    const geometry = await cover(page).evaluate((node) => {
      const bounds = node.getBoundingClientRect();
      const app = document.getElementById('app')!.getBoundingClientRect();
      return {
        cover: { left: bounds.left, right: bounds.right, scrollWidth: (node as HTMLElement).scrollWidth, clientWidth: (node as HTMLElement).clientWidth },
        app: { left: app.left, right: app.right, scrollWidth: document.getElementById('app')!.scrollWidth, clientWidth: document.getElementById('app')!.clientWidth },
      };
    });
    expect(geometry.cover.left).toBeGreaterThanOrEqual(geometry.app.left - 1);
    expect(geometry.cover.right).toBeLessThanOrEqual(geometry.app.right + 1);
    expect(geometry.cover.scrollWidth).toBeLessThanOrEqual(geometry.cover.clientWidth + 1);
    expect(geometry.app.scrollWidth).toBeLessThanOrEqual(geometry.app.clientWidth + 1);

    for (const control of await gate(page).locator('button,input').all()) {
      const bounds = await control.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.height).toBeGreaterThanOrEqual(44);
    }

    await page.getByRole('button', { name: '顯示憑證', exact: true }).click();
    await expect(page.getByLabel('Access Key', { exact: true })).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: '隱藏憑證', exact: true }).click();
    await expect(page.getByLabel('Access Key', { exact: true })).toHaveAttribute('type', 'password');
    await page.keyboard.press('Escape');
    await expect(gate(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: '解鎖札記', exact: true })).toBeFocused();
  });
}

test('390x500: compact keyboard viewport keeps every credential action reachable', async ({ page }) => {
  await boot(page, 390, 500);
  await page.getByRole('button', { name: '解鎖札記', exact: true }).click();
  const unlockButton = gate(page).getByRole('button', { name: '解鎖', exact: true });
  await unlockButton.scrollIntoViewIfNeeded();
  await expect(unlockButton).toBeVisible();
  await expect(gate(page).getByRole('button', { name: '取消', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('wrong/correct credentials, save, reload and cancel keep the canonical Journal contract', async ({ page }) => {
  await boot(page, 390);
  const fixture = await page.evaluate(() => {
    const state = (window as typeof window & { __store: { getState: () => any } }).__store.getState();
    const date = new Date();
    const occurredOn = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const id = state.addJournalWorkspaceEntry({ purpose: 'daily-log', kind: 'diary', author: 'user', origin: 'user', source: 'manual', access: 'private', aiAccess: 'private', occurredOn, title: 'cover merge fixture', content: '原始私人內容', tags: [], attachments: [], archived: false, favorite: false, pinned: false });
    return { id, auth: JSON.stringify(state.auth), storage: localStorage.getItem('lunartide_data') };
  });

  await expect(page.locator('body')).not.toContainText('原始私人內容');
  await page.getByRole('button', { name: '解鎖札記', exact: true }).click();
  await page.getByLabel('Access Key', { exact: true }).fill('wrong');
  await page.getByLabel('Access Key', { exact: true }).press('Enter');
  await expect(gate(page).getByRole('alert')).toContainText('不正確');
  await expect(editor(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('lunartide_data'))).toBe(fixture.storage);

  await page.getByLabel('Access Key', { exact: true }).fill(credential);
  await page.getByLabel('Access Key', { exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: '私人札記', exact: true })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(`閱讀或編輯`) }).click();
  await expect(editor(page)).toBeVisible();
  await expect(page.getByLabel('札記內容', { exact: true })).toHaveValue('原始私人內容');
  expect(await page.evaluate(() => JSON.stringify((window as any).__store.getState().auth))).toBe(fixture.auth);

  await page.getByLabel('札記內容', { exact: true }).fill('已保存私人內容');
  await editor(page).getByRole('button', { name: '儲存', exact: true }).click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await readyHeader(page);
  await expect(page.locator('body')).not.toContainText('已保存私人內容');
  await unlock(page);
  await page.getByRole('button', { name: new RegExp(`閱讀或編輯`) }).click();
  await expect(page.getByLabel('札記內容', { exact: true })).toHaveValue('已保存私人內容');

  await page.getByLabel('札記內容', { exact: true }).fill('未保存變更');
  await editor(page).getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '捨棄變更', exact: true }).click();
  await page.getByRole('button', { name: new RegExp(`閱讀或編輯`) }).click();
  await expect(page.getByLabel('札記內容', { exact: true })).toHaveValue('已保存私人內容');
  const records = await page.evaluate((id) => {
    const entries = (window as any).__store.getState().journalWorkspaceEntries;
    return { count: entries.length, content: entries.find((entry: any) => entry.id === id)?.content };
  }, fixture.id);
  expect(records).toEqual({ count: 1, content: '已保存私人內容' });
});
