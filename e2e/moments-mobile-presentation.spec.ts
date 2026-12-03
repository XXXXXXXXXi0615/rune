import { test,expect } from '@playwright/test';
import { unlockWithDefaults,prepareInteractiveApp } from './helpers/unlock';
import { mkdirSync,writeFileSync } from 'node:fs';
const out='docs/reports/evidence/moments-mobile-presentation';
for(const width of [360,390,430])for(const theme of ['light','dark'])test(`${width} ${theme}`,async({browser},info)=>{
 const context=await browser.newContext({viewport:{width,height:width===390?844:932},deviceScaleFactor:width===430?3:1,reducedMotion:'reduce'});const page=await context.newPage();const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await unlockWithDefaults(page);await page.goto('/chat/moments');await prepareInteractiveApp(page);await expect(page.locator('.moments-loading')).toHaveCount(0);
 if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('.home-theme-toggle').click();
 const originals=await page.evaluate(async()=>{
  let step='imports';try{
 const {savePortableAsset:saveAsset}=await import(performance.getEntriesByType('resource').map(e=>e.name).find(n=>n.includes('/src/store/assets.ts'))||'/src/store/assets.ts');const {useMomentsStore}=await import(performance.getEntriesByType('resource').map(e=>e.name).find(n=>n.includes('/src/features/moments/store.ts'))||'/src/features/moments/store.ts');
  const dims=[['landscape',1600,900],['portrait',800,1400],['tall',500,5000],['wide',4000,100],['low',64,48],['broken',128,128]] as const;
  const posts=[];const bytes:Record<string,string>={};
  for(const [name,w,h] of dims){step=name;let blob:Blob;
   if(name==='broken')blob=new Blob(['invalid-image'],{type:'image/png'});else{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d')!;const g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,'#d8c3a7');g.addColorStop(.5,'#607f9b');g.addColorStop(1,'#534775');x.fillStyle=g;x.fillRect(0,0,w,h);x.fillStyle='white';x.font=`${Math.max(10,w/12)}px sans-serif`;x.fillText(`${name} ${w}×${h}`,w*.05,h*.3);blob=await new Promise<Blob>(r=>c.toBlob(b=>r(b!),'image/png'));}
   const assetId=await saveAsset(blob,'image');bytes[assetId]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))).join(',');posts.push({id:name,authorId:'user:self',createdAt:Date.now()-posts.length*1000,text:`${name} 預覽驗收`,media:[{id:name,assetId,order:0,width:w,height:h}],visibility:'everyone',likedBy:[],commentIds:[]});
  }useMomentsStore.setState({posts,comments:[],hydrated:true,loading:false});return bytes;}catch(e){throw new Error(step+': '+String(e));}
 });
 await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
 const stage=process.env.MOMENTS_BEFORE?'before':'after';mkdirSync(`${out}/${stage}`,{recursive:true});const prefix=`${out}/${stage}/${width}-${theme}-${info.project.name}`;
 const portrait=page.locator('[data-post-id="portrait"]');await portrait.scrollIntoViewIfNeeded();await expect.poll(()=>portrait.locator('.moment-media-cell img').evaluate(e=>(e as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);await expect(portrait.locator('.moment-media-loading')).toHaveCount(0);await portrait.locator('img').evaluate(async(e)=>{await (e as HTMLImageElement).decode();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});await page.screenshot({animations:'disabled',timeout:30000,path:`${prefix}-portrait.png`});
 if(process.env.MOMENTS_BEFORE){await context.close();return;}
 const metrics:any[]=[];
 for(const name of ['landscape','portrait','tall','wide','low']){
  const post=page.locator(`[data-post-id="${name}"]`),cell=post.locator('.moment-media-cell'),img=cell.locator('img');await expect(img).toBeVisible();await expect.poll(()=>img.evaluate(e=>(e as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const b=(await cell.boundingBox())!,p=(await post.boundingBox())!;expect(b.height).toBeLessThanOrEqual(360);expect(b.x+b.width).toBeLessThanOrEqual(p.x+p.width);metrics.push({name,width:b.width,height:b.height});
  const src=await img.getAttribute('src');await cell.click();const viewer=page.getByRole('dialog',{name:'圖片檢視器'});await expect(viewer).toBeVisible();await expect(viewer.locator('img')).toHaveAttribute('src',src!);await expect(viewer.locator('img')).toHaveCSS('object-fit','contain');await expect(viewer.locator('img')).toBeVisible();await viewer.locator('img').evaluate(async(e)=>{await (e as HTMLImageElement).decode();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});await page.screenshot({animations:'disabled',timeout:30000,path:`${prefix}-${name}-original.png`});await page.keyboard.press('Escape');
 }
 await expect(page.locator('[data-post-id="broken"]').getByRole('status')).toHaveText('圖片無法載入');
 const menu=page.getByRole('button',{name:'開啟聊天導航'});await menu.click();await expect(page.getByRole('dialog',{name:'聊天導航'}).getByRole('link',{name:'朋友圈'})).toHaveAttribute('aria-current','page');await page.screenshot({animations:'disabled',timeout:30000,path:`${prefix}-drawer.png`});await page.keyboard.press('Escape');
 const colors=await page.locator('.social-page').evaluate(e=>({bg:getComputedStyle(e).backgroundColor,text:getComputedStyle(e).color}));
 await page.locator('.home-theme-toggle').click();await expect(page.locator('html')).toHaveAttribute('data-theme',theme==='light'?'dark':'light');const opposite=await page.locator('.social-page').evaluate(e=>({bg:getComputedStyle(e).backgroundColor,text:getComputedStyle(e).color}));expect(opposite).not.toEqual(colors);await page.locator('.home-theme-toggle').click();await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
 const hashes=await page.evaluate(async()=>{const {getAsset}=await import('/src/store/assets.ts');const {useMomentsStore}=await import('/src/features/moments/store.ts');const result:Record<string,string>={};for(const p of useMomentsStore.getState().posts){const id=p.media[0].assetId;const b=await getAsset(id);result[id]=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b!.arrayBuffer()))).join(',');}return result;});expect(hashes).toEqual(originals);
 writeFileSync(`${prefix}-metrics.json`,JSON.stringify({metrics,colors,errors,originalAssetsUnchanged:true},null,2));await context.close();
});
