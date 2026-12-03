import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { prepareInteractiveApp } from './helpers/unlock';
const stashKey='lunartide-rune-stash-v1',promptKey='lunartide_inspiration_items',themeKey='lunartide-chat-theme-v1';
const original='\n# 原文\n\n  中文 日本語\t\n\n```text\n  keep  \n```\n\n';
const assets=[{id:'ia3-kaomoji',type:'kaomoji',value:'( •ω• )',title:'月光問候',tags:['Happy'],favorite:false,createdAt:1,updatedAt:1},{id:'ia3-color',type:'color',value:'#5B717C',title:'月霧藍',tags:[],favorite:false,createdAt:1,updatedAt:1}];
const disclosure=(page:Page)=>page.getByRole('button',{name:'素材與工具',exact:true});
const category=(p:Page,name:string)=>p.getByRole('navigation',{name:'素材與工具'}).getByRole('button',{name,exact:true});
async function revealTools(page:Page){
 const trigger=disclosure(page);
 if(await trigger.getAttribute('aria-expanded')==='false')await trigger.click();
 await expect(trigger).toHaveAttribute('aria-expanded','true');
}
async function boot(page:Page,theme='light',path='/settings',reveal=true){
  await page.addInitScript(({assets,original,theme,stashKey,promptKey})=>{
    if(sessionStorage.getItem('ia3-fixture'))return;
    sessionStorage.setItem('ia3-fixture','1');sessionStorage.setItem('lunartide_auth_unlocked','true');sessionStorage.setItem('lunartide_session','true');
    localStorage.setItem('lunartide_update_seen_version_v1','2026.06.15');
    localStorage.setItem('lunartide_data',JSON.stringify({state:{auth:{authEnabled:false},theme,language:'zh-TW',profile:{displayName:'IA3 QA'},partner:{name:'Rune'},providers:[],conversations:[],messages:[],memoryEntries:[],activityLogs:[],subscriptions:[],agentTools:[]},version:2}));
    localStorage.setItem(stashKey,JSON.stringify({state:{items:assets},version:1}));
    localStorage.setItem(promptKey,JSON.stringify([{id:'ia3-prompt',type:'prompt',title:'交接原文',content:original,tags:['keep'],pinned:true,createdAt:'2026-01-01',updatedAt:'2026-01-01'},{id:'ia3-unknown',type:'prompt',title:'舊分類',content:'legacy',tags:[],pinned:false,promptCategory:'unknown',createdAt:'2026-01-01',updatedAt:'2026-01-01'}]));
  },{assets,original,theme,stashKey,promptKey});
  await page.route('**://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
  await page.route('**://fonts.gstatic.com/**',r=>r.fulfill({status:200,contentType:'font/woff2',body:''}));
  await page.goto(path);await prepareInteractiveApp(page);
  if(reveal&&path.startsWith('/settings'))await revealTools(page);
}
// Compatibility-only coverage: these categories no longer have public Hub buttons.
async function openCompatibilityCategory(p:Page,category:'cursor'|'theme'){
 await expect(p.getByRole('navigation',{name:'素材與工具'})).toBeVisible();
 await p.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 await p.evaluate(category=>{history.pushState({...history.state,idx:(history.state?.idx??0)+1,key:crypto.randomUUID(),usr:{...history.state?.usr,stashHubView:{section:'library',category}}},'');dispatchEvent(new PopStateEvent('popstate',{state:history.state}));},category);
 await expect(p.locator('.stash-domain')).toHaveAttribute('data-stash-domain',category);
}
async function editPrompt(p:Page){await category(p,'Prompt').click();await p.getByRole('button',{name:'開啟 Prompt：交接原文',exact:true}).click();await p.locator('.prompt-detail').getByRole('button',{name:'编辑',exact:true}).click();await p.locator('#prompt-content').fill('尚未保存 IA3');}
async function raw(p:Page){return p.evaluate(({stashKey,promptKey,themeKey})=>Object.fromEntries([stashKey,promptKey,themeKey].map(k=>[k,localStorage.getItem(k)])),{stashKey,promptKey,themeKey});}
test('baseline screenshot with synthetic data',async({page},info)=>{await boot(page);await page.screenshot({path:info.outputPath('stash-library.png'),fullPage:true});});
test('gate: quick navigation no longer lists Stash, and Settings contains its single group',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await boot(page,'dark','/settings',false);
 await page.getByTestId('route-status-island').click();
 const launcher=page.getByRole('dialog',{name:'Rune 快捷工具'});
 await expect(launcher).toBeVisible();
 await expect(launcher.getByRole('button',{name:'打開素材庫',exact:true})).toHaveCount(0);
 await expect(launcher.getByRole('button',{name:'打開Chat',exact:true})).toBeVisible();
 await launcher.getByRole('button',{name:'打開設定',exact:true}).click();
 await expect(launcher).toHaveCount(0);
 await expect(page).toHaveURL(/\/settings$/);
 await expect(disclosure(page)).toHaveCount(1);
 await expect(disclosure(page)).toHaveAttribute('aria-expanded','false');
});
test('gate: retired standalone links land at the Settings group without a back loop',async({page})=>{
 await boot(page,'light','/stash?origin=bookmark',false);
 await expect(page).toHaveURL(/\/settings\?origin=bookmark#stash-tools$/);
 await expect(disclosure(page)).toHaveAttribute('aria-expanded','true');
 await expect(disclosure(page)).toBeFocused();
 await expect(page.getByRole('heading',{name:'Rune Stash',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'返回',exact:true}).click();
 await expect(page).toHaveURL(/\/$/);
 for(const path of ['/moonread','/reading/old']){
  await page.goto(path);await prepareInteractiveApp(page);
  await expect(page).toHaveURL(/\/settings#stash-tools$/);
  await expect(disclosure(page)).toHaveAttribute('aria-expanded','true');
 }
});
test('gate: five entries share one page, with original editors retaining focus return',async({page})=>{
 await boot(page);await expect(category(page,'顏文字')).toBeVisible();await expect(page.locator('.stash-domain')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'新增顏文字',exact:true})).toHaveCount(0);const cursor=page.getByRole('button',{name:'指針模擬器',exact:true});await cursor.click();await expect(page.locator('.cursor-studio')).toHaveCount(1);await page.getByRole('button',{name:'關閉指針模擬器',exact:true}).click();await expect(cursor).toBeFocused();
 const chat=page.getByRole('button',{name:'聊天外觀工作台',exact:true});await chat.click();await expect(page.getByRole('dialog',{name:'聊天外觀編輯器',exact:true})).toHaveCount(1);await page.keyboard.press('Escape');await expect(chat).toBeFocused();
 const frame=page.getByRole('navigation',{name:'素材與工具'}).locator('[data-stash-tool="avatar-frame"]');await frame.click();await expect(page.getByRole('dialog',{name:'頭像框工作台'})).toBeVisible();await page.keyboard.press('Escape');await expect(frame).toBeFocused();
 for(const name of ['顏文字','Prompt']){await category(page,name).click();await expect(page.locator('.stash-domain-heading')).toHaveText(name);await page.getByRole('button',{name:'返回素材與工具',exact:true}).click();await expect(category(page,name)).toBeFocused();}
});
test('gate: dirty Prompt return cancel/confirm preserves canonical content',async({page})=>{
 await boot(page);const before=await raw(page);await editPrompt(page);
 // Parent integration seam: the editor correctly blocks pointer access to background navigation.
 // Dispatch specifically tests the parent's requestLeave wiring, not physical pointer accessibility.
 const target=page.getByRole('button',{name:'返回素材與工具',exact:true});
 await target.evaluate((n:HTMLButtonElement)=>n.click());const warning=page.getByRole('alertdialog',{name:'尚未保存变更'});await expect(warning).toBeVisible();await warning.getByRole('button',{name:'继续编辑'}).click();await expect(page.locator('#prompt-content')).toHaveValue('尚未保存 IA3');await target.evaluate((n:HTMLButtonElement)=>n.click());await warning.getByRole('button',{name:'舍弃',exact:true}).click();await expect(page.locator('#prompt-content')).toHaveCount(0);expect((await raw(page))[promptKey]).toBe(before[promptKey]);
});
test('gate: legacy URL and color return workspace retain existing semantics',async({page})=>{
 await boot(page,'light','/chat/theme-studio');await expect(page).toHaveURL(/\/settings\?studio=chat#stash-tools$/);
 const studio=page.getByRole('dialog',{name:'聊天外觀編輯器',exact:true});
 await expect(studio).toBeVisible();await page.keyboard.press('Escape');
 await expect(studio).toHaveCount(0);await expect(page).toHaveURL(/\/settings#stash-tools$/);
 await page.evaluate(()=>history.replaceState({...history.state,usr:{stashContext:{filter:'color',workspaceTab:'library',scrollY:0}}},'','/stash'));await page.reload();await prepareInteractiveApp(page);await expect(page.getByRole('status')).toContainText('色彩相容工作區');await expect(page.getByRole('tab',{name:'所有顏色'})).toBeVisible();
});
test('gate: pure navigation adds no business writes, no new keys or canonical normalization',async({page},info)=>{
 await boot(page);const before=await raw(page);const keys=await page.evaluate(()=>Object.keys(localStorage).sort());await page.evaluate(()=>{const w=window as unknown as {__ia3Writes:string[]};w.__ia3Writes=[];for(const k of ['add','put','delete','clear'] as const){const original=IDBObjectStore.prototype[k];Object.defineProperty(IDBObjectStore.prototype,k,{configurable:true,value:function(...args:unknown[]){w.__ia3Writes.push(`IDB.${k}`);return Reflect.apply(original,this,args);}});}const old=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){w.__ia3Writes.push(k);return old.call(this,k,v);};});
 await disclosure(page).click();await revealTools(page);
 for(const name of ['Prompt','顏文字']){await category(page,name).click();await page.getByRole('button',{name:'返回素材與工具',exact:true}).click();}expect(await raw(page)).toEqual(before);expect(await page.evaluate(()=>Object.keys(localStorage).sort())).toEqual(keys);
 const writes=await page.evaluate(()=>(window as unknown as {__ia3Writes:string[]}).__ia3Writes);expect(writes.filter(k=>[stashKey,promptKey,themeKey].includes(k)||k.startsWith('IDB.'))).toEqual([]);await info.attach('navigation-write-keys',{body:JSON.stringify(writes),contentType:'application/json'});
 await page.reload();await prepareInteractiveApp(page);expect((await raw(page))[promptKey]).toBe(before[promptKey]);
});
for(const width of [320,360,375,390,430,1440])for(const scale of [.85,1,1.25])for(const theme of ['light','dark'])test(`matrix ${width} ${scale} ${theme}: complex wallpaper, focus and dock`,async({page,browserName},info)=>{
 await page.setViewportSize({width,height:900});await boot(page,theme);
 await page.evaluate(({scale})=>{document.documentElement.style.fontSize=`${16*scale}px`;const main=document.querySelector<HTMLElement>('.app-main')!;main.style.background='repeating-linear-gradient(35deg,#d8efff 0px 7px,#243850 7px 14px,#8e78aa 14px 20px)';},{scale});
 await page.emulateMedia({reducedMotion:'reduce'});
 const rows=await page.locator('.stash-tabs .settings-inset-row').evaluateAll(buttons=>buttons.map(button=>{
  const {top,bottom,left,width}=button.getBoundingClientRect();
  const style=getComputedStyle(button);
  const firstInSection=!button.previousElementSibling?.classList.contains('settings-inset-row');
  return {top,bottom,left,width,background:style.backgroundColor,divider:style.borderBlockStartWidth,firstInSection};
 }));
 expect(rows).toHaveLength(5);
 const nav=await page.getByRole('navigation',{name:'素材與工具'}).boundingBox();
 for(const [index,row] of rows.entries()){
  expect(row.left).toBeCloseTo(nav!.x);
  expect(row.width).toBeCloseTo(nav!.width);
  expect(row.background).toBe('rgba(0, 0, 0, 0)');
  expect(row.divider).toBe(row.firstInSection?'0px':'1px');
  if(index>0)expect(row.top).toBeGreaterThanOrEqual(rows[index-1].bottom-.5);
 }
 const frame=await page.locator('.stash-hub-index .rune-glass-surface').evaluate(element=>{
  const style=getComputedStyle(element);
  return {tint:style.backgroundColor,border:style.borderTopWidth,shadow:style.boxShadow,filter:style.backdropFilter};
 });
 expect(frame.tint).toMatch(/^rgba\(/);expect(frame.border).toBe('1px');expect(frame.shadow).not.toBe('none');expect(frame.filter).toContain('blur(');
 const inspect=async()=>page.evaluate(()=>({doc:document.documentElement.scrollWidth-innerWidth,frame:document.querySelector('#app')!.scrollWidth-document.querySelector('#app')!.clientWidth,targets:[...document.querySelectorAll<HTMLElement>('.settings-acc-trigger,.stash-tabs .settings-inset-row,.stash-hub-return')].filter(n=>n.getClientRects().length).map(n=>({w:n.getBoundingClientRect().width,h:n.getBoundingClientRect().height}))}));
 const metrics=await inspect();expect(metrics.doc).toBeLessThanOrEqual(0);expect(metrics.frame).toBeLessThanOrEqual(0);
 for(const target of metrics.targets){expect(target.w).toBeGreaterThanOrEqual(44);expect(target.h).toBeGreaterThanOrEqual(44);}
 const lastEntry=page.getByRole('navigation',{name:'素材與工具'}).locator('[data-stash-tool="avatar-frame"]');
 await lastEntry.evaluate(n=>n.scrollIntoView({block:'center'}));
 const geometry=await lastEntry.evaluate(n=>{const r=n.getBoundingClientRect();const dock=document.querySelector('.mobile-tab-bar')?.getBoundingClientRect();return {bottom:r.bottom,limit:dock&&dock.height>0?dock.top:innerHeight};});expect(geometry.bottom).toBeLessThanOrEqual(geometry.limit+1);
 if(scale===1&&(width===390||width===1440))await page.screenshot({path:info.outputPath(`hub-${width}-${theme}-complex.png`),fullPage:true});
 const chatEntry=category(page,'聊天外觀工作台');
 await category(page,'指針模擬器').focus();await page.keyboard.press(browserName==='webkit'?'Alt+Tab':'Tab');await expect(chatEntry).toBeFocused();
 await expect.poll(()=>chatEntry.evaluate(n=>getComputedStyle(n).outlineStyle)).not.toBe('none');
 for(const domain of ['顏文字','Prompt']){
  await category(page,domain).click();await expect(page.locator('.stash-domain-heading')).toHaveText(domain);const m=await inspect();expect(m.doc).toBeLessThanOrEqual(0);expect(m.frame).toBeLessThanOrEqual(0);
  const returnButton=page.getByRole('button',{name:'返回素材與工具',exact:true});await returnButton.scrollIntoViewIfNeeded();await expect(returnButton).toBeInViewport();
  if(scale===1&&(width===390||width===1440))await page.screenshot({path:info.outputPath(`內容-${domain}-${width}-${theme}.png`),fullPage:true});
  await returnButton.click();await expect(category(page,domain)).toBeFocused();await expect(page.locator('.stash-domain')).toHaveCount(0);
 }
 await expect(page.getByRole('heading',{name:'設定',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Rune Stash',exact:true})).toHaveCount(0);

});

test('press and release respond without triggering a cancelled pointer press',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await boot(page);
 const row=category(page,'Prompt');
 // Measure the press target once the shared accordion has stopped moving.
 const panel=page.locator('#settings-acc-panel-stash-tools');
 await panel.evaluate(async element=>{
  await Promise.all(element.getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>{})));
 });
 await row.hover();
 const geometry=await row.boundingBox();
 const point={x:geometry!.x+geometry!.width-20,y:geometry!.y+geometry!.height/2};
 await page.mouse.move(point.x,point.y);
 await expect(row).not.toHaveCSS('background-color','rgba(0, 0, 0, 0)');
 await page.mouse.down();
 await expect(row).toHaveCSS('transform','matrix(0.985, 0, 0, 0.985, 0, 1)');
 await expect(page.locator('.stash-domain')).toHaveCount(0);
 await page.mouse.move(3,point.y);await page.mouse.up();
 await expect(row).toHaveCSS('transform','none');
 await expect(page.locator('.stash-domain')).toHaveCount(0);
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.mouse.move(point.x,point.y);await page.mouse.down();
 await expect(row).toHaveCSS('transition-duration','0s');
 await expect(row).toHaveCSS('transform','none');
 await expect(row).not.toHaveCSS('background-color','rgba(0, 0, 0, 0)');
 await page.mouse.up();
 await expect(page.locator('.stash-domain-heading')).toHaveText('Prompt');
});

test.describe('touch navigation',()=>{
 test.use({hasTouch:true,viewport:{width:360,height:780}});
 test('all rows activate once at 200% text size',async({page})=>{
  await boot(page,'light','/settings',false);
  await expect(disclosure(page)).toHaveAttribute('aria-expanded','false');
  await disclosure(page).tap();
  await expect(disclosure(page)).toHaveAttribute('aria-expanded','true');
  const lastRow=page.getByRole('navigation',{name:'素材與工具'}).locator('[data-stash-tool="avatar-frame"]');
  const label=lastRow.locator('strong');
  const originalSize=await label.evaluate(n=>parseFloat(getComputedStyle(n).fontSize));
  await page.evaluate(()=>document.documentElement.style.setProperty('--font-scale','2'));
  await expect(label).toHaveCSS('font-size',`${originalSize*2}px`);
  const historyIndex=()=>page.evaluate(()=>history.state.idx);
  for(const name of ['顏文字','Prompt']){
   const before=await historyIndex();
   await category(page,name).tap({position:{x:270,y:24}});
   await expect(page.locator('.stash-domain-heading')).toHaveText(name);
   expect(await historyIndex()).toBe(before+1);
   await page.getByRole('button',{name:'返回素材與工具',exact:true}).tap();
  }
  await category(page,'指針模擬器').tap({position:{x:270,y:24}});
  await expect(page.locator('.cursor-studio')).toHaveCount(1);
  await page.getByRole('button',{name:'關閉指針模擬器',exact:true}).tap();
  await expect(page.locator('.cursor-studio')).toHaveCount(0);
  await category(page,'聊天外觀工作台').tap({position:{x:270,y:24}});
  const editor=page.getByRole('dialog',{name:'聊天外觀編輯器',exact:true});
  await expect(editor).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await lastRow.tap({position:{x:270,y:24}});
  const frame=page.getByRole('dialog',{name:'頭像框工作台'});
  await expect(frame).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(frame).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings$/);
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
 });
});
test('browser Back protects a real dirty Prompt and preserves canonical data',async({page})=>{
 await boot(page);await editPrompt(page);
 await page.goBack();const warning=page.getByRole('alertdialog',{name:'尚未保存变更'});
 await expect(warning).toBeVisible();await warning.getByRole('button',{name:'继续编辑'}).click();
 await expect(page.locator('#prompt-content')).toHaveValue('尚未保存 IA3');
 await page.goBack();await warning.getByRole('button',{name:'舍弃',exact:true}).click();
 await expect(page.locator('.stash-domain')).toHaveCount(0);
 await expect(page).toHaveURL(/\/settings$/);expect(JSON.parse((await raw(page))[promptKey]!)[0].content).toBe(original);
});
test('kaomoji favorite, search, edit and exact copy retain the original owner',async({page})=>{
 await page.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(text:string)=>{(window as unknown as {__ia3Copied:string}).__ia3Copied=text;}}});});await boot(page);await category(page,'顏文字').click();
 await page.locator('.stash-search input').fill('月光');await expect(page.locator('[data-stash-id="ia3-kaomoji"]')).toBeVisible();await page.locator('[data-stash-id="ia3-kaomoji"]').click();expect(await page.evaluate(()=>(window as unknown as {__ia3Copied:string}).__ia3Copied)).toBe('( •ω• )');
 await page.locator('[data-stash-id="ia3-kaomoji"] .stash-overflow-trigger').click();await page.getByRole('menuitem',{name:'加入收藏',exact:true}).click();expect(JSON.parse((await raw(page))[stashKey]!).state.items[0].favorite).toBe(true);
 // On desktop the row actions only receive pointer events while the card is hovered or focused.
 await page.locator('[data-stash-id="ia3-kaomoji"]').hover();
 await page.locator('[data-stash-id="ia3-kaomoji"] .stash-overflow-trigger').click();await page.getByRole('menuitem',{name:'編輯',exact:true}).click();const editor=page.getByRole('dialog',{name:'編輯素材',exact:true});await editor.getByLabel('內容',{exact:true}).fill('( •ᴗ• )');await editor.getByRole('button',{name:'儲存',exact:true}).click();expect(JSON.parse((await raw(page))[stashKey]!).state.items[0].value).toBe('( •ᴗ• )');
});

test('IA3.1 Hub contains only navigation; Back/Forward, query, focus and category scroll',async({page})=>{
 await page.setViewportSize({width:390,height:600});await boot(page,'light','/settings?origin=ia31#library');
 await expect(page.locator('.stash-domain,.stash-search,.stash-kaomoji-filters,.cursor-gallery,.prompt-library,.stash-theme-panel')).toHaveCount(0);
 await page.locator('#settings-acc-panel-stash-tools').evaluate(panel=>Promise.allSettled(panel.getAnimations().map(animation=>animation.finished)));
 await category(page,'Prompt').evaluate(n=>n.scrollIntoView({block:'center'}));
 const scroll=await page.locator('.settings-grid-scroll').evaluate(n=>n.scrollTop);
 expect(scroll).toBeGreaterThan(0);
 await expect(category(page,'Prompt')).toBeInViewport({ratio:1});
 await category(page,'Prompt').click();await expect(page.locator('.stash-domain')).toHaveAttribute('data-stash-domain','prompt');await expect(page.locator('.stash-domain-heading')).toBeFocused();await expect(page).toHaveURL(/origin=ia31#library$/);
 await page.goBack();await expect(category(page,'Prompt')).toBeFocused();await expect(page.locator('.stash-domain')).toHaveCount(0);await expect.poll(()=>page.locator('.settings-grid-scroll').evaluate(n=>n.scrollTop)).toBe(scroll);
 await page.goForward();await expect(page.locator('.stash-domain')).toHaveAttribute('data-stash-domain','prompt');
 await page.getByRole('button',{name:'返回素材與工具',exact:true}).click();await openCompatibilityCategory(page,'theme');await expect(page.locator('.stash-theme-panel')).toBeVisible();await page.getByRole('button',{name:'返回素材與工具',exact:true}).click();await expect(page.locator('.stash-theme-panel')).toHaveCount(0);
});

test('IA3.1 content scroll survives native Back and Forward',async({page})=>{
 await page.setViewportSize({width:390,height:500});await boot(page);await category(page,'顏文字').click();await expect(page.locator('.stash-domain-heading')).toBeFocused();
 const scroller=page.locator('.settings-grid-scroll');await scroller.evaluate(n=>n.scrollTop=n.scrollHeight);const top=await scroller.evaluate(n=>n.scrollTop);expect(top).toBeGreaterThan(0);await page.waitForFunction(top=>document.querySelector('.settings-grid-scroll')!.scrollTop===top,top);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 await page.goBack();await expect(category(page,'顏文字')).toBeVisible();await page.goForward();await expect(page.locator('.stash-domain')).toHaveAttribute('data-stash-domain','kaomoji');await expect.poll(()=>scroller.evaluate(n=>n.scrollTop)).toBe(top);
});
test('IA3.1 Chat Theme still applies immediately and saves through its original owner',async({page})=>{
 await boot(page);await page.getByRole('button',{name:'聊天外觀工作台',exact:true}).click();const dialog=page.getByRole('dialog',{name:'聊天外觀編輯器',exact:true});const before=await raw(page);
 await dialog.getByRole('button',{name:'已存主題',exact:true}).click();await dialog.locator('.cts-preset-card').last().click();await expect.poll(async()=>(await raw(page))[themeKey]).not.toBe(before[themeKey]);
 page.once('dialog',d=>d.accept('IA31 合成主題'));await dialog.getByRole('button',{name:'儲存目前主題',exact:true}).click();await expect(dialog.getByRole('article').getByText('IA31 合成主題',{exact:true})).toBeVisible();
 const saved=(await raw(page))[themeKey];await page.keyboard.press('Escape');await page.getByRole('button',{name:'聊天外觀工作台',exact:true}).click();expect((await raw(page))[themeKey]).toBe(saved);
});
test('IA3.1 legacy palette seed and mapping remain draft until explicit apply',async({page})=>{
 await boot(page);const before=(await raw(page))[themeKey];await page.evaluate(()=>history.replaceState({...history.state,usr:{unrelated:'keep',returnTo:'/stash',chatThemeDraftSeed:{source:'rune-stash',colors:['#5B717C','#ABCDEF']},openPaletteMapping:true,stashContext:{filter:'color',workspaceTab:'palettes',scrollY:0}}},'','/stash?studio=chat'));await page.reload();await prepareInteractiveApp(page);
 const dialog=page.getByRole('dialog',{name:'聊天外觀編輯器',exact:true});await expect(dialog.locator('.cts-provenance')).toContainText('來自 Rune Stash');await expect(page.getByRole('dialog',{name:'配色對應',exact:true})).toBeVisible();expect((await raw(page))[themeKey]).toBe(before);
 await page.getByRole('dialog',{name:'配色對應',exact:true}).getByRole('button',{name:'取消',exact:true}).click();await page.getByRole('button',{name:'關閉',exact:true}).click();await expect(page.locator('.stash-domain')).toHaveAttribute('data-stash-domain','color');await expect(page.locator('.stash-domain-heading')).toBeFocused();expect(await page.evaluate(()=>history.state.usr.unrelated)).toBe('keep');
});

test('IA3.1 original Cursor detail apply, Companion and library editor remain independent',async({page})=>{
 await boot(page);await openCompatibilityCategory(page,'cursor');const companion=page.getByRole('switch',{name:'Rune 陪伴游標',exact:true});await companion.click();await expect(companion).toHaveAttribute('aria-checked','true');
 await page.locator('.cursor-gallery-capsule[data-pack-id="builtin:rune-default"]').click();await page.getByRole('button',{name:'套用方案',exact:true}).click();await expect(companion).toHaveAttribute('aria-checked','false');
 const open=page.getByRole('button',{name:'開啟指針模擬器',exact:true});await open.click();await expect(page.locator('.cursor-studio')).toHaveCount(1);await page.getByRole('button',{name:'關閉指針模擬器',exact:true}).click();await expect(open).toBeFocused();await page.getByRole('button',{name:'返回素材與工具',exact:true}).click();await page.getByRole('button',{name:'指針模擬器',exact:true}).click();await expect(page.locator('.cursor-studio')).toHaveCount(1);
});
test('IA3.1 image bubble assets remain draft until explicit save and survive reopen',async({page})=>{
 await boot(page);const open=page.getByRole('button',{name:'聊天外觀工作台',exact:true});await open.click();const studio=page.getByRole('dialog',{name:'聊天外觀編輯器',exact:true});await studio.getByRole('button',{name:'氣泡外觀',exact:true}).click();const before=(await raw(page))[themeKey];await studio.getByRole('button',{name:'圖片外觀',exact:true}).click();
 const image=readFileSync('public/branding/rune/rune-logo-neutral.png');await studio.getByLabel('選擇我的氣泡圖片',{exact:true}).setInputFiles({name:'ia31-self.png',mimeType:'image/png',buffer:image});await studio.getByLabel('選擇Rune 的氣泡圖片',{exact:true}).setInputFiles({name:'ia31-rune.png',mimeType:'image/png',buffer:image});await expect(studio.getByText(/PNG · \d+ × \d+/)).toHaveCount(2);expect((await raw(page))[themeKey]).toBe(before);
 await studio.getByRole('button',{name:'儲存',exact:true}).click();await expect(studio.getByText('已儲存氣泡外觀。',{exact:true})).toBeVisible();const saved=(await raw(page))[themeKey];expect(saved).not.toBe(before);await page.getByRole('button',{name:'關閉',exact:true}).click();await open.click();await studio.getByRole('button',{name:'氣泡外觀',exact:true}).click();await expect(studio.getByText(/PNG · \d+ × \d+/)).toHaveCount(2);expect((await raw(page))[themeKey]).toBe(saved);
});

test('tool rows keep editor names, keyboard activation and focus return',async({page},info)=>{
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:900});await boot(page);
  const buttons=page.locator('[data-stash-tool]');
  await expect(buttons).toHaveText(['指針模擬器','聊天外觀工作台',/頭像框工作台/]);
  await expect(buttons.locator('[aria-hidden="true"] svg')).toHaveCount(6);
  for(const [label,dialogName] of [['指針模擬器','指針模擬器'],['聊天外觀工作台','聊天外觀編輯器'],['頭像框工作台','頭像框工作台']]){
   const button=label==='頭像框工作台'?page.getByRole('navigation',{name:'素材與工具'}).locator('[data-stash-tool="avatar-frame"]'):category(page,label);
   const dialog=page.getByRole('dialog',{name:dialogName,exact:true});
   await expect(button).toBeVisible();
   const box=await button.boundingBox();
   expect(box!.height).toBeGreaterThanOrEqual(44);expect(box!.height).toBeLessThanOrEqual(96);
   await button.focus();await expect(button).toBeFocused();await page.keyboard.press('Enter');
   await expect(dialog).toBeVisible();
   if(label==='指針模擬器')await dialog.getByRole('button',{name:'關閉指針模擬器',exact:true}).click();
   else await page.keyboard.press('Escape');
   await expect(dialog).toHaveCount(0);
   // The parent restores focus on the next frame after the existing overlay closes.
   await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
   await expect(button).toBeFocused();
  }
  await page.screenshot({path:info.outputPath(`tool-rows-${width}.png`),fullPage:true});
 }
});

test('Use: hub has no redundant return while content retains its back action',async({page})=>{
 await boot(page);await expect(page.getByRole('button',{name:'返回素材與工具',exact:true})).toHaveCount(0);await openCompatibilityCategory(page,'cursor');await expect(page.getByRole('button',{name:'返回素材與工具',exact:true})).toBeVisible();
});
test('Use: cursor saves current PNG and hotspot through existing owners, selects once and survives reload',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await boot(page);await page.getByRole('button',{name:'指針模擬器',exact:true}).click();await expect(page.getByRole('button',{name:'套用一般指針',exact:true})).toBeEnabled();
 await page.getByLabel('旋轉',{exact:true}).press('ArrowRight');await page.getByLabel('點擊位置 X',{exact:true}).fill('9');await page.getByLabel('點擊位置 Y',{exact:true}).fill('7');
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));const pixels=await page.locator('canvas[aria-label="指針合成預覽"]').evaluate((n:HTMLCanvasElement)=>Array.from(n.getContext('2d')!.getImageData(0,0,n.width,n.height).data));const before=await raw(page);await page.getByRole('button',{name:'套用一般指針',exact:true}).click();await expect(page.locator('.cursor-studio')).toHaveCount(0);
 const state=await page.evaluate(async()=>{const path='/src/features/cursor/useRuneCursorStore.ts';const {useRuneCursorStore}=await import(path);const assets='/src/store/assets.ts';const {getAsset}=await import(assets);const s=useRuneCursorStore.getState();const p=s.installedPacks[s.activePackId];const blob=await getAsset(p.default.assetId);return {id:p.id,count:Object.keys(s.installedPacks).length,x:p.default.hotspotX,y:p.default.hotspotY,pointer:p.pointer,wait:p.wait,pixels:await (async()=>{const image=await createImageBitmap(blob!);const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d')!;ctx.drawImage(image,0,0);image.close();return Array.from(ctx.getImageData(0,0,c.width,c.height).data);})()};});
 expect(state).toMatchObject({count:1,x:9,y:7,pixels});expect(state.pointer).toBeUndefined();expect(state.wait).toBeUndefined();expect(await raw(page)).toEqual(before);await page.reload();await prepareInteractiveApp(page);await openCompatibilityCategory(page,'cursor');await expect(page.locator(`.cursor-gallery-capsule[data-pack-id="${state.id}"]`)).toHaveAttribute('data-selected','true');await expect.poll(()=>page.evaluate(()=>document.documentElement.style.getPropertyValue('--rune-cursor-default'))).toContain('9 7');
});
test('Use: failed Cursor asset write never reports selection success',async({page})=>{
 await boot(page);await page.getByRole('button',{name:'指針模擬器',exact:true}).click();await expect(page.getByRole('button',{name:'套用一般指針',exact:true})).toBeEnabled();await page.evaluate(()=>{IDBObjectStore.prototype.add=function(){throw new DOMException('Synthetic quota','QuotaExceededError');};});await page.getByRole('button',{name:'套用一般指針',exact:true}).click();await expect(page.getByRole('status',{name:'編輯器狀態'})).toContainText('Synthetic quota');await expect(page.locator('.cursor-studio')).toHaveCount(1);expect(await page.evaluate(()=>{const w=window as unknown as {__runeCursorStore:{getState:()=>{installedPacks:object}}};return Object.keys(w.__runeCursorStore.getState().installedPacks).length;})).toBe(0);
});
test('Use: Chat footer confirms instant theme and validates/saves image drafts before closing',async({page},info)=>{
 await page.setViewportSize({width:390,height:844});await boot(page);const open=page.getByRole('button',{name:'聊天外觀工作台',exact:true});await open.click();const dialog=page.getByRole('dialog',{name:'聊天外觀編輯器',exact:true});const use=dialog.locator('.cts-use-footer').getByRole('button',{name:'使用',exact:true});await expect(use).toBeInViewport();await use.click();await expect(dialog).toHaveCount(0);await expect(open).toBeFocused();
 await open.click();await dialog.getByRole('button',{name:'氣泡外觀',exact:true}).click();const before=(await raw(page))[themeKey];await dialog.getByRole('button',{name:'圖片外觀',exact:true}).click();await use.click();await expect(dialog).toBeVisible();await expect(dialog.getByText('請選擇「我的氣泡」圖片。',{exact:true})).toBeVisible();expect((await raw(page))[themeKey]).toBe(before);
 const image=readFileSync('public/branding/rune/rune-logo-neutral.png');for(const label of ['選擇我的氣泡圖片','選擇Rune 的氣泡圖片'])await dialog.getByLabel(label,{exact:true}).setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:image});await expect(dialog.getByText(/PNG · \d+ × \d+/)).toHaveCount(2);await dialog.getByRole('button',{name:'對方的氣泡',exact:true}).click();await use.click();await expect(dialog).toHaveCount(0);const saved=(await raw(page))[themeKey];expect(JSON.parse(saved!).state.currentTheme.bubbleSkin.mode).toBe('image');await open.click();await dialog.getByRole('button',{name:'氣泡外觀',exact:true}).click();await expect(dialog.getByText(/PNG · \d+ × \d+/)).toHaveCount(2);await page.screenshot({path:info.outputPath('chat-use-mobile.png'),fullPage:true});
});

test('Stash starts collapsed, and keyboard can reveal and hide the integrated entries',async({page,browserName})=>{
 await boot(page,'light','/settings',false);
 const trigger=disclosure(page);
 const nav=page.getByRole('navigation',{name:'素材與工具'});
 const panel=page.locator('#settings-acc-panel-stash-tools');
 const groups=await page.locator('.settings-acc-groups [data-settings-accordion-group]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-settings-accordion-group')));
 expect(groups).toEqual(['appearance','chat','data','advanced','stash-tools']);
 await expect(trigger).toHaveAttribute('aria-expanded','false');
 await expect(panel).toHaveAttribute('inert','');
 await expect(panel).toBeHidden();
 const index=await page.evaluate(()=>history.state.idx);
 await trigger.focus();
 await trigger.press('Enter');
 await expect(trigger).toHaveAttribute('aria-expanded','true');
 await expect(panel).not.toHaveAttribute('inert','');
 await expect(nav.getByRole('button')).toHaveText(['顏文字','Prompt','指針模擬器','聊天外觀工作台',/頭像框工作台/]);
 await page.keyboard.press(browserName==='webkit'?'Alt+Tab':'Tab');
 await expect(category(page,'顏文字')).toBeFocused();
 await trigger.focus();
 await trigger.press('Space');
 await expect(trigger).toHaveAttribute('aria-expanded','false');
 await expect(panel).toBeHidden();
 await expect(trigger).toBeFocused();
 await page.getByTestId('settings-acc-trigger-advanced').click();
 await expect(page.getByTestId('settings-acc-trigger-advanced')).toHaveAttribute('aria-expanded','true');
 await trigger.click();
 await expect(page.getByTestId('settings-acc-trigger-advanced')).toHaveAttribute('aria-expanded','false');
 await page.keyboard.press('Escape');
 await expect(trigger).toHaveAttribute('aria-expanded','false');
 await expect(trigger).toBeFocused();
 expect(await page.evaluate(()=>history.state.idx)).toBe(index);
 await expect(page.getByRole('heading',{name:'設定',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Rune Stash',exact:true})).toHaveCount(0);
 await expect(page.getByRole('tablist',{name:'Stash 主入口'})).toHaveCount(0);
 await page.evaluate(() => history.replaceState({
  ...history.state, usr: { stashHubView: { section: 'workshop', category: null } },
 }, ''));
 await page.reload();
 await prepareInteractiveApp(page);
 await expect(trigger).toHaveAttribute('aria-expanded','false');
 await revealTools(page);
 await category(page,'Prompt').click();
 await expect(page.locator('.stash-domain-heading')).toHaveText('Prompt');
 await page.reload();
 await prepareInteractiveApp(page);
 await page.getByRole('button',{name:'返回素材與工具',exact:true}).click();
 await expect(trigger).toHaveAttribute('aria-expanded','false');
 await expect(trigger).toBeFocused();
});
