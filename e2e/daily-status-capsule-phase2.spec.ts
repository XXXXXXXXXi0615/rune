import { expect } from '@playwright/test';
import { test } from './helpers/headerClosure';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
for (const [width,height] of [[1024,768],[1280,800],[1440,900],[360,800],[390,844],[430,932]]) {
 for (const theme of ['light','dark']) test(`${width} ${theme} canonical capsule and content`, async ({page}) => {
  
  // Isolate this presentation suite from the unrelated optional relay. No activity events.
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({status:200,contentType:'text/event-stream',headers:{'Access-Control-Allow-Origin':'http://127.0.0.1:5173'},body:': transport fixture\n\n'}));
  await unlockWithDefaults(page);
  await page.addInitScript(({theme}) => {
   localStorage.setItem('lunartide-daily-tide-window-position','{"x":99,"y":88,"width":800,"maxHeight":600}');
   (window as any).__rejections = 0;
   window.addEventListener('unhandledrejection',()=> (window as any).__rejections++);
  },{theme});
  await page.setViewportSize({width,height}); await page.goto('/'); await prepareInteractiveApp(page);
  await page.evaluate(theme => document.documentElement.dataset.theme=theme,theme);
  const capsule = page.getByTestId('top-utility-main');
  await expect(capsule).toHaveCount(1); await expect(capsule).toContainText('DAILY STATUS'); await expect(capsule).toContainText('未報備');
  await capsule.click(); const dialog=page.getByRole('dialog',{name:'今日狀態'}); await expect(dialog).toBeVisible();
  // Let the open animation settle before measuring geometry — the surface
  // translates/scales in, and reading its box mid-flight is flaky across
  // browsers (it can report above or below the capsule depending on frame).
  await dialog.evaluate(() => new Promise<void>((resolve) => {
    const root = document.querySelector('[role="dialog"][aria-label="今日狀態"]');
    if (!root) return resolve();
    const nodes = [root, ...Array.from(root.querySelectorAll('*'))];
    const anims = nodes.flatMap((n: any) => (n.getAnimations ? n.getAnimations() : []));
    if (!anims.length) return resolve();
    let done = 0;
    anims.forEach((a: any) => a.finished.then(() => { if (++done === anims.length) resolve(); }).catch(() => { if (++done === anims.length) resolve(); }));
    setTimeout(resolve, 1500);
  }));
  // Phase D.1 reopened the resize-grip display contract: the one shared corner grip now
  // renders on desktop (Anchored and Free alike) and never on the mobile sheet. The retired
  // terminal chrome must stay gone on every width.
  await expect(page.locator('.dt-light, .dt-term-resize')).toHaveCount(0);
  await expect(page.locator('[data-dt-resize]')).toHaveCount(width >= 768 ? 1 : 0);
  await expect(page.locator('.companion-pet')).toHaveCount(0);
  await expect(page.getByTestId('report-calendar')).toBeVisible();
  if(width>=768) {
   const r=await dialog.boundingBox(); const a=await capsule.boundingBox();
   expect(r!.width).toBeLessThanOrEqual(480);
   // The floating window is a capsule-anchored popover: it opens just under the
   // top-utility capsule (a downward popover), not a detached or full-screen
   // panel. Assert it stays adjacent to the capsule, allowing a small gap in
   // either direction across browsers.
   expect(r!.y).toBeGreaterThanOrEqual(a!.y - 8);
   expect(r!.y).toBeLessThanOrEqual(a!.y + a!.height + 24);
   await capsule.click(); await expect(dialog).toHaveCount(0); await capsule.click();
  } else await expect(page.locator('.dt-sheet')).toBeVisible();
  await page.waitForTimeout(250);
  await page.screenshot({path:`docs/reports/evidence/daily-status-capsule-phase2/${width}-${theme}-${test.info().project.name}.png`});
  await page.getByTestId('report-action').click(); await expect(page.getByTestId('report-today-result')).toContainText('今日已報備');
  await dialog.getByRole('button',{name:'編輯心境',exact:true}).click();
  await page.getByRole('slider',{name:'今日心境',exact:true}).press('End');
  await expect(page.getByRole('slider',{name:'今日心境',exact:true})).toHaveValue('10');
  await dialog.getByRole('tab',{name:'飲水',exact:true}).click();
  await page.getByTestId('hyd-quick-250').click();
  await dialog.getByRole('tab',{name:'作息',exact:true}).click();
  await expect(dialog.getByLabel('作息狀態',{exact:true})).toBeVisible();
  await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0); await expect(capsule).toBeFocused();
  await expect(capsule).toContainText('已報備');
  await capsule.click();
  if(width>=768) { await page.mouse.click(5,height-5); await expect(dialog).toHaveCount(0); await capsule.click(); }
  await page.keyboard.press('Escape');
  await expect(page.locator('.usage-ctrl-water-entry,.usage-ctrl-orb')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await page.evaluate(()=>localStorage.getItem('lunartide-daily-tide-window-position'))).toBe('{"x":99,"y":88,"width":800,"maxHeight":600}');
  expect(await page.evaluate(()=>(window as any).__rejections)).toBe(0); 
  await page.emulateMedia({reducedMotion:'reduce'}); await capsule.click();
  if(width>=768) expect(await dialog.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
  await page.keyboard.press('Escape');
  await page.locator('[data-tab-id="calendar"]').click();
  await expect(page).toHaveURL(/calendar/);
  await expect(page.locator('[data-daily-status-anchor]')).toHaveCount(1);
  await capsule.click(); await expect(dialog).toBeVisible();
  if(width>=768) {
   expect(await dialog.locator('.dt-dock-body').evaluate(el => el.scrollWidth<=el.clientWidth+1)).toBe(true);
   await page.locator('[data-tab-id="home"]').click(); await expect(dialog).toHaveCount(0);
  } else { await dialog.getByRole('button',{name:'關閉',exact:true}).click(); await expect(dialog).toHaveCount(0); }
  
 });
}
