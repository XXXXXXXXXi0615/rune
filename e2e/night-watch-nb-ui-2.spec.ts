import { expect } from '@playwright/test';
import { test, seedHeader, openHeader } from './helpers/headerClosure';
async function boot(page:any){await seedHeader(page);await openHeader(page);await page.evaluate(async()=>{const s=await(await fetch('/src/hooks/useUsageTracker.ts')).text();(window as any).__usage=(await import(s.match(/from "([^"]*\/src\/store\/useUsageStore\.ts[^"]*)"/)![1])).useUsageStore;const u=(window as any).__usage;u.getState().pauseSession();const b=u.getState().boundary;u.setState({boundary:{...b,rules:{...b.rules,dailyLimitMinutes:null,continuousLimitMinutes:null,lateNightBoundary:{startMinute:0,endMinute:1439}}}});u.getState().reconcileUsage();});}
test('unreliable state never presents a false intact boundary',async({page})=>{
 await boot(page);const n=page.getByTestId('usage-safe-stop');await expect(n).toBeVisible();
 await page.evaluate(()=>(window as any).__usage.setState({durability:'failed'}));await expect(n).toHaveAttribute('data-state','durabilityUnavailable');await expect(n).toContainText('限制可靠性尚未確認');await expect(n).not.toContainText('BOUNDARY INTACT');await expect(n).not.toContainText('別和凌晨談判');
 await n.getByRole('button',{name:'查看詳情',exact:true}).click();await expect(n).toContainText('Boundary 儲存不可用');
 expect(await page.evaluate(()=>(window as any).__usage.getState().allowsBoundaryAction('new-work'))).toBe(false);
});
test('scaled text remains readable and nonmodal Tab can leave the notice',async({page})=>{
 await page.setViewportSize({width:360,height:400});await boot(page);const n=page.getByTestId('usage-safe-stop');await expect(n).toBeVisible();
 await page.addStyleTag({content:'.usage-boundary-stop {font-size:24px}.usage-boundary-stop :is(p,strong,small,.night-watch-disclosure,.night-watch-heading,.night-watch-terminal){font-size:24px!important}'});
 expect(await n.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await n.getByRole('button',{name:'查看詳情',exact:true}).click();const exit=n.getByRole('button',{name:'離開 Rune',exact:true});await exit.focus();await exit.press('Tab');expect(await n.evaluate(e=>e.contains(document.activeElement))).toBe(false);
 await n.getByRole('button',{name:'關閉界限通知',exact:true}).click();await expect(page.getByTestId('top-utility-main')).toBeFocused();expect(await page.evaluate(()=>(window as any).__usage.getState().getEnforcement().blocked)).toBe(true);
});
