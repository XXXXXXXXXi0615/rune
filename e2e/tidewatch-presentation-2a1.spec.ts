import { test, expect } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';
for(const [width,height] of [[360,800],[390,844],[430,932],[1024,768],[1440,900]]) {
 test(`${width} portrait Rulebook and neutral empty states`,async({page},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{(window as any).__errors=[]; window.addEventListener('unhandledrejection',e=>(window as any).__errors.push(String(e.reason))); const original=console.error; console.error=(...args)=>{(window as any).__errors.push(args.map(String).join(' '));original(...args);};});
  await page.setViewportSize({width,height});await unlockWithDefaults(page);
  await page.goto('/tidewatch');await expect(page.locator('#pre-splash')).toHaveCount(0,{timeout:20000});
  await page.getByRole('button',{name:'查看規則簿'}).click();
  const dialog=page.getByRole('dialog',{name:'規則簿'});
  await expect(dialog.getByLabel('審核基礎難度 2 / 5')).toHaveText('★★☆☆☆');
  await expect(dialog.locator('.tw-rulebook-overview').getByLabel('後果強度 3 / 5')).toHaveText('★★★☆☆');
  const rect=await dialog.boundingBox();expect(rect!.width).toBeLessThanOrEqual(width>600?600:width-32);expect(rect!.y).toBeGreaterThanOrEqual(0);expect(rect!.y+rect!.height).toBeLessThanOrEqual(height);
  const close=dialog.locator('.tw-rulebook-close');await expect.poll(async()=>{const c=await close.boundingBox();return Math.min(c!.width,c!.height);}).toBeGreaterThanOrEqual(44);
  await dialog.getByRole('button',{name:'展開可調設定'}).click();
  const scroll=dialog.locator('.tw-rulebook-scroll');await expect(dialog.getByRole('slider',{name:'規則簿後果強度'})).toBeVisible();await expect.poll(()=>dialog.locator('.tw-rulebook-settings').evaluate(el=>el.clientHeight)).toBeGreaterThan(200);await expect.poll(()=>scroll.evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop;})).toBeGreaterThan(0);
  for(const name of ['審核紀錄','後果帳簿','規則']){await dialog.getByRole('button',{name,exact:true}).click();}
  await expect.poll(()=>dialog.locator('.tw-rulebook-panel').evaluate(el=>getComputedStyle(el).opacity)).toBe('1');
  await page.screenshot({path:`docs/reports/tidewatch-presentation-2a1/${info.project.name}-${width}.png`});
  await close.click();await expect(dialog).toHaveCount(0);
  await page.getByRole('tab',{name:'AGENT',exact:true}).click();
  const agent=page.getByTestId('tidewatch-agent-view');await expect(agent).toContainText('Codex · Offline');await expect(agent).not.toContainText('Relay');await expect(agent).toContainText('目前沒有可觀測中的工作。');await expect(agent).toContainText('尚無歷史紀錄。');expect((await agent.locator('.tw-agent-empty').boundingBox())!.height).toBeLessThan(80);
  await page.getByRole('tab',{name:'USER',exact:true}).click();await page.getByRole('button',{name:'前往 TIDEQUEST'}).click();await expect(page).toHaveURL(/\/quests/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);expect(errors).toEqual([]);expect(await page.evaluate(()=>(window as any).__errors)).toEqual([]);
 });
}
