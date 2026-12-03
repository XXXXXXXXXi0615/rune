import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

const KEY = 'lunartide-moonlex-v1';
const fixture = {
  version: 2,
  state: {
    schemaVersion: 2,
    entries: Array.from({ length: 12 }, (_, index) => ({
      id: `p0-word-${index}`, language: index < 8 ? 'en' : 'ja',
      term: index < 8 ? `test word ${index}` : `試験${index}`,
      reading: index < 8 ? undefined : 'しけん', phonetic: index < 8 ? '/test/' : undefined,
      meanings: [`測試詞義 ${index}`], notes: 'preserve this note',
      example: 'An original test sentence.', exampleTranslation: '原創測試例句。',
      tags: ['p0-fixture'], difficulty: 1, mastery: 'learning', favorite: false,
      source: { type: 'manual' }, createdAt: 1700000000000 + index, updatedAt: 1700000000000 + index,
    })),
    practiceRecords: [{ id: 'p0-history', vocabularyId: 'p0-word-0', reviewedAt: 1700000000000, result: 'good', mode: 'flip', correct: true }],
    selectedEntryId: null, languageFilter: 'en', practiceDifficulty: 1,
  },
};

async function boot(page: Page, width = 390) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await unlockWithDefaults(page);
  await page.addInitScript(({ key, data }) => {
    if (!sessionStorage.getItem('moonlex-p0-fixture-seeded')) {
      localStorage.setItem(key, JSON.stringify(data));
      sessionStorage.setItem('moonlex-p0-fixture-seeded', 'yes');
    }
  }, { key: KEY, data: fixture });
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/moonlex');
  await prepareInteractiveApp(page);
  await page.getByRole('tab', { name: '全部', exact: true }).click();
  await page.locator('.moonlex-overview-hitbox').first().click();
  await expect(page.locator('.moonlex-active-card')).toBeVisible();
  return errors;
}

async function learningData(page: Page) {
  return page.evaluate((key) => {
    const { entries, practiceRecords } = JSON.parse(localStorage.getItem(key)!).state;
    return { entries, practiceRecords };
  }, KEY);
}
const raw = (page: Page) => page.evaluate((key) => localStorage.getItem(key), KEY);

// Bypass translate=no deliberately: prove the text ownership fix, not just the opt-out.
async function wrapFarLabel(page: Page, offset: number) {
  return page.locator(`[data-fan-offset="${offset}"] small`).evaluate((label) => {
    const node = [...label.childNodes].find((child) => child.nodeType === Node.TEXT_NODE)!;
    const font = document.createElement('font');
    font.dataset.p0ExternalMutation = 'true';
    label.replaceChild(font, node);
    font.appendChild(node);
    return label.textContent;
  });
}

async function turnCard(page: Page, name: '下一個' | '上一個', term: string) {
  // Isolate text reconciliation from a moving shared-layout pointer target.
  // Existing swipe/fan regression specs cover real pointer activation separately.
  await page.getByRole('button', { name, exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.moonlex-active-term strong')).toHaveText(term);
}

for (const width of [390, 1280]) {
  test(`external text mutation survives forward/back navigation and keeps data at ${width}`, async ({ page }, info) => {
    const errors = await boot(page, width);
    const before = await learningData(page);
    await expect(page.getByTestId('moonlex-page')).toHaveAttribute('translate', 'no');
    expect(await wrapFarLabel(page, 2)).toBe('EN ·');
    await turnCard(page, '下一個', 'test word 1');
    await expect(page.locator('[data-fan-offset="1"] small')).toHaveText('EN');
    // The same card returns to the far position, adding the dot again.
    await turnCard(page, '上一個', 'test word 0');
    await expect(page.locator('[data-fan-offset="2"] small')).toHaveText('EN ·');
    await turnCard(page, '下一個', 'test word 1');
    await turnCard(page, '下一個', 'test word 2');
    expect(await wrapFarLabel(page, -2)).toBe('EN ·');
    await turnCard(page, '上一個', 'test word 1');
    await expect(page.locator('[data-fan-offset="-1"] small')).toHaveText('EN');
    expect(await learningData(page)).toEqual(before);
    await expect(page.getByTestId('moonlex-error')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('mutation-fixed.png'), animations: 'disabled' });
    expect(errors).toEqual([]);
  });
}

test('native favorite, language, keyboard and reload preserve vocabulary and history', async ({ page }, info) => {
  const errors = await boot(page);
  const before = await learningData(page);
  await page.getByRole('button', { name: '收藏', exact: true }).click();
  const favored = await learningData(page);
  expect(favored.practiceRecords).toEqual(before.practiceRecords);
  expect(favored.entries.map(({ favorite: _favorite, updatedAt: _time, ...entry }) => entry))
    .toEqual(before.entries.map(({ favorite: _favorite, updatedAt: _time, ...entry }) => entry));
  expect(favored.entries.find((entry) => entry.id === 'p0-word-0')!.favorite).toBe(true);
  await page.getByRole('button', { name: '取消收藏', exact: true }).click();
  const afterFavorite = await learningData(page);
  await page.getByRole('button', { name: '日', exact: true }).click();
  await page.locator('.moonlex-overview-hitbox').first().click();
  await expect(page.locator('.moonlex-active-term ruby rt')).toHaveText('しけん');
  await page.getByRole('button', { name: '下一個', exact: true }).click();
  await page.getByRole('button', { name: '上一個', exact: true }).click();
  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await page.locator('.moonlex-overview-hitbox').first().click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  expect(await learningData(page)).toEqual(afterFavorite);
  const persisted = await raw(page);
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.locator('.moonlex-active-card')).toBeVisible();
  expect(await raw(page)).toBe(persisted);
  await page.screenshot({ path: info.outputPath('native-fixed.png'), animations: 'disabled' });
  expect(errors).toEqual([]);
});

async function forcePresentationFailure(page: Page) {
  // Removing a whole button behind React is intentionally beyond the text guard.
  // This checks the recovery boundary without adding a Production crash hook.
  await page.locator('[data-fan-offset="1"]').evaluate((button) => button.remove());
  await page.getByRole('button', { name: '下一個', exact: true }).click();
  await expect(page.getByTestId('moonlex-error')).toBeVisible();
}

test('recovery retries, reloads and returns home without changing learning payload', async ({ page }, info) => {
  const errors = await boot(page);
  const before = await learningData(page);
  await forcePresentationFailure(page);
  expect(errors.some((message) => /removeChild|not a child|not found|can not be found/i.test(message))).toBe(true);
  const persisted = await raw(page);
  const retry = page.getByRole('button', { name: '重新嘗試', exact: true });
  for (const name of ['重新嘗試', '重新載入', '返回首頁']) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
  }
  await retry.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('recovery-controls.png'), animations: 'disabled' });
  await retry.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('moonlex-error')).toHaveCount(0);
  await expect(page.locator('.moonlex-active-card')).toBeVisible();
  expect(await raw(page)).toBe(persisted);
  expect(await learningData(page)).toEqual(before);

  errors.length = 0;
  await forcePresentationFailure(page);
  const beforeReload = await raw(page);
  await page.getByRole('button', { name: '重新載入', exact: true }).click();
  await prepareInteractiveApp(page);
  await expect(page.locator('.moonlex-active-card')).toBeVisible();
  expect(await raw(page)).toBe(beforeReload);

  await forcePresentationFailure(page);
  const beforeBack = await raw(page);
  await page.getByRole('button', { name: '返回首頁', exact: true }).click();
  await expect(page).toHaveURL('http://127.0.0.1:5173/');
  // URL updates before React commits the new route. Wait for unmount before Back.
  await expect(page.getByTestId('moonlex-error')).toHaveCount(0);
  expect(await raw(page)).toBe(beforeBack);
  await page.goBack();
  await expect(page.getByTestId('moonlex-error')).toHaveCount(0);
  await expect(page.locator('.moonlex-active-card')).toBeVisible();
  expect(await learningData(page)).toEqual(before);
});
