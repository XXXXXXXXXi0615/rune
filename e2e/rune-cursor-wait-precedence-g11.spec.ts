import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { prepareInteractiveApp } from './helpers/unlock';

async function boot(page: Page, theme: string) {
  await page.addInitScript(theme => {
    if (sessionStorage.getItem('g11-seed')) return;
    sessionStorage.setItem('g11-seed','true');sessionStorage.setItem('lunartide_auth_unlocked','true');sessionStorage.setItem('lunartide_session','true');
    localStorage.setItem('lunartide_update_seen_version_v1','2026.06.15');
    localStorage.setItem('lunartide_data',JSON.stringify({state:{auth:{authEnabled:false,isUnlocked:true},theme,conversations:[],providers:[],aiRoles:{}},version:2}));
  }, theme);
  await page.goto('/stash');await prepareInteractiveApp(page);await page.getByRole('tab',{name:'指針',exact:true}).click();
}
function save(info: TestInfo, name: string, data: unknown) {
  const base=process.env.RUNE_G11_EVIDENCE;const path=base?join(base,`${info.project.name}-${name}.json`):info.outputPath(`${name}.json`);
  if(base)mkdirSync(base,{recursive:true});writeFileSync(path,JSON.stringify(data,null,2));
}
async function matrix(page: Page) {
  return page.evaluate(() => {
    document.getElementById('g11-matrix')?.remove();const root=document.createElement('section');root.id='g11-matrix';
    for(const kind of ['button','a','role-button','tab'])for(const attr of ['aria-busy','data-rune-cursor']){
      const n=document.createElement(kind==='button'?'button':kind==='a'?'a':'div');if(kind==='a')n.setAttribute('href','#g11');if(kind==='role-button')n.setAttribute('role','button');if(kind==='tab')n.setAttribute('role','tab');
      n.setAttribute(attr,attr==='aria-busy'?'true':'wait');n.textContent=kind+' '+attr;root.appendChild(n);
    }
    document.querySelector('.stash-cursor-gallery')!.appendChild(root);
    return Array.from(root.children).map(n=>({tag:n.tagName,role:n.getAttribute('role'),ariaBusy:n.getAttribute('aria-busy'),runeCursor:n.getAttribute('data-rune-cursor'),cursor:getComputedStyle(n).cursor}));
  });
}
for(const theme of ['light','dark']){
 test(`Wait matrix four interactive types x two signals ${theme}`,async({page},info)=>{
  await boot(page,theme);const before=await page.evaluate(()=>({pack:localStorage.getItem('lunartide-rune-cursor-v1'),companion:localStorage.getItem('lunartide-rune-cursor-companion-v1')}));
  const results=await matrix(page);save(info,`matrix-${theme}`,results);
  for(const row of results){expect.soft(row.cursor).toMatch(/rune-cursor-wait\.png["')\s]+24 24, wait/);}
  const decoded=await page.evaluate(async()=>{const blob=await fetch('/src/assets/rune-cursor/rune-cursor-wait.png').then(r=>r.blob());const image=await createImageBitmap(blob);const result={width:image.width,height:image.height,mime:blob.type};image.close();return result;});expect(decoded).toEqual({width:48,height:48,mime:'image/png'});
  expect(await page.evaluate(()=>({pack:localStorage.getItem('lunartide-rune-cursor-v1'),companion:localStorage.getItem('lunartide-rune-cursor-companion-v1')}))).toEqual(before);
  for(const selector of ['.cursor-gallery-capsule','.cursor-gallery-copy strong','.cursor-gallery-entry','.stash-tabs button'])await expect(page.locator(selector).first()).toHaveCSS('cursor',/rune-cursor-pointer\.png["')\s]+6 25, pointer/);
 });
 test(`native opt-out text disabled drag resize remain native with Wait ${theme}`,async({page},info)=>{
  await boot(page,theme);
  const rows=await page.evaluate(()=>{
    const fixtures=[
      ['button','native','crosshair','crosshair'],['button','drag-handle','grab','grab'],['button','drag-grabbing','grabbing','grabbing'],['button','resize-handle','ew-resize','ew-resize'],['button','companion-pet','crosshair','crosshair'],['button','rune-orb','move','move'],
      ['input','text',null,'text'],['textarea','text',null,'text'],['div','editable',null,'text'],['button','disabled',null,'not-allowed'],['div','aria-disabled',null,'not-allowed'],
    ];const root=document.createElement('section');root.id='g11-native';document.querySelector('.stash-cursor-gallery')!.appendChild(root);const results=[];
    for(const [tag,kind,native,expected]of fixtures)for(const busy of [false,true]){
      const n=document.createElement(tag!);n.textContent=String(kind);if(native)n.style.cursor=native;
      if(kind==='native')n.setAttribute('data-rune-cursor','native');else if(['drag-handle','drag-grabbing','resize-handle','companion-pet','rune-orb'].includes(kind!))n.className=kind!;
      else if(kind==='text'&&tag==='input')n.setAttribute('type','text');else if(kind==='editable')n.setAttribute('contenteditable','true');else if(kind==='disabled')n.setAttribute('disabled','');else if(kind==='aria-disabled'){n.setAttribute('role','button');n.setAttribute('aria-disabled','true');}
      if(busy)n.setAttribute('aria-busy','true');root.appendChild(n);results.push({tag,kind,busy,expected,actual:getComputedStyle(n).cursor});
    }return results;
  });save(info,`native-${theme}`,rows);for(const row of rows)expect.soft(row.actual,JSON.stringify(row)).toBe(row.expected);
 });
 test(`Companion pause restores Pointer and Wait without changing selected pack ${theme}`,async({page})=>{
  await boot(page,theme);await matrix(page);const raw=await page.evaluate(()=>localStorage.getItem('lunartide-rune-cursor-v1'));
  const toggle=page.getByRole('switch',{name:'Rune 陪伴游標'});await toggle.click();await expect(page.locator('html')).not.toHaveAttribute('data-rune-cursor-enabled');
  for(const value of await page.locator('#g11-matrix>*').evaluateAll(ns=>ns.map(n=>getComputedStyle(n).cursor)))expect(value).not.toMatch(/rune-cursor-|blob:/);
  expect(await page.evaluate(()=>localStorage.getItem('lunartide-rune-cursor-v1'))).toBe(raw);await toggle.click();
  for(const row of await matrix(page))expect(row.cursor).toContain('24 24, wait');
 });
 test(`custom three-state Wait survives reload and retains exact hotspot ${theme}`,async({page},info)=>{
  await boot(page,theme);const pack=await page.evaluate(async()=>{
    const importPath='/src/features/cursor/cursorImport.ts',storePath='/src/features/cursor/useRuneCursorStore.ts';const{validateCursorImport,saveCursorImport,revokeCursorDraft}=await import(importPath);const{useRuneCursorStore}=await import(storePath);const files:Record<string,File>={};
    for(const state of ['default','pointer','wait']){const b=await fetch(`/src/assets/rune-cursor/rune-cursor-${state}.png`).then(r=>r.blob());files[state]=new File([b],`${state}.png`,{type:'image/png'});}
    const draft=await validateCursorImport(files,{default:{hotspotX:4,hotspotY:4},pointer:{hotspotX:6,hotspotY:25},wait:{hotspotX:24,hotspotY:24}});try{const p=await saveCursorImport('G1.1 isolated Wait',draft,()=>false);useRuneCursorStore.getState().setActivePack(p.id);return p;}finally{revokeCursorDraft(draft);}
  });await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack',pack.id);
  for(const row of await matrix(page))expect(row.cursor).toMatch(/blob:.*24 24, wait/);
  await page.reload();await prepareInteractiveApp(page);await page.getByRole('tab',{name:'指針',exact:true}).click();await expect(page.locator('html')).toHaveAttribute('data-rune-cursor-pack',pack.id);
  const rows=await matrix(page);for(const row of rows)expect(row.cursor).toMatch(/blob:.*24 24, wait/);save(info,`custom-reload-${theme}`,rows);
  const result=await page.evaluate(async(id)=>{const path='/src/features/cursor/useRuneCursorStore.ts';const{useRuneCursorStore}=await import(path);const p=useRuneCursorStore.getState().installedPacks[id];const css=getComputedStyle(document.querySelector('#g11-matrix>button')!).cursor;const url=css.match(/url\(["']?([^"')]+)["']?\)/)![1];const blob=await fetch(url).then(r=>r.blob());const image=await createImageBitmap(blob);const result={metadata:p.wait,decoded:[image.width,image.height],mime:blob.type,blobPersisted:localStorage.getItem('lunartide-rune-cursor-v1')!.includes('blob:')};image.close();return result;},pack.id);
  expect(result.metadata).toMatchObject({hotspotX:24,hotspotY:24,mimeType:'image/png'});expect(result.decoded).toEqual([48,48]);expect(result.mime).toBe('image/png');expect(result.blobPersisted).toBe(false);
 });
}
test('coarse-pointer environment never enables custom Pointer or Wait',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});try{const page=await context.newPage();await boot(page,'light');await expect(page.locator('html')).not.toHaveAttribute('data-rune-cursor-enabled');for(const row of await matrix(page))expect(row.cursor).not.toMatch(/rune-cursor-|blob:/);}finally{await context.close();}
});
