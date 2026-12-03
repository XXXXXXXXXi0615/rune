import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unlockWithDefaults } from './helpers/unlock';
const png = readFileSync('src/assets/rune-cursor/rune-cursor-default.png');
const builtin = 'builtin:rune-default';
async function boot(page: Page, width = 1440, height = 900) {
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    (window as any).__unhandled = [];
    window.addEventListener('unhandledrejection', e => (window as any).__unhandled.push(String(e.reason)));
    const mm = window.matchMedia.bind(window);
    window.matchMedia = query => { const result = mm(query); return query === '(pointer: fine)' || query === '(hover: none)' ? new Proxy(result, { get(target, key) { if (key === 'matches') return query === '(pointer: fine)'; const v = Reflect.get(target,key,target); return typeof v === 'function' ? v.bind(target) : v; } }) : result; };
  });
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page); await page.goto('/stash');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await expect(page.getByTestId('rune-stash-page')).toBeVisible();
  return async () => { expect(errors).toEqual([]); expect(await page.evaluate(() => (window as any).__unhandled)).toEqual([]); };
}
async function selection(page: Page) { return page.evaluate(() => (window as any).__runeCursorStore.getState().activePackId); }
async function openImport(page: Page, name: string) {
  await page.getByRole('tab', { name:'指針', exact:true }).click();
  await page.getByRole('button', { name:'匯入指針', exact:true }).first().click();
  await page.getByRole('dialog').getByLabel('名稱').fill(name);
}
async function preview(page: Page, all = false) {
  for (const state of all ? ['DEFAULT','POINTER','WAIT'] : ['DEFAULT']) await page.getByLabel(state + ' PNG').setInputFiles({ name:state+'.png', mimeType:'image/png', buffer:png });
  await page.getByRole('button', { name:'預覽', exact:true }).click();
  await expect(page.getByRole('heading', { name:'預覽指針' })).toBeVisible();
}
async function save(page: Page, name: string, all = false) {
  await openImport(page,name); await preview(page,all);
  await page.getByRole('button', { name:'儲存到素材庫' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
test('import preview save apply switching and cursor-workspace persistence', async ({ page }) => {
  const clean = await boot(page);
  await page.getByRole('tab', { name:'指針', exact:true }).click();
  await expect(page.locator('.stash-cursor-active')).toHaveCount(1);
  expect(await selection(page)).toBe(builtin);
  const stashBefore = await page.evaluate(() => localStorage.getItem('lunartide-rune-stash-v1'));
  await openImport(page,'cancel'); await preview(page);
  expect(await selection(page)).toBe(builtin);
  await expect(page.getByText('沿用 Rune runtime fallback')).toHaveCount(2);
  await page.getByRole('button', { name:'取消', exact:true }).click();
  expect(await page.evaluate(() => Object.keys((window as any).__runeCursorStore.getState().installedPacks))).toEqual([]);
  await save(page,'Pack A',true);
  expect(await selection(page)).toBe(builtin);
  const saved = await page.evaluate(() => Object.values((window as any).__runeCursorStore.getState().installedPacks)[0] as any);
  expect([saved.default.hotspotX,saved.default.hotspotY]).toEqual([0,0]);
  expect([saved.pointer.hotspotX,saved.pointer.hotspotY]).toEqual([0,0]);
  expect([saved.wait.hotspotX,saved.wait.hotspotY]).toEqual([Math.floor(png.readUInt32BE(16)/2),Math.floor(png.readUInt32BE(20)/2)]);
  const a = page.locator('.stash-cursor-card').filter({ has:page.getByRole('heading', { name:'Pack A', exact:true }) });
  await a.getByRole('button', { name:'套用' }).click();
  const idA = await selection(page);
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack',idA);
  await save(page,'Pack B');
  expect(await selection(page)).toBe(idA);
  await page.locator('.stash-cursor-card').filter({ has:page.getByRole('heading', { name:'Pack B', exact:true }) }).getByRole('button', { name:'套用' }).click();
  const idB = await selection(page); expect(idB).not.toBe(idA);
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack',idB);
  await page.reload(); await expect(page.locator('#pre-splash')).toHaveCount(0,{timeout:15000});
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack',idB);
  await page.getByRole('tab', { name:'指針', exact:true }).click();
  await expect(page.locator('.stash-cursor-grid [data-cursor-pack]')).toHaveCount(2);
  expect(await page.evaluate(() => localStorage.getItem('lunartide-rune-stash-v1'))).toBe(stashBefore);
  await page.locator('.stash-cursor-library > .stash-cursor-card').getByRole('heading', { name:'Pack B' }).waitFor();
  await page.locator('.stash-cursor-grid [data-cursor-pack="'+idA+'"]').getByRole('button', { name:'套用' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack',idA);
  await page.getByRole('button', { name:'使用 Rune Default' }).click();
  await expect(page.locator('.stash-cursor-library > .stash-cursor-card')).toContainText('Rune Default');
  await expect(page.locator('.stash-cursor-active')).toHaveCount(1);
  await clean();
});
for (const bad of ['mime','decode']) test('reject '+bad+' without writes', async ({page}) => {
  const clean = await boot(page); await openImport(page,'Invalid');
  await page.getByLabel('DEFAULT PNG').setInputFiles({name:'bad.png',mimeType:bad==='mime'?'image/jpeg':'image/png',buffer:bad==='mime'?png:Buffer.from('bad')});
  await page.getByRole('button',{name:'預覽',exact:true}).click();
  await expect(page.getByRole('alert')).toBeVisible(); expect(await selection(page)).toBe(builtin);
  expect(await page.evaluate(() => Object.keys((window as any).__runeCursorStore.getState().installedPacks))).toEqual([]);
  await page.getByRole('button',{name:'取消',exact:true}).click(); await expect(page.locator('.stash-add')).toBeFocused(); await clean();
});
for (const width of [360,390,430,1024,1440]) test('responsive '+width, async ({page}, info) => {
  const clean = await boot(page,width,({360:800,390:844,430:932,1024:768,1440:900} as Record<number,number>)[width]);
  await page.getByRole('tab',{name:'指針',exact:true}).click(); await save(page,'Mobile Pack');
  await expect(page.locator('.stash-cursor-grid')).toBeVisible();
  await page.getByRole('textbox',{name:'搜尋',exact:true}).fill('no-result');
  await expect(page.getByText('無符合指針', {exact:true})).toBeVisible();
  await page.getByRole('button',{name:'清除搜尋'}).click();
  await openImport(page,'Preview'); await preview(page,true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  for (const name of ['取消','儲存到素材庫']) { const box=await page.getByRole('button',{name,exact:true}).boundingBox(); expect(box!.height).toBeGreaterThanOrEqual(44); }
  await page.screenshot({path:info.outputPath('cursor-'+width+'.png')});
  await page.getByRole('button',{name:'取消',exact:true}).click(); await expect(page.locator('.stash-add')).toBeFocused(); await clean();
});
for (const corruption of ['missing','corrupt']) test('active UI follows '+corruption+' fallback', async ({page}) => {
  const clean = await boot(page); await save(page,'Failed Pack');
  const pack = await page.evaluate(() => Object.values((window as any).__runeCursorStore.getState().installedPacks)[0] as any);
  await page.evaluate(async ({id,kind}) => {
    await new Promise<void>((resolve,reject) => {
      const req=indexedDB.open('lunartide-assets',1);
      req.onsuccess=()=>{const db=req.result;const tx=db.transaction('assets','readwrite');const store=tx.objectStore('assets');
        if(kind==='missing')store.delete(id);else store.put({id,data:new TextEncoder().encode('bad').buffer,fileType:'image/png',createdAt:new Date().toISOString()});
        tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);
      };
    });
  }, {id:pack.default.assetId,kind:corruption});
  await page.getByRole('tab',{name:'指針',exact:true}).click();
  await page.locator('.stash-cursor-grid [data-cursor-pack="'+pack.id+'"]').getByRole('button',{name:'套用'}).click();
  await expect.poll(()=>selection(page)).toBe(builtin);
  await expect(page.locator('.stash-cursor-library > .stash-cursor-card')).toContainText('Rune Default');
  await expect(page.locator('.stash-cursor-active')).toHaveCount(1);
  await page.reload();await expect(page.locator('#pre-splash')).toHaveCount(0,{timeout:15000});
  expect(await selection(page)).toBe(builtin);await clean();
});
test('cancel during binary write cleans only transaction assets', async ({page}) => {
  const clean=await boot(page);await save(page,'Keep Pack');await openImport(page,'Cancelled Save');await preview(page,true);
  await page.evaluate(()=>{
    const original=IDBObjectStore.prototype.add;
    const runtime=window as any;runtime.__pendingWrite=false;
    IDBObjectStore.prototype.add=function(...args:Parameters<typeof original>){
      const req=original.apply(this,args);if(this.name==='assets'&&!runtime.__pendingWrite){runtime.__pendingWrite=true;document.querySelector<HTMLButtonElement>('.stash-cursor-import footer button')!.click();}return req;
    };
  });
  await page.getByRole('button',{name:'儲存到素材庫'}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(()=>page.evaluate(async()=>new Promise<number>(resolve=>{const req=indexedDB.open('lunartide-assets',1);req.onsuccess=()=>{const db=req.result;const keys=db.transaction('assets','readonly').objectStore('assets').getAllKeys();keys.onsuccess=()=>{db.close();resolve(keys.result.length);};};}))).toBe(1);
  expect(await page.evaluate(()=>Object.values((window as any).__runeCursorStore.getState().installedPacks).map((p:any)=>p.name))).toEqual(['Keep Pack']);
  expect(await selection(page)).toBe(builtin);await clean();
});
