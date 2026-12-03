import {test,expect} from '@playwright/test';
import {mkdirSync,writeFileSync} from 'node:fs';
import {unlockWithDefaults,prepareInteractiveApp} from './helpers/unlock';
const dir='reports/rune-activity-console-final-2026-10-18/';
for(const width of [360,390,430,1200])test(`Final console visual ${width}`,async({page},info)=>{
 await unlockWithDefaults(page);await page.setViewportSize({width,height:850});await page.goto('/tidewatch');await prepareInteractiveApp(page);
 const user=page.locator('.tw-activity-records');await user.locator('summary').click();await expect(user).toContainText('Recorded · 來源已讀取');await expect(user).toContainText('Not Recorded');
 const styles=await user.evaluate(e=>Array.from(e.querySelectorAll('summary,.tw-console-note,dt,dd,footer')).map(n=>{const c=getComputedStyle(n);return {tag:n.tagName,fontSize:c.fontSize,lineHeight:c.lineHeight,fontFamily:c.fontFamily,overflowWrap:c.overflowWrap,clientWidth:n.clientWidth,scrollWidth:n.scrollWidth};}));
 for(const n of styles){expect(n.scrollWidth).toBeLessThanOrEqual(n.clientWidth+1);expect(parseFloat(n.fontSize)).toBeGreaterThanOrEqual(10);}
 const mapping=await page.evaluate(async()=>{const path='/src/types/usage.ts';const m=await import(/* @vite-ignore */path);return {observatory:m.resolveUsageModule('/tidewatch'),home:m.resolveUsageModule('/'),chat:m.resolveUsageModule('/chat'),otherLabel:m.MODULE_LABELS_SHORT.other};});
 expect(mapping).toEqual({observatory:'other',home:'home',chat:'chat',otherLabel:'其他'});
 const meter=page.locator('.tw-trace-distribution');const distribution=await meter.allTextContents();
 await user.locator('footer').scrollIntoViewIfNeeded();mkdirSync(dir,{recursive:true});await page.screenshot({path:`${dir}${info.project.name}-${width}-user.png`});
 await page.getByRole('tab',{name:'USER',exact:true}).press('ArrowRight');await expect(page.getByTestId('tidewatch-codex-bridge')).toHaveAttribute('data-state','disconnected');await expect(page.getByTestId('tidewatch-agent-view')).toContainText('Unavailable');await expect(page.getByTestId('tidewatch-agent-view')).toContainText('即時來源目前未驗證接通');
 const h=page.locator('.tw-agent-history-disclosure');await h.locator('summary').focus();await page.keyboard.press('Enter');await expect(h).toContainText('Not Recorded');await page.emulateMedia({reducedMotion:'reduce'});await h.locator('summary').press('Enter');await expect(h).not.toHaveAttribute('open','');await h.locator('summary').press('Enter');await page.locator('.tw-console-history').scrollIntoViewIfNeeded();await page.screenshot({path:`${dir}${info.project.name}-${width}-agent.png`});
 writeFileSync(`${dir}${info.project.name}-${width}.json`,JSON.stringify({styles,mapping,distribution,note:'Actual isolated persisted usage, not real user history; no live event injection'},null,2));
});
