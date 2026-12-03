import { expect, test, type Page } from '@playwright/test';

const collection = { id: 'source-board', type: 'color_collection', title: 'Moon Mist', value: 'Moon Mist', note: 'Quiet evening', tags: ['cool', 'pearl'], favorite: false, createdAt: 1, updatedAt: 1, swatches: [
  { id: 'mist-1', name: 'Mist', hex: '#AABBCC', note: 'Pale' },
  { id: 'mist-2', name: 'Mist', hex: '#112233' },
  { id: 'moon', name: 'Moon Cream', hex: '#F4E6CC' },
] };
const errors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const runtime: string[] = []; errors.set(page, runtime);
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    // This spec deliberately aborts every external Google Font request
    // (network-restricted environments). Chromium/WebKit log the aborted
    // fetch as "Failed to load resource: net::ERR_FAILED", which is a
    // harness artifact of our own route, not a product runtime error.
    const url = message.location().url;
    if (url?.includes('fonts.g')) return;
    runtime.push(`console.error: ${message.text()}`);
  });
  page.on('pageerror', (error) => runtime.push(`pageerror: ${error.message}`));
  await page.route('**/*', (route) => route.request().url().includes('fonts.g') ? route.abort() : route.continue());
});

async function boot(page: Page, width = 390, height = 844, theme?: 'light' | 'dark') {
  // init script is added here (not beforeEach) so the per-test theme is written
  // into the persisted store before first paint, exactly like the frozen Phase A
  // spec. Previously the theme was mutated + reload()ed afterwards, but the init
  // script re-ran on that reload and clobbered lunartide_data back to a
  // theme-less shape, so the store always hydrated the default "dark".
  await page.addInitScript(({ item, selectedTheme }) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true'); sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, ...(selectedTheme ? { theme: selectedTheme } : {}), conversations: [], providers: [], aiRoles: {} }, version: 2 }));
    if (!sessionStorage.getItem('stash-phase-b-seeded')) { localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items: [item] }, version: 1 })); sessionStorage.setItem('stash-phase-b-seeded', 'true'); }
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (value: string) => { (window as Window & { __copied?: string }).__copied = value; } } });
    window.addEventListener('unhandledrejection', (event) => console.error('__UNHANDLED_REJECTION__', event.reason));
  }, { item: collection, selectedTheme: theme ?? null });
  await page.setViewportSize({ width, height }); await page.goto('/stash'); await page.waitForSelector('#pre-splash', { state: 'detached' });
  if (theme) await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await page.getByRole('tab', { name: '色彩' }).click();
  await page.getByRole('region', { name: '色彩工作區' }).getByRole('tab', { name: '已存配色' }).click();
}

async function openImport(page: Page, width: number) {
  await page.getByRole('button', { name: '新增' }).click();
  await page.getByRole('menuitem', { name: '匯入已存配色' }).click();
}

test('saved collection exports portable JSON and all copy formats with zero writes', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: '開啟已存配色 Moon Mist' }).click();
  const before = await page.evaluate(() => localStorage.getItem('lunartide-rune-stash-v1'));
  for (const [action, expected] of [
    ['複製全部 HEX', '#AABBCC\n#112233\n#F4E6CC'],
    ['複製 CSS Variables', ':root {\n  --mist: #AABBCC;\n  --mist-2: #112233;\n  --moon-cream: #F4E6CC;\n}'],
  ] as const) {
    await page.getByRole('button', { name: '匯出 / 分享' }).click(); await page.getByRole('menuitem', { name: action }).click();
    expect(await page.evaluate(() => (window as Window & { __copied?: string }).__copied)).toBe(expected);
  }
  await page.getByRole('button', { name: '匯出 / 分享' }).click(); await page.getByRole('menuitem', { name: '複製 Markdown' }).click();
  expect(await page.evaluate(() => (window as Window & { __copied?: string }).__copied)).toContain('| Moon Cream | `#F4E6CC` |');
  await page.getByRole('button', { name: '匯出 / 分享' }).click();
  const downloadPromise = page.waitForEvent('download'); await page.getByRole('menuitem', { name: '匯出 JSON' }).click(); const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('moon-mist.rune-colors.json');
  const text = await (await import('node:fs/promises')).readFile(await download.path() as string, 'utf8'); const payload = JSON.parse(text);
  expect(payload).toEqual({ format: 'rune-color-collection', version: 1, collection: { title: 'Moon Mist', subtitle: 'Quiet evening', tags: ['cool', 'pearl'], swatches: [{ name: 'Mist', hex: '#AABBCC', note: 'Pale' }, { name: 'Mist', hex: '#112233' }, { name: 'Moon Cream', hex: '#F4E6CC' }] } });
  expect(await page.evaluate(() => localStorage.getItem('lunartide-rune-stash-v1'))).toBe(before);
  expect(errors.get(page)).toEqual([]);
});

test('import preview and cancel are zero-write; explicit save adds a new canonical item that survives reload and search', async ({ page }) => {
  await boot(page, 430, 932);
  const before = await page.evaluate(() => localStorage.getItem('lunartide-rune-stash-v1'));
  const payload = JSON.stringify({ format: 'rune-color-collection', version: 1, collection: { title: 'Imported Aurora', subtitle: 'Round trip', tags: ['imported'], swatches: [{ name: 'Ice', hex: '#c7dcf4', note: 'Cold' }, { name: 'Rose', hex: '#d7a8b0' }] } });
  await openImport(page, 430); await page.locator('input[type=file]').setInputFiles({ name: 'aurora.rune-colors.json', mimeType: 'application/json', buffer: Buffer.from(payload) });
  await expect(page.getByRole('region', { name: '匯入預覽' })).toContainText('Imported Aurora');
  expect(await page.evaluate(() => localStorage.getItem('lunartide-rune-stash-v1'))).toBe(before);
  await page.getByRole('dialog', { name: '匯入已存配色' }).getByRole('button', { name: '取消' }).click();
  expect(await page.evaluate(() => localStorage.getItem('lunartide-rune-stash-v1'))).toBe(before);
  await openImport(page, 430); await page.locator('input[type=file]').setInputFiles({ name: 'aurora.json', mimeType: 'application/json', buffer: Buffer.from(payload) });
  await page.getByRole('dialog', { name: '匯入已存配色' }).getByRole('button', { name: '儲存' }).click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-rune-stash-v1') || '{}').state.items);
  expect(saved).toHaveLength(2); expect(saved[0].id).not.toBe('source-board'); expect(saved[0].swatches.map((entry: { hex: string }) => entry.hex)).toEqual(['#C7DCF4', '#D7A8B0']);
  await page.getByRole('dialog', { name: 'Imported Aurora' }).getByRole('button', { name: '關閉' }).click(); await page.reload(); await page.waitForSelector('#pre-splash', { state: 'detached' });
  await page.getByPlaceholder('搜尋內容、名稱或標籤').fill('Cold'); await expect(page.getByTestId('color-collection-preview')).toHaveCount(1); await expect(page.getByTestId('color-collection-preview')).toContainText('Imported Aurora');
  expect(errors.get(page)).toEqual([]);
});

for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1440, 900]] as const) for (const theme of ['light', 'dark'] as const) {
  test(`${width}x${height} ${theme}: import/export controls fit, stay interactive and avoid Rune`, async ({ page }) => {
    await boot(page, width, height, theme);
    await page.getByRole('button', { name: '新增' }).click();
    const importButton = page.getByRole('menuitem', { name: '匯入已存配色' }); const importBox = await importButton.boundingBox(); expect(importBox?.height).toBeGreaterThanOrEqual(44);
    await page.getByRole('button', { name: '關閉新增選單' }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    const overlaps = await page.evaluate(() => { const avatar = document.querySelector<HTMLElement>('[data-testid="route-status-island"]'); if (!avatar) throw new Error('Top Rune Avatar missing'); const a = avatar.getBoundingClientRect(); return [...document.querySelectorAll<HTMLElement>('.stash-title-actions button')].some((node) => { const b = node.getBoundingClientRect(); return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom; }); }); expect(overlaps).toBe(false);
    await page.getByRole('button', { name: '開啟已存配色 Moon Mist' }).click();
    const headerGeometry = await page.evaluate(() => {
      const dialog = document.querySelector('.stash-collection-detail');
      if (!dialog) return null;
      const buttons = Array.from(dialog.querySelectorAll('header button'));
      const rects = buttons.map((b) => b.getBoundingClientRect());
      const overlaps = rects.some((a, i) => rects.slice(i + 1).some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1));
      return { overflow: dialog.scrollWidth - dialog.clientWidth, minHeight: Math.min(...rects.map((r) => r.height)), overlaps, right: Math.max(...rects.map((r) => r.right)), viewport: document.documentElement.clientWidth };
    });
    expect(headerGeometry?.overflow).toBe(0); expect(headerGeometry?.minHeight).toBeGreaterThanOrEqual(44); expect(headerGeometry?.overlaps).toBe(false); expect(headerGeometry!.right).toBeLessThanOrEqual(headerGeometry!.viewport);
    await page.getByRole('button', { name: '匯出 / 分享' }).click();
    await expect(page.getByRole('menu', { name: '匯出與分享' })).toBeVisible(); for (const button of await page.getByRole('menuitem').all()) expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0); expect(errors.get(page)).toEqual([]);
  });
}
