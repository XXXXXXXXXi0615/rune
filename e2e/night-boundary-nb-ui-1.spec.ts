import { expect, type Page } from '@playwright/test';
import { test, seedHeader, openHeader } from './helpers/headerClosure';
import { mkdir, writeFile } from 'node:fs/promises';
async function usage(page: Page) {
  await page.evaluate(async () => {
    const source = await (await fetch('/src/hooks/useUsageTracker.ts')).text();
    (window as any).__usage = (await import(source.match(/from "([^"]*\/src\/store\/useUsageStore\.ts[^"]*)"/)![1])).useUsageStore;
  });
}
async function night(page: Page) {
  await page.evaluate(() => {
    const u = (window as any).__usage;
    u.getState().pauseSession();
    const b = u.getState().boundary;
    u.setState({ boundary: { ...b, rules: { ...b.rules, dailyLimitMinutes: null, continuousLimitMinutes: null, lateNightBoundary: { startMinute: 0, endMinute: 1439 } } } });
    u.getState().reconcileUsage();
  });
}
for (const width of [360,390,430,1024,1440]) for (const theme of ['light','dark']) test(`${width} ${theme} contained notice and unchanged fence`, async ({page},info) => {
  await page.setViewportSize({width,height:844});
  await seedHeader(page); await openHeader(page); await usage(page);
  await page.evaluate(async theme => {
    const source = await (await fetch('/src/App.tsx')).text();
    const {useAppStore} = await import(source.match(/from "([^"]*\/src\/store\/useAppStore\.ts[^"]*)"/)![1]);
    useAppStore.getState().setTheme(theme);
  },theme);
  await night(page);
  const notice=page.getByTestId('usage-safe-stop');
  await expect(notice).toBeVisible(); await expect(notice).toHaveAttribute('data-state','lateNightRestricted');
  await expect(notice.getByText('深夜封控',{exact:true})).toBeVisible();
  await expect(notice).toContainText('新工作不予批准。');
  const details=notice.locator('.night-watch-details');const disclosure=notice.getByRole('button',{name:'查看詳情',exact:true});
  await expect(disclosure).toHaveAttribute('aria-expanded','false');
  expect((await notice.boundingBox())!.height).toBeLessThanOrEqual(240);
  await expect(notice.getByRole('button',{name:'離開 Rune',exact:true})).not.toBeVisible();
  await mkdir('docs/reports/evidence/night-watch-nb-ui-3',{recursive:true});
  await page.screenshot({path:`docs/reports/evidence/night-watch-nb-ui-3/${info.project.name}-${width}-${theme}-compact.png`});
  await disclosure.focus();await disclosure.press('Enter');await expect(disclosure).toHaveAttribute('aria-expanded','true');
  await expect(notice.getByText('未儲存內容可能遺失。',{exact:false})).toBeVisible();
  await expect(notice.getByRole('button',{name:'離開 Rune',exact:true})).toBeVisible();
  await page.screenshot({path:`docs/reports/evidence/night-watch-nb-ui-3/${info.project.name}-${width}-${theme}-details.png`});
  await disclosure.press('Space');await expect(disclosure).toHaveAttribute('aria-expanded','false');
  expect(await notice.getAttribute('aria-modal')).toBeNull();
  await notice.evaluate(async el=>{await Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{})));});
  const geometry=await page.evaluate(()=>{
    const n=document.querySelector('[data-testid="usage-safe-stop"]')!.getBoundingClientRect();
    const f=document.getElementById('app')!.getBoundingClientRect();
    const h=document.querySelector('.system-top-bar')!.getBoundingClientRect();
    return {left:n.left,right:n.right,top:n.top,bottom:n.bottom,height:n.height,width:n.width,frameLeft:f.left,frameRight:f.right,headerBottom:h.bottom,overflow:document.documentElement.scrollWidth>innerWidth};
  });
  await writeFile(`docs/reports/evidence/night-watch-nb-ui-3/${info.project.name}-${width}-${theme}-geometry.json`,JSON.stringify(geometry,null,2));
  expect(geometry.left).toBeGreaterThanOrEqual(geometry.frameLeft);
  expect(geometry.right).toBeLessThanOrEqual(geometry.frameRight);
  expect(geometry.top).toBeGreaterThan(geometry.headerBottom);
  expect(geometry.bottom).toBeLessThanOrEqual(844-100); expect(geometry.overflow).toBe(false);
  for (const button of await notice.getByRole('button').all()) { const box=await button.boundingBox();expect(box!.width).toBeGreaterThanOrEqual(44);expect(box!.height).toBeGreaterThanOrEqual(44); }
  await page.screenshot({path:info.outputPath('night-watch.png')});
  await page.emulateMedia({reducedMotion:'reduce'});
  expect(await notice.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
  await page.getByTestId('top-utility-main').click();
  const dialog=page.getByRole('dialog',{name:'今日狀態'});await expect(dialog).toBeVisible();await expect(notice).toHaveCount(0);
  await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(notice).toBeVisible();
  const close=notice.getByRole('button',{name:'關閉界限通知'});await close.focus();await close.press('Escape');await expect(notice).toHaveCount(0);
  await expect(page.getByTestId('top-utility-main')).toBeFocused();
  expect(await page.evaluate(()=>(window as any).__usage.getState().getEnforcement().blocked)).toBe(true);
  expect(await page.evaluate(()=>(window as any).__usage.getState().allowsBoundaryAction('new-work'))).toBe(false);
});
for (const action of ['dismiss','exit']) test(`existing Stash work saves, notice yields, ${action} remains real`,async({page},info)=>{
  page.on('pageerror',error=>{void info.attach('exit-error-stack',{body: String(error.stack),contentType:'text/plain'});});
  await seedHeader(page);await openHeader(page);await page.goto('/stash',{waitUntil:'domcontentloaded'});
  await expect(page.getByRole('button',{name:'新增',exact:true})).toBeVisible();await usage(page);
  await page.getByRole('button',{name:'新增',exact:true}).click();await page.getByRole('menuitem',{name:'新增素材',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'快速新增'});await dialog.locator('input').first().fill('NB safe draft');await night(page);
  await expect(page.getByTestId('usage-safe-stop')).toHaveCount(0);await expect(dialog).toBeVisible();
  await dialog.getByRole('button',{name:'儲存',exact:true}).click();await expect(dialog).toHaveCount(0);
  await expect(page.getByText('NB safe draft',{exact:true}).first()).toBeVisible();
  const notice=page.getByTestId('usage-safe-stop');await expect(notice).toBeVisible();
  if(action==='dismiss') {
    await notice.getByRole('button',{name:'關閉界限通知'}).click();
    await page.getByRole('button',{name:'新增',exact:true}).click();await expect(page.getByRole('menuitem',{name:'新增素材',exact:true})).toHaveCount(0);
    expect(await page.evaluate(()=>(window as any).__usage.getState().getEnforcement().blocked)).toBe(true);
  } else { await notice.getByRole('button',{name:'查看詳情',exact:true}).click();await notice.getByRole('button',{name:'離開 Rune',exact:true}).click();await expect(page).toHaveURL(/\/login$/);await expect(page.getByTestId('rune-login-gate')).toBeVisible(); }
});
test('short mobile viewport scrolls controls into view without trapping focus',async({page})=>{
 await page.setViewportSize({width:360,height:400});await seedHeader(page);await openHeader(page);await usage(page);await night(page);
 const notice=page.getByTestId('usage-safe-stop');await expect(notice).toBeVisible();
 await notice.getByRole('button',{name:'查看詳情',exact:true}).click();
 expect(await notice.evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);
 const exit=notice.getByRole('button',{name:'離開 Rune',exact:true});await exit.focus();
 expect(await notice.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
 const box=(await exit.boundingBox())!;expect(box.y+box.height).toBeLessThanOrEqual(288);
 await notice.getByRole('button',{name:'關閉界限通知'}).click();await expect(notice).toHaveCount(0);
});
