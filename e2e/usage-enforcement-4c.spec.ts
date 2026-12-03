import { expect, type Page } from '@playwright/test';
import { test } from './helpers/headerClosure';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
async function boot(page:Page,path='/stash') {
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://127.0.0.1:47832/events',r=>r.fulfill({contentType:'text/event-stream',headers:{'Access-Control-Allow-Origin':'http://127.0.0.1:5173'},body:': no telemetry\n\n'}));
  await unlockWithDefaults(page);await page.addInitScript(()=>{Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>true});(window as any).__rejections=[];window.addEventListener('unhandledrejection',e=>(window as any).__rejections.push(String(e.reason)));});
  await page.clock.install({time:new Date(2026,9,6,12)});await page.goto(path);await prepareInteractiveApp(page);
  await page.evaluate(async()=>{(window as any).__usage=(await import((await(await fetch('/src/hooks/useUsageTracker.ts')).text()).match(/from "([^"]*\/src\/store\/useUsageStore\.ts[^"]*)"/)![1])).useUsageStore;});
  await expect.poll(()=>page.evaluate(()=>(window as any).__usage.getState().isTracking)).toBe(true);
  return async()=>{expect(errors).toEqual([]);expect(await page.evaluate(()=>(window as any).__rejections)).toEqual([]);};
}
async function stop(page:Page,reason='daily'){
 await page.evaluate(reason=>{const u=(window as any).__usage,s=u.getState();s.pauseSession();const b=u.getState().boundary;u.setState({boundary:{...b,rules:{...b.rules,dailyLimitMinutes:1,continuousLimitMinutes:reason==='break'?1:null,lateNightBoundary:reason==='night'?{startMinute:0,endMinute:1439}:null},episode:{...b.episode,accruedMs:reason==='break'?60000:0}},dailyRecords:[{dateKey:b.clock.localDate,totalDurationMs:60000,moduleDurationsMs:{stash:60000}}]});u.getState().reconcileUsage();},reason);
 expect(await page.evaluate(()=>(window as any).__usage.getState().getEnforcement().blocked)).toBe(true);
 if(await page.getByRole('dialog',{name:'快速新增',exact:true}).isVisible())await expect(page.getByTestId('usage-safe-stop')).toHaveCount(0);else await expect(page.getByTestId('usage-safe-stop')).toBeVisible();
}
test('existing Stash draft saves during safe-stop; new entry denied; close and real exit remain available',async({page})=>{
 const clean=await boot(page);await page.getByRole('button',{name:'新增',exact:true}).click();await page.getByRole('menuitem',{name:'新增素材',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'快速新增'});await dialog.locator('input').first().fill('safe existing draft');await stop(page);
 expect(await page.evaluate(()=>(window as any).__usage.getState().getEnforcement().state)).toBe('safeStop');
 await dialog.getByRole('button',{name:'儲存',exact:true}).click();await expect(dialog).toHaveCount(0);await expect(page.getByText('safe existing draft',{exact:true}).first()).toBeVisible();
 await page.getByRole('button',{name:'關閉界限通知',exact:true}).click();await expect(page.getByTestId('usage-safe-stop')).toHaveCount(0);await page.getByRole('button',{name:'新增',exact:true}).click();await expect(page.getByRole('menu',{name:'新增素材'})).toHaveCount(0);
 await clean();await page.reload();await prepareInteractiveApp(page);await page.getByRole('button',{name:'查看詳情',exact:true}).click();await page.getByTestId('usage-safe-stop').evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{})));});await page.getByRole('button',{name:'離開 Rune',exact:true}).click();await expect(page).toHaveURL(/\/login$/);await expect(page.getByTestId('rune-exited-entry')).toBeVisible();
});
test('continuous break survives reload and expires independently from daily limit',async({page})=>{
 const clean=await boot(page);await stop(page,'break');expect(await page.evaluate(()=>(window as any).__usage.getState().getEnforcement().reason)).toBe('breakRequired');
 const until=await page.evaluate(()=>(window as any).__usage.getState().boundary.breakState.until);await page.reload();await prepareInteractiveApp(page);await expect(page.getByTestId('usage-safe-stop')).toHaveAttribute('data-state','breakRequired');
 await page.clock.fastForward(900000);await expect(page.getByTestId('usage-safe-stop')).toHaveAttribute('data-state','dailyLimitReached');await clean();expect(until).toBeTruthy();
});
test('late-night restriction independently denies new work',async({page})=>{
 const clean=await boot(page);await stop(page,'night');expect(await page.evaluate(()=>(window as any).__usage.getState().getEnforcement().reason)).toBe('lateNightRestricted');
 await page.getByRole('button',{name:'關閉界限通知',exact:true}).click();await expect(page.getByTestId('usage-safe-stop')).toHaveCount(0);await page.getByRole('button',{name:'新增',exact:true}).click();await expect(page.getByRole('menu',{name:'新增素材'})).toHaveCount(0);await clean();
});

test('functional extension waits 30s, grants 15m once and cannot bypass night',async({page})=>{
 const clean=await boot(page);await stop(page);
 await page.evaluate(()=>{const u=(window as any).__usage,b=u.getState().boundary;u.setState({boundary:{...b,rules:{...b.rules,emergencyExtensionPolicy:{...b.rules.emergencyExtensionPolicy,enabled:true}}}});});
 await page.getByRole('button',{name:'查看詳情',exact:true}).click();await page.clock.pauseAt(new Date((await page.evaluate(()=>Date.now()))+1000));await page.getByRole('button',{name:'保存／提交',exact:true}).click();const confirm=page.getByRole('button',{name:/確認延長/});await expect(confirm).toBeDisabled();
 await page.clock.fastForward(29999);await expect(confirm).toBeDisabled();await page.clock.runFor(1001);await confirm.click();await expect(page.getByTestId('usage-safe-stop')).toHaveCount(0);
 const grant=await page.evaluate(()=>(window as any).__usage.getState().boundary.extension);expect(grant.expiresAt-grant.grantedAt).toBe(900000);expect(grant.reason).toBe('save-submit');
 await page.evaluate(()=>{const u=(window as any).__usage,s=u.getState();s.requestBoundaryRules({...s.boundary.rules,lateNightBoundary:{startMinute:0,endMinute:1439}});});await expect(page.getByTestId('usage-safe-stop')).toHaveAttribute('data-state','lateNightRestricted');
 await page.evaluate(()=>(window as any).__usage.getState().grantPasswordBypass());await expect(page.getByTestId('usage-safe-stop')).toHaveAttribute('data-state','lateNightRestricted');await clean();
});

for(const width of [360,390,430,1440])test(`${width} safe-finish remains reachable without horizontal overflow`,async({page})=>{
 await page.setViewportSize({width,height:900});const clean=await boot(page);await page.getByRole('button',{name:'新增',exact:true}).click();await page.getByRole('menuitem',{name:'新增素材',exact:true}).click();const dialog=page.getByRole('dialog',{name:'快速新增'});await dialog.locator('input').first().fill('keep draft');await stop(page);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);await dialog.getByRole('button',{name:'儲存',exact:true}).click();await expect(dialog).toHaveCount(0);await clean();
});
test('confirmed 50/75/90 transitions fire once across rerenders and repeated checkpoints',async({page})=>{
 const clean=await boot(page);await page.evaluate(()=>{(window as any).__levels=[];window.addEventListener('rune:boundary-transition',(e:Event)=>{const d=(e as CustomEvent).detail;if(d.channel==='daily')(window as any).__levels.push(d.level);});const s=(window as any).__usage.getState();s.requestBoundaryRules({...s.boundary.rules,dailyLimitMinutes:1});});
 await page.clock.runFor(76000);expect(await page.evaluate(()=>(window as any).__levels)).toEqual([50,75,90,100]);await page.clock.runFor(5000);await page.evaluate(()=>{const s=(window as any).__usage.getState();s.checkpointUsage();s.getEnforcement();s.getEnforcement();});expect(await page.evaluate(()=>(window as any).__levels)).toEqual([50,75,90,100]);await clean();
});
test('midnight resets daily quota but preserves an unfinished break',async({page})=>{
 const clean=await boot(page);await page.evaluate(()=>(window as any).__usage.getState().pauseSession());await page.clock.setSystemTime(new Date(2026,9,6,23,58));await stop(page,'break');
 await page.clock.fastForward(120000);expect(await page.evaluate(()=>(window as any).__usage.getState().getEnforcement().reason)).toBe('breakRequired');expect(await page.evaluate(()=>(window as any).__usage.getState().getTodayTotalMs())).toBe(0);await clean();
});

test('submitted cursor binary save completes after Boundary reaches stop',async({page})=>{
 const clean=await boot(page);
 await page.getByRole('button',{name:'新增',exact:true}).click();await page.getByRole('menuitem',{name:'匯入指針',exact:true}).click();
 await page.getByRole('dialog').getByLabel('名稱').fill('safe submitted cursor');
 const {readFileSync}=await import('node:fs');
 await page.getByLabel('DEFAULT PNG').setInputFiles({name:'default.png',mimeType:'image/png',buffer:readFileSync('src/assets/rune-cursor/rune-cursor-default.png')});
 await page.getByRole('button',{name:'預覽',exact:true}).click();await expect(page.getByRole('heading',{name:'預覽指針'})).toBeVisible();
 await page.evaluate(()=>{
  const original=IDBObjectStore.prototype.add;let fired=false;
  IDBObjectStore.prototype.add=function(...args:Parameters<typeof original>){
   const request=original.apply(this,args);
   if(this.name==='assets'&&!fired){fired=true;const u=(window as any).__usage;u.getState().pauseSession();const b=u.getState().boundary;
    u.setState({boundary:{...b,rules:{...b.rules,dailyLimitMinutes:1}},dailyRecords:[{dateKey:b.clock.localDate,totalDurationMs:60000,moduleDurationsMs:{stash:60000}}]});u.getState().reconcileUsage();}
   return request;
  };
 });
 await page.getByRole('button',{name:'儲存到素材庫'}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByTestId('usage-safe-stop')).toBeVisible();
 expect(await page.evaluate(()=>Object.values((window as any).__runeCursorStore.getState().installedPacks).map((p:any)=>p.name))).toContain('safe submitted cursor');
 await clean();
});
test('blocked existing draft can explicitly cancel without opening new work',async({page})=>{
 const clean=await boot(page);await page.getByRole('button',{name:'新增',exact:true}).click();await page.getByRole('menuitem',{name:'新增素材',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'快速新增'});await dialog.locator('input').first().fill('cancel by operator');await stop(page);
 await expect(dialog.locator('input').first()).toHaveValue('cancel by operator');await dialog.getByRole('button',{name:'取消',exact:true}).click();await expect(dialog).toHaveCount(0);
 await expect(page.getByText('cancel by operator',{exact:true})).toHaveCount(0);await clean();
});

test('new Chat send is denied and composer draft remains intact',async({page})=>{
 const clean=await boot(page,'/chat');
 const id=await page.evaluate(async()=>{
  const source=await(await fetch('/src/pages/ChatPage.tsx')).text();const path=source.match(/from "([^"\n]*\/src\/store\/useAppStore\.ts[^"\n]*)"/)![1];
  const {useAppStore}=await import(path);(window as any).__app=useAppStore;return useAppStore.getState().createConversation();
 });
 await page.goto('/chat/'+id);await prepareInteractiveApp(page);
 await page.evaluate(async()=>{(window as any).__usage=(await import((await(await fetch('/src/hooks/useUsageTracker.ts')).text()).match(/from "([^"\n]*\/src\/store\/useUsageStore\.ts[^"\n]*)"/)![1])).useUsageStore;});
 const input=page.locator('.chat-composer-shell textarea');await expect(input).toBeVisible();await input.fill('preserve this unsent draft');
 const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('lunartide_data')!).state.messages);
 await stop(page);await page.getByTestId('composer-send').click();await expect(input).toHaveValue('preserve this unsent draft');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('lunartide_data')!).state.messages)).toEqual(before);await clean();
});
