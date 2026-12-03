import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { prepareInteractiveApp } from './helpers/unlock';

const BUILTIN = 'builtin:rune-default';
const PACK_KEY = 'lunartide-rune-cursor-v1';
const COMPANION_KEY = 'lunartide-rune-cursor-companion-v1';
const FULL_NAME = 'Rune Pixel · 已安裝三態';
const LONG_NAME = 'Rune 長名稱方案 '.repeat(12);

async function boot(page: Page, theme = 'light') {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(({ theme }) => {
    if (sessionStorage.getItem('g1-seeded')) return;
    sessionStorage.setItem('g1-seeded', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, theme, conversations: [], providers: [], aiRoles: {} }, version: 2 }));
    localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items: [] }, version: 1 }));
    localStorage.setItem('lunartide_inspiration_items', '[]');
    localStorage.setItem('g1-unrelated-note', 'unchanged bytes 中文');
  }, { theme });
  await page.goto('/stash'); await prepareInteractiveApp(page);
  await page.getByRole('tab', { name: '指針', exact: true }).click();
  await expect(page.getByRole('region', { name: '指針方案館' })).toBeVisible();
  return errors;
}

async function install(page: Page) {
  const ids = await page.evaluate(async ({ fullName, longName }) => {
    const importPath = '/src/features/cursor/cursorImport.ts';
    const assetsPath = '/src/store/assets.ts';
    const { validateCursorImport, saveCursorImport, revokeCursorDraft } = await import(importPath);
    const { savePortableAsset } = await import(assetsPath);
    const files: Record<string, File> = {};
    for (const state of ['default', 'pointer', 'wait']) {
      const blob = await fetch(`/src/assets/rune-cursor/rune-cursor-${state}.png`).then((r) => r.blob());
      files[state] = new File([blob], `${state}.png`, { type: 'image/png' });
    }
    const hotspots = { default: { hotspotX: 4, hotspotY: 4 }, pointer: { hotspotX: 6, hotspotY: 25 }, wait: { hotspotX: 24, hotspotY: 24 } };
    const fullDraft = await validateCursorImport(files, hotspots);
    const full = await saveCursorImport(fullName, fullDraft, () => false); revokeCursorDraft(fullDraft);
    const defaultDraft = await validateCursorImport({ default: files.default }, { default: hotspots.default });
    const partial = await saveCursorImport(longName, defaultDraft, () => false); revokeCursorDraft(defaultDraft);
    const unrelatedAsset = await savePortableAsset(new Blob(['unrelated asset bytes'], { type: 'text/plain' }), 'text/plain');
    return { full: full.id as string, partial: partial.id as string, unrelatedAsset: unrelatedAsset as string };
  }, { fullName: FULL_NAME, longName: LONG_NAME });
  await expect(row(page, ids.full)).toContainText('可套用');
  await expect(row(page, ids.partial)).toContainText('可套用');
  return ids;
}
const row = (page: Page, id: string) => page.locator(`.cursor-gallery-capsule[data-pack-id="${id}"]`);
const dialog = (page: Page) => page.getByRole('dialog');
async function apply(page: Page, id: string) {
  await row(page, id).click();
  await dialog(page).getByRole('button', { name: '套用方案', exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', id);
}
async function snapshot(page: Page, unrelatedAsset: string) {
  return page.evaluate(async ({ unrelatedAsset, packKey }) => {
    const path = '/src/store/assets.ts'; const { getAsset, getAllAssetIds } = await import(path);
    return {
      packs: JSON.parse(localStorage.getItem(packKey)!).state.installedPacks,
      stash: localStorage.getItem('lunartide-rune-stash-v1'), prompts: localStorage.getItem('lunartide_inspiration_items'),
      note: localStorage.getItem('g1-unrelated-note'), assetIds: (await getAllAssetIds()).sort(),
      unrelated: await (await getAsset(unrelatedAsset))!.text(),
    };
  }, { unrelatedAsset, packKey: PACK_KEY });
}
async function screenshot(page: Page, info: TestInfo, name: string) {
  const base = process.env.RUNE_CURSOR_G1_EVIDENCE;
  if (base) mkdirSync(base, { recursive: true });
  const path = base ? join(base, `${info.project.name}-${name}.png`) : info.outputPath(`${name}.png`);
  await page.mouse.move(1, 1); await page.screenshot({ path, animations: 'disabled', caret: 'hide' });
  await info.attach(name, { path, contentType: 'image/png' });
}

for (const [width, height] of [[360,800], [390,844], [430,932], [390,500], [390,360], [1440,900]]) {
  for (const theme of ['light', 'dark']) {
    test(`capsule and detail ${width}x${height} ${theme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height });
      const errors = await boot(page, theme); const ids = await install(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      await expect(page.getByRole('heading', { name: '指針模式', exact: true })).toHaveCount(0);
      await expect(page.locator('input[type=file]')).toHaveCount(0);
      const metrics = await page.locator('.cursor-gallery-capsule').evaluateAll((nodes) => nodes.map((node) => {
        const r = node.getBoundingClientRect(); const img = node.querySelector('img')!; const copy = node.querySelector('.cursor-gallery-copy')!.getBoundingClientRect(); const entry = node.querySelector('.cursor-gallery-entry')!.getBoundingClientRect();
        return { height: r.height, overflow: node.scrollWidth - node.clientWidth, decoded: img.complete && img.naturalWidth > 0, rendering: getComputedStyle(img).imageRendering, copyRight: copy.right, entryLeft: entry.left };
      }));
      for (const m of metrics) { expect(m.height).toBeGreaterThanOrEqual(64); expect(m.height).toBeLessThanOrEqual(76); expect(m.overflow).toBeLessThanOrEqual(1); expect(m.decoded).toBe(true); expect(m.rendering).toBe('pixelated'); expect(m.copyRight).toBeLessThanOrEqual(m.entryLeft); }
      if (width === 1440) {
        const bounds = await page.locator('#app').boundingBox(); const r = await row(page, BUILTIN).boundingBox();
        expect(bounds!.width).toBeLessThanOrEqual(430); expect(r!.x).toBeGreaterThanOrEqual(bounds!.x); expect(r!.x + r!.width).toBeLessThanOrEqual(bounds!.x + bounds!.width + 1);
      }
      await screenshot(page, info, `gallery-${width}x${height}-${theme}`);
      await row(page, ids.partial).click(); await expect(dialog(page)).toContainText(LONG_NAME.trim());
      await expect(dialog(page).locator('figure')).toHaveCount(3);
      await expect(dialog(page).getByText('未提供・內建回退', { exact: true })).toHaveCount(2);
      for (const img of await dialog(page).locator('img').all()) await expect.poll(() => img.evaluate((n: HTMLImageElement) => n.complete && n.naturalWidth > 0)).toBe(true);
      const footer = dialog(page).getByRole('button', { name: '套用方案', exact: true });
      const b = await footer.boundingBox(); expect(b!.height).toBeGreaterThanOrEqual(44); expect(b!.y + b!.height).toBeLessThanOrEqual(height + 1);
      const hit = await footer.evaluate((n) => { const r = n.getBoundingClientRect(); const hit = document.elementFromPoint(r.x+r.width/2,r.y+r.height/2); return hit === n || n.contains(hit); }); expect(hit).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      await screenshot(page, info, `detail-${width}x${height}-${theme}`);
      await page.keyboard.press('Escape'); await expect(row(page, ids.partial)).toBeFocused(); expect(errors).toEqual([]);
    });
  }
}

test('opening detail is read-only; canonical apply, switch, reload and selecting bundled preserve data', async ({ page }) => {
  const errors = await boot(page); const ids = await install(page); const before = await snapshot(page, ids.unrelatedAsset);
  const raw = await page.evaluate((key) => localStorage.getItem(key), PACK_KEY);
  await row(page, ids.full).click();
  await expect(dialog(page).getByText('進階資訊', { exact: true })).toHaveCount(0);
  await expect(dialog(page).getByRole('button', { name: '恢復內建', exact: true })).toHaveCount(0);
  await expect(dialog(page)).not.toContainText('Hotspot');
  expect(await page.evaluate((key) => localStorage.getItem(key), PACK_KEY)).toBe(raw);
  await page.keyboard.press('Escape'); await apply(page, ids.full);
  await expect(row(page, ids.full)).toContainText('已選取'); await apply(page, ids.partial);
  await page.reload(); await prepareInteractiveApp(page); await page.getByRole('tab', { name: '指針', exact: true }).click();
  await expect(row(page, ids.partial)).toContainText('已選取'); await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', ids.partial);
  await apply(page, BUILTIN);
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', BUILTIN); await expect(row(page, BUILTIN)).toContainText('已選取');
  expect(await snapshot(page, ids.unrelatedAsset)).toEqual(before); expect(errors).toEqual([]);
});

test('missing Pointer and Wait use exact existing bundled fallback and keep hotspots', async ({ page }) => {
  await boot(page); const ids = await install(page); await apply(page, ids.partial);
  const css = await page.locator('html').evaluate((n) => {
    const s = getComputedStyle(n); return { pointer: s.getPropertyValue('--rune-cursor-pointer'), wait: s.getPropertyValue('--rune-cursor-wait') };
  });
  expect(css.pointer).toMatch(/rune-cursor-pointer.*6 25/); expect(css.wait).toMatch(/rune-cursor-wait.*24 24/);
  await row(page, ids.partial).click(); await expect(dialog(page).getByText('未提供・內建回退', { exact: true })).toHaveCount(2);
  await expect(dialog(page)).not.toContainText('Hotspot');
  const metadata = await page.evaluate(({ key, id }) => JSON.parse(localStorage.getItem(key)!).state.installedPacks[id], { key: PACK_KEY, id: ids.partial });
  expect(metadata.pointer).toBeUndefined(); expect(metadata.wait).toBeUndefined(); expect(metadata.default).toMatchObject({ hotspotX:4, hotspotY:4 });
});

test('Companion retains independent owner, pauses selection, reloads and resumes', async ({ page }) => {
  await boot(page); const ids = await install(page); await apply(page, ids.full);
  const packBefore = await page.evaluate((key) => localStorage.getItem(key), PACK_KEY);
  const toggle = page.getByRole('switch', { name: 'Rune 陪伴游標', exact: true }); await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true'); await expect(row(page, ids.full)).toContainText('已選取・陪伴期間暫停');
  await expect(page.locator('html')).not.toHaveAttribute('data-rune-cursor-enabled');
  expect(await page.evaluate((key) => localStorage.getItem(key), PACK_KEY)).toBe(packBefore);
  await page.reload(); await prepareInteractiveApp(page); await page.getByRole('tab', { name: '指針', exact: true }).click();
  await expect(toggle).toHaveAttribute('aria-checked','true'); await expect(row(page, ids.full)).toContainText('陪伴期間暫停');
  await toggle.click(); await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack', ids.full); await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-enabled', '');
  await toggle.click(); await row(page, ids.partial).click(); await dialog(page).getByRole('button', { name:'套用方案',exact:true }).click();
  await expect(toggle).toHaveAttribute('aria-checked','false'); await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack',ids.partial);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).state.enabled, COMPANION_KEY)).toBe(false);
});

test('Escape, focus trap, keyboard entry and backdrop dismissal return focus', async ({ page }) => {
  await boot(page); const first = row(page, BUILTIN); await first.focus(); await page.keyboard.press('Enter');
  const close = dialog(page).getByRole('button', { name:'關閉指針方案詳情' }); await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab'); await expect(dialog(page).getByRole('button', {name:'關閉指針方案詳情'})).toBeFocused();
  await page.keyboard.press('Tab'); await expect(close).toBeFocused(); await page.keyboard.press('Escape'); await expect(first).toBeFocused();
  await page.keyboard.press('Space'); await expect(dialog(page)).toBeVisible();
  await page.locator('.cursor-gallery-backdrop').click({position:{x:1,y:1}}); await expect(first).toBeFocused(); await expect(dialog(page)).toHaveCount(0);
});

test('touch preferences stay operable and distinguish unsupported display environment', async ({ browser }) => {
  const context = await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  try { const page = await context.newPage(); await boot(page);
    await expect(row(page, BUILTIN)).toContainText('已選取・目前環境不顯示'); await row(page, BUILTIN).tap();
    await dialog(page).getByRole('button', {name:'關閉指針方案詳情'}).tap(); const toggle = page.getByRole('switch',{name:'Rune 陪伴游標'}); await toggle.tap();
    await expect(page.locator('.cursor-gallery-companion')).toContainText('已啟用・目前環境不顯示');
    await expect(page.locator('html')).not.toHaveAttribute('data-rune-cursor-enabled');
    await toggle.tap(); await expect(toggle).toHaveAttribute('aria-checked','false');
  } finally { await context.close(); }
});

test('corrupt and missing assets stay visible, disable apply, preserve data and use Host recovery', async ({ page }) => {
  const errors = await boot(page); const ids = await install(page); const before = await snapshot(page,ids.unrelatedAsset);
  await page.getByRole('switch',{name:'Rune 陪伴游標'}).click();
  await page.evaluate(async () => {
    const storePath='/src/features/cursor/useRuneCursorStore.ts', assetPath='/src/store/assets.ts';
    const {useRuneCursorStore}=await import(storePath);const {savePortableAsset}=await import(assetPath);
    const bad=await savePortableAsset(new Blob(['invalid png bytes'],{type:'image/png'}),'image/png');
    useRuneCursorStore.getState().installPack({id:'fixture:corrupt',name:'損壞方案',installedAt:1,default:{assetId:bad,mimeType:'image/png',hotspotX:0,hotspotY:0}});
    useRuneCursorStore.getState().installPack({id:'fixture:missing',name:'缺失方案',installedAt:2,default:{assetId:'fixture:no-asset',mimeType:'image/png',hotspotX:0,hotspotY:0}});
    useRuneCursorStore.getState().setActivePack('fixture:corrupt');
  });
  for(const id of ['fixture:corrupt','fixture:missing']){await expect(row(page,id)).toContainText('素材失效');await row(page,id).click();await expect(dialog(page).getByRole('button',{name:'套用方案',exact:true})).toBeDisabled();await expect(dialog(page).getByRole('alert')).toContainText('已安裝資料仍保留');await page.keyboard.press('Escape');}
  await page.getByRole('switch',{name:'Rune 陪伴游標'}).click();await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack',BUILTIN);await expect(row(page,BUILTIN)).toContainText('已選取');
  const after=await snapshot(page,ids.unrelatedAsset);expect(after.stash).toBe(before.stash);expect(after.prompts).toBe(before.prompts);expect(after.unrelated).toBe(before.unrelated);
  expect(after.packs[ids.full]).toEqual(before.packs[ids.full]);expect(after.packs['fixture:corrupt']).toBeTruthy();expect(after.packs['fixture:missing']).toBeTruthy();expect(errors).toEqual([]);
});

test('unmount revokes Gallery preview URLs without revoking active Host URL', async ({ page }) => {
  await page.addInitScript(()=>{const original=URL.revokeObjectURL.bind(URL);(window as any).__galleryRevoked=[];URL.revokeObjectURL=(url)=>{(window as any).__galleryRevoked.push(url);original(url);};});
  await boot(page);const ids=await install(page);await apply(page,ids.full);
  const previews=await page.locator('.cursor-gallery-thumbnail img').evaluateAll(nodes=>nodes.map(n=>(n as HTMLImageElement).src).filter(s=>s.startsWith('blob:')));
  const host=await page.locator('html').evaluate(n=>getComputedStyle(n).getPropertyValue('--rune-cursor-default').match(/blob:[^"\s)]+/)?.[0]);expect(previews.length).toBe(2);expect(host).toBeTruthy();
  await page.getByRole('tab',{name:'Prompt',exact:true}).click();
  await expect.poll(()=>page.evaluate(urls=>urls.every(u=>(window as any).__galleryRevoked.includes(u)),previews)).toBe(true);
  expect(await page.evaluate(url=>(window as any).__galleryRevoked.includes(url),host)).toBe(false);
});

test('high DPI uses decoded real thumbnails and Companion source set', async ({ browser }) => {
  const context=await browser.newContext({viewport:{width:430,height:932},deviceScaleFactor:2});
  try{const page=await context.newPage();await boot(page);const ids=await install(page);
    const img=row(page,ids.full).locator('img');expect(await img.evaluate((n:HTMLImageElement)=>n.naturalWidth)).toBe(32);await expect(img).toHaveCSS('image-rendering','pixelated');
    await expect.poll(()=>page.locator('.cursor-gallery-companion-image').evaluate((n:HTMLImageElement)=>n.currentSrc)).toContain('runtime-2x.png');
  }finally{await context.close();}
});

test('external canonical removal closes detail, restores available focus and keeps assets', async ({ page }) => {
  await boot(page);const ids=await install(page);const before=await snapshot(page,ids.unrelatedAsset);
  await row(page,ids.full).click();await expect(dialog(page)).toBeVisible();
  await page.evaluate(async id=>{const path='/src/features/cursor/useRuneCursorStore.ts';const {useRuneCursorStore}=await import(path);useRuneCursorStore.getState().removePack(id);},ids.full);
  await expect(dialog(page)).toHaveCount(0);await expect(row(page,BUILTIN)).toBeFocused();
  const after=await snapshot(page,ids.unrelatedAsset);expect(after.assetIds).toEqual(before.assetIds);expect(after.unrelated).toBe(before.unrelated);expect(after.packs[ids.partial]).toEqual(before.packs[ids.partial]);
});

for (const width of [390, 1440]) {
  test(`cursor studio ${width}: transient editing, live preview, PNG export and focus return`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const errors = await boot(page); const ids = await install(page); const before = await snapshot(page, ids.unrelatedAsset);
    const selected = await page.evaluate(key => localStorage.getItem(key), PACK_KEY);
    const opener = page.getByRole('button', { name: '開啟指針編輯器' }); await opener.click();
    const studio = page.getByRole('dialog', { name: '指針編輯器', exact: true });
    await expect(studio.getByText('素材區', { exact: true })).toBeVisible();
    const modal = await studio.boundingBox();
    expect(modal!.width).toBe(width < 768 ? width : 960);
    expect(modal!.height).toBe(width < 768 ? 900 : 750);
    const canvas = studio.locator('canvas');
    await expect.poll(() => canvas.evaluate((node: HTMLCanvasElement) => [...node.getContext('2d')!.getImageData(0, 0, node.width, node.height).data].some(n => n > 0))).toBe(true);
    await studio.getByRole('button', { name: '點選', exact: true }).click();
    await studio.getByRole('slider', { name: '縮放', exact: true }).press('ArrowRight');
    await studio.getByRole('slider', { name: '水平位置', exact: true }).press('ArrowRight');
    await studio.getByRole('slider', { name: '旋轉', exact: true }).press('ArrowRight');
    await studio.getByLabel('點擊位置 X', { exact: true }).fill('6');
    await studio.getByLabel('輸出尺寸', { exact: true }).selectOption('64');
    await expect(canvas).toHaveAttribute('width', '64');
    const promise = page.waitForEvent('download'); await studio.getByRole('button', { name: '匯出 PNG', exact: true }).click();
    const file = await promise; expect(file.suggestedFilename()).toBe('rune-cursor-64.png');
    const path = await file.path(); const { readFile } = await import('node:fs/promises'); const bytes = await readFile(path!);
    expect(bytes.subarray(1, 4).toString()).toBe('PNG'); expect(bytes.readUInt32BE(16)).toBe(64); expect(bytes.readUInt32BE(20)).toBe(64);
    expect(await page.evaluate(key => localStorage.getItem(key), PACK_KEY)).toBe(selected);
    expect(await snapshot(page, ids.unrelatedAsset)).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await screenshot(page, info, `cursor-studio-${width}`);
    await studio.getByRole('button', { name: '關閉指針編輯器', exact: true }).click(); await expect(opener).toBeFocused();
    await opener.click(); await expect(studio.getByRole('slider', { name: '縮放', exact: true })).toHaveValue('1');
    await page.keyboard.press('Escape'); await expect(studio).toHaveCount(0); expect(errors).toEqual([]);
  });
}

test('cursor studio uploads only transient images, rejects invalid files and preserves installed assets', async ({ page }) => {
  await boot(page); const ids = await install(page); const before = await snapshot(page, ids.unrelatedAsset);
  await page.getByRole('button', { name: '開啟指針編輯器' }).click();
  const studio = page.getByRole('dialog', { name: '指針編輯器', exact: true });
  const input = studio.getByLabel('上傳指針圖片', { exact: true });
  await input.setInputFiles({ name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') });
  await expect(studio.getByRole('status', { name: '編輯器狀態' })).toContainText('4 MB');
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 8; const x = c.getContext('2d')!; x.fillStyle = 'red'; x.fillRect(0, 0, 8, 8); return c.toDataURL('image/png').split(',')[1]; });
  await input.setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(studio.getByRole('status', { name: '編輯器狀態' })).toContainText('素材已載入');
  await expect(studio.getByRole('button', { name: '匯出 PNG', exact: true })).toBeEnabled();
  await studio.getByRole('button', { name: '置中並重設調整', exact: true }).click();
  expect(await snapshot(page, ids.unrelatedAsset)).toEqual(before);
  await page.keyboard.press('Escape'); await expect(studio).toHaveCount(0);
});
