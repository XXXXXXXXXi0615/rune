import { expect,test,type Page,type Locator } from '@playwright/test';
import { prepareInteractiveApp,unlockWithDefaults } from './helpers/unlock';
import fs from 'node:fs';
const base='e2e/fixtures/moments-integrity/';
async function boot(page:Page,width=390){
 await page.setViewportSize({width,height:900});const errors:string[]=[];
 page.on('console',m=>{if(m.type()==='error'||m.text()==='__6d1_rejection__')errors.push(m.text());});page.on('pageerror',e=>errors.push(e.message));
 await unlockWithDefaults(page);await page.addInitScript(()=>addEventListener('unhandledrejection',()=>console.debug('__6d1_rejection__')));await page.goto('/chat/moments');await prepareInteractiveApp(page);
 return ()=>expect(errors).toEqual([]);
}
async function decoded(images:Locator,count:number){await expect(images).toHaveCount(count);await expect.poll(()=>images.evaluateAll(nodes=>nodes.every(n=>(n as HTMLImageElement).complete&&(n as HTMLImageElement).naturalWidth>0))).toBe(true);}
async function compose(page:Page,text:string){await page.getByRole('button',{name:/發一條動態|發第一條/}).first().click();await page.getByLabel('動態內容').fill(text);}
for(const width of [360,390,430,1024,1440])for(const ext of ['png','jpg','webp'])test(`${width} ${ext}: genuine upload/preview/adjust/save/reload/reenter`,async({page},info)=>{
 const clean=await boot(page,width);const text=`Integrity ${width} ${ext}`;await compose(page,text);await page.locator('input[type=file][multiple]').setInputFiles(base+`orb.${ext}`);await decoded(page.locator('.moments-compose-preview img'),1);
 await page.getByRole('button',{name:'調整圖片 1',exact:true}).click();const adjust=page.getByRole('dialog',{name:'調整圖片'});await decoded(adjust.locator('img'),1);await adjust.getByRole('button',{name:'4:5'}).click();await adjust.getByLabel('圖片縮放').fill('1.5');await adjust.getByRole('button',{name:'完成',exact:true}).click();await page.getByRole('button',{name:'發佈',exact:true}).click();
 const post=page.locator('.moment-post').filter({hasText:text});await decoded(post.locator('.moment-media-cell img'),1);
 const media=await page.evaluate(async text=>{const s=(await import(performance.getEntriesByType('resource').map(e => e.name).reverse().find(name => name.includes('/src/features/moments/store.ts')) ?? '/src/features/moments/store.ts')).useMomentsStore;return s.getState().posts.find((p:any)=>p.text===text)!.media;},text);expect(media[0].crop).toMatchObject({aspect:'4:5',zoom:1.5});
 const binary=await page.evaluate(async id=>{const {getAsset}=await import('/src/store/assets.ts');const blob=await getAsset(id);const image=await createImageBitmap(blob!);const result={type:blob!.type,size:blob!.size,width:image.width};image.close();return result;},media[0].assetId);expect(binary.size).toBeGreaterThan(0);expect(binary.width).toBeGreaterThan(0);expect(['image/png','image/jpeg','image/webp']).toContain(binary.type);
 await post.getByRole('button',{name:'開啟圖片 1，共 1 張'}).click();await decoded(page.getByRole('dialog',{name:'圖片檢視器'}).locator('img'),1);await page.keyboard.press('Escape');
 await post.getByRole('button',{name:'動態選項'}).click();await post.getByRole('menuitem',{name:'編輯動態'}).click();await decoded(page.locator('.moments-compose-preview img'),1);await page.getByRole('button',{name:'移除圖片 1',exact:true}).click();await page.getByRole('button',{name:'取消',exact:true}).click();await decoded(post.locator('.moment-media-cell img'),1);
 await page.reload();await prepareInteractiveApp(page);await decoded(post.locator('.moment-media-cell img'),1);await page.getByRole('link',{name:'訊息',exact:true}).click();await page.getByRole('link',{name:'朋友圈',exact:true}).click();await decoded(post.locator('.moment-media-cell img'),1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
 if(width===390&&ext==='png'){fs.mkdirSync('docs/reports/moments-media-6d1',{recursive:true});await post.scrollIntoViewIfNeeded();await page.screenshot({path:`docs/reports/moments-media-6d1/${info.project.name}-390.png`});}clean();
});
test('nine different binaries, ordering/crop, existing edit/remove/cancel and legacy asset reference',async({page,browserName})=>{
 const clean=await boot(page);await compose(page,'nine distinct');
 const files=Array.from({length:9},(_,i)=>base+`distinct-${i}.png`);
 await page.locator('input[type=file][multiple]').setInputFiles(files);await decoded(page.locator('.moments-compose-preview img'),9);await page.getByRole('button',{name:'將圖片 2 前移'}).click();await page.getByRole('button',{name:'發佈',exact:true}).click();const post=page.locator('.moment-post').filter({hasText:'nine distinct'});await decoded(post.locator('.moment-media-cell img'),9);
 const before=await page.evaluate(async()=>{const s=(await import(performance.getEntriesByType('resource').map(e => e.name).reverse().find(name => name.includes('/src/features/moments/store.ts')) ?? '/src/features/moments/store.ts')).useMomentsStore;return s.getState().posts[0].media;});expect(new Set(before.map((m:any)=>m.assetId)).size).toBe(9);expect(before.map((m:any)=>m.order)).toEqual([0,1,2,3,4,5,6,7,8]);
 await post.getByRole('button',{name:'動態選項'}).click();await post.getByRole('menuitem',{name:'編輯動態'}).click();await decoded(page.locator('.moments-compose-preview img'),9);await page.getByRole('button',{name:'移除圖片 9'}).click();await page.getByRole('button',{name:'儲存',exact:true}).click();await decoded(post.locator('.moment-media-cell img'),8);await page.reload();await prepareInteractiveApp(page);await decoded(post.locator('.moment-media-cell img'),8);
 await page.evaluate(async browserName=>{const {saveAsset,savePortableAsset}=await import('/src/store/assets.ts');const save=browserName==='webkit'?savePortableAsset:saveAsset;const blob=await(await fetch('/assets/navigation/rune-chat-moon-orb.png')).blob();const {createMomentMediaItem}=await import('/src/features/moments/domain.ts');const s=(await import(performance.getEntriesByType('resource').map(e => e.name).reverse().find(name => name.includes('/src/features/moments/store.ts')) ?? '/src/features/moments/store.ts')).useMomentsStore;await s.getState().publishPost({text:'legacy asset',media:[createMomentMediaItem(await save(blob,blob.type),0)],visibility:'only-me'});},browserName);await decoded(page.locator('.moment-post').filter({hasText:'legacy asset'}).locator('.moment-media-cell img'),1);clean();
});
test('mislabeled HEIC and corrupt PNG fail before preview/reference; original draft survives',async({page})=>{
 const clean=await boot(page);await compose(page,'retained draft');
 for(const buffer of [Buffer.from([0,0,0,32,102,116,121,112,104,101,105,99]),Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0])]){
 await page.locator('input[type=file][multiple]').setInputFiles({name:'invalid.png',mimeType:'image/png',buffer});await expect(page.getByRole('alert')).toBeVisible();await expect(page.locator('.moments-compose-preview')).toHaveCount(0);await expect(page.getByLabel('動態內容')).toHaveValue('retained draft');}
 await page.locator('input[type=file][multiple]').setInputFiles(base+'orb.png');await decoded(page.locator('.moments-compose-preview img'),1);await page.getByRole('button',{name:'發佈',exact:true}).click();await decoded(page.locator('.moment-media-cell img'),1);clean();
});
test('asset transaction abort reports failure and keeps genuine preview/draft recoverable',async({page})=>{
 const clean=await boot(page);await compose(page,'save failure retained');await page.locator('input[type=file][multiple]').setInputFiles(base+'orb.png');await decoded(page.locator('.moments-compose-preview img'),1);
 await page.evaluate(()=>{const original=IDBDatabase.prototype.transaction;(window as any).__originalAssetTransaction=original;IDBDatabase.prototype.transaction=function(...args:any[]){const tx=original.apply(this,args as any);if(this.name==='lunartide-assets'&&args[1]==='readwrite')queueMicrotask(()=>tx.abort());return tx;};});
 await page.getByRole('button',{name:'發佈',exact:true}).click();await expect(page.getByRole('alert')).toContainText('圖片處理失敗');await expect(page.getByLabel('動態內容')).toHaveValue('save failure retained');await decoded(page.locator('.moments-compose-preview img'),1);await expect(page.locator('.moment-post')).toHaveCount(0);
 await page.evaluate(()=>{IDBDatabase.prototype.transaction=(window as any).__originalAssetTransaction;});await page.getByRole('button',{name:'發佈',exact:true}).click();await decoded(page.locator('.moment-media-cell img'),1);clean();
});
