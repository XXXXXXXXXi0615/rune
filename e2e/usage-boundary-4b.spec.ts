import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
async function bind(page:Page) { await page.evaluate(async()=>{(window as any).__usage=(await import((await(await fetch('/src/hooks/useUsageTracker.ts')).text()).match(/from "([^"]*\/src\/store\/useUsageStore\.ts[^"]*)"/)![1])).useUsageStore;}); }
async function boot(page:Page, limit=false) {
  const errors:string[]=[];page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://127.0.0.1:47832/events',r=>r.fulfill({contentType:'text/event-stream',headers:{'Access-Control-Allow-Origin':'http://127.0.0.1:5173'},body:': no activity\n\n'}));
  await unlockWithDefaults(page);await page.addInitScript(({limit})=>{
    Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>true});(window as any).__rejections=[];window.addEventListener('unhandledrejection',e=>(window as any).__rejections.push(String(e.reason)));
    if(limit&&!localStorage.getItem('lunartide-usage'))localStorage.setItem('lunartide-usage',JSON.stringify({version:1,state:{sessions:[],dailyRecords:[],lockSettings:{enabled:true,dailyLimitMinutes:1,allowTemporaryExtension:true}}}));
  },{limit});await page.clock.install({time:new Date(2026,9,6,12)});await page.goto('/');await prepareInteractiveApp(page);await bind(page);
  await expect.poll(()=>page.evaluate(()=>(window as any).__usage.getState().isTracking)).toBe(true);
  return async()=>{expect(errors).toEqual([]);expect(await page.evaluate(()=>(window as any).__rejections)).toEqual([]);};
}
test('checkpoint, route, blur/refocus, reload and unknown tail use one episode',async({page})=>{
  const clean=await boot(page);const id=await page.evaluate(()=>(window as any).__usage.getState().boundary.episode.id);
  await page.clock.runFor(16000);const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('lunartide-usage')!).state);expect(saved.boundary.episode.accruedMs).toBeGreaterThanOrEqual(14000);expect(saved.boundary.episode.activeSince).toBeNull();
  await page.evaluate(()=>{history.pushState({},'','/calendar');dispatchEvent(new PopStateEvent('popstate'));});await expect(page).toHaveURL(/calendar/);await expect(page.locator('#calendar-view')).toBeVisible();expect(await page.evaluate(()=>(window as any).__usage.getState().boundary.episode.id)).toBe(id);
  await page.evaluate(()=>{Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>false});dispatchEvent(new Event('blur'));});const paused=await page.evaluate(()=>(window as any).__usage.getState().boundary.episode.accruedMs);await page.clock.runFor(3000);expect(await page.evaluate(()=>(window as any).__usage.getState().boundary.episode.accruedMs)).toBe(paused);
  await page.evaluate(()=>{Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>true});dispatchEvent(new Event('focus'));});await expect.poll(()=>page.evaluate(()=>!!(window as any).__usage.getState().currentSession)).toBe(true);
  await page.reload();await prepareInteractiveApp(page);await bind(page);expect(await page.evaluate(()=>(window as any).__usage.getState().boundary.episode.id)).toBe(id);await clean();
});
test('continuous break persists through reload and resets only after its deadline',async({page})=>{
  const clean=await boot(page);await page.evaluate(()=>{const s=(window as any).__usage.getState();s.requestBoundaryRules({...s.boundary.rules,continuousLimitMinutes:1});});
  await page.clock.runFor(76000);expect(await page.evaluate(()=>(window as any).__usage.getState().getBoundaryDecision())).toBe('break-required');const until=await page.evaluate(()=>(window as any).__usage.getState().boundary.breakState.until);
  await page.reload();await prepareInteractiveApp(page);await bind(page);expect(await page.evaluate(()=>(window as any).__usage.getState().boundary.breakState.until)).toBe(until);
  await page.clock.fastForward(900000);expect(await page.evaluate(()=>(window as any).__usage.getState().boundary.breakState.required)).toBe(false);await clean();
});
test('30-second reason confirmation grants 15m once; reload and password preserve commitment',async({page})=>{
  const clean=await boot(page,true);await page.clock.runFor(76000);await expect(page.getByTestId('usage-safe-stop')).toBeVisible();
  const request=await page.evaluate(()=>(window as any).__usage.getState().beginEmergencyExtension('save-submit'));expect(request).toBeTruthy();
  expect(await page.evaluate(id=>(window as any).__usage.getState().confirmEmergencyExtension(id),request)).toEqual({ok:false,reason:'confirmation-required'});
  await page.clock.runFor(30000);const result=await page.evaluate(id=>(window as any).__usage.getState().confirmEmergencyExtension(id),request);expect(result.ok).toBe(true);
  await page.reload();await prepareInteractiveApp(page);await bind(page);await expect(page.getByTestId('usage-safe-stop')).toHaveCount(0);expect(await page.evaluate(()=>(window as any).__usage.getState().boundary.extension.reason)).toBe('save-submit');
  await page.evaluate(()=>{const s=(window as any).__usage.getState();s.clearExtension();s.grantPasswordBypass();});await expect(page.getByTestId('usage-safe-stop')).toBeVisible();expect(await page.evaluate(()=>(window as any).__usage.getState().beginEmergencyExtension('emergency'))).toBeNull();await clean();
});
test('persistence failure exposes unavailable commitment and removes the blocking gate for safe work',async({page})=>{
  const clean=await boot(page,true);await page.clock.runFor(76000);await expect(page.getByTestId('usage-safe-stop')).toBeVisible();
  await page.evaluate(()=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){if(key==='lunartide-usage')throw new DOMException('Test storage quota','QuotaExceededError');return original.call(this,key,value);};
    (window as any).__usage.getState().checkpointUsage();
  });
  expect(await page.evaluate(()=>(window as any).__usage.getState().durability)).toBe('failed');expect(await page.evaluate(()=>(window as any).__usage.getState().getBoundaryDecision())).toBe('durability-unavailable');
  await expect(page.getByTestId('usage-safe-stop')).toHaveAttribute('data-state','durabilityUnavailable');
  await page.getByTestId('top-utility-main').click();await expect(page.getByRole('dialog',{name:'今日狀態'})).toBeVisible();await page.keyboard.press('Escape');await clean();
});
