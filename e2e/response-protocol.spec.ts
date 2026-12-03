import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { unlockWithDefaults, prepareInteractiveApp, collectErrors, expectClean } from './helpers/unlock';
const evidence = 'docs/reports/evidence/response-protocol';
async function boot(page: Page, width = 390) {
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.route('http://127.0.0.1:47832/**', route => route.fulfill({ status: 200, contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: ': test relay\n\n' }));
  await page.addInitScript(() => {
    if (!localStorage.getItem('rp-seeded')) {
      const date = new Date();
      const today = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
      localStorage.setItem('lunartide-daily-mood-v1', JSON.stringify({version:2,moods:{[today]:{valence:6},'2020-01-01':{legacyMood:'calm'}}}));
      localStorage.setItem('rp-seeded','yes');
    }
  });
  await page.setViewportSize({width,height:900});
  await page.goto('/'); await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog',{name:'每日報備',exact:true});
  await expect(dialog).toHaveAttribute('data-motion','open');
  return {dialog,errors};
}
test.beforeAll(async()=>{await mkdir(evidence,{recursive:true});});
for(const width of [320,375,390,1440]) test(`layout ${width}`,async({page},info)=>{
  const {dialog,errors}=await boot(page,width);
  expect(await dialog.evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);
  expect(await dialog.locator('.dt-dock-body').evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);
  await expect(dialog.locator('[data-testid="report-calendar"]')).toBeHidden();
  await dialog.getByRole('button',{name:'查看詳細紀錄',exact:true}).click();
  const cells=dialog.locator('[data-date-key]');
  expect(await cells.count()).toBeGreaterThanOrEqual(28);
  const bounds=await dialog.boundingBox();
  for(const cell of await cells.all()) {const box=await cell.boundingBox();expect(box!.x).toBeGreaterThanOrEqual(bounds!.x);expect(box!.x+box!.width).toBeLessThanOrEqual(bounds!.x+bounds!.width+1);}
  await dialog.getByRole('button',{name:'編輯心境',exact:true}).click();
  await expect(dialog.locator('.rp-calendar-region')).toBeHidden();
  await expect(dialog.getByRole('slider')).toBeVisible();
  await page.waitForTimeout(700); // Capture settled spring geometry, not a transitional frame.
  await page.screenshot({path:`${evidence}/${width}-focus-${info.project.name}.png`});
  await dialog.getByRole('button',{name:'取消',exact:true}).click();
  await expect(dialog.locator('.rp-calendar-region')).toBeVisible();
  await page.waitForTimeout(700); // Capture settled spring geometry, not a transitional frame.
  await page.screenshot({path:`${evidence}/${width}-overview-${info.project.name}.png`});
  expectClean(errors.pageErrors,errors.consoleErrors);
});
test('draft cancel commit clear and refresh preserve history',async({page})=>{
  const {dialog}=await boot(page);
  const saved=()=>page.evaluate(()=>localStorage.getItem('lunartide-daily-mood-v1'));
  const before=await saved();
  await dialog.getByRole('button',{name:'編輯心境',exact:true}).click();
  await dialog.getByRole('slider').press('End');
  expect(await saved()).toBe(before);
  page.once('dialog',d=>d.dismiss());
  await dialog.getByRole('button',{name:'收合心境',exact:true}).click();
  await expect(dialog.getByRole('slider')).toHaveValue('10');
  await dialog.getByRole('button',{name:'取消',exact:true}).click();
  expect(await saved()).toBe(before);
  await dialog.getByRole('button',{name:'編輯心境',exact:true}).click();
  await dialog.getByRole('slider').press('End');
  await dialog.getByRole('button',{name:'確認心境',exact:true}).click();
  expect(await saved()).toContain('"valence":10');
  expect(await saved()).toContain('"legacyMood":"calm"');
  await dialog.getByRole('button',{name:'關閉',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await page.reload(); await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  await expect(dialog.getByTestId('daily-mood-summary')).toContainText('10 / 10');
  await dialog.getByRole('button',{name:'編輯心境',exact:true}).click();
  await dialog.getByRole('button',{name:'清除紀錄',exact:true}).click();
  expect(await saved()).toContain('"valence":10');
  await dialog.getByRole('button',{name:'保留紀錄',exact:true}).click();
  await dialog.getByRole('button',{name:'清除紀錄',exact:true}).click();
  await dialog.getByRole('button',{name:'確認清除',exact:true}).click();
  expect(await saved()).not.toContain('"valence":10');
  expect(await saved()).toContain('"legacyMood":"calm"');
});
test('handle drag, reversal and slider isolation',async({page})=>{
  const {dialog}=await boot(page,1440);
  const handle=dialog.locator('.rp-mood-handle');
  const box=(await handle.boundingBox())!;
  await page.mouse.move(box.x+box.width/2,box.y+22); await page.mouse.down();
  await page.mouse.move(box.x+box.width/2,box.y-110,{steps:12});
  await page.mouse.up();
  await expect(dialog.locator('.rp-mood')).toHaveAttribute('data-expanded','true');
  await expect(dialog.locator('.rp-calendar-region')).toBeHidden();
  const slider=dialog.getByRole('slider');
  await slider.press('ArrowRight');
  await expect(dialog.locator('.rp-mood')).toHaveAttribute('data-expanded','true');
  await dialog.getByRole('button',{name:'取消',exact:true}).click();
  await expect(dialog.locator('.rp-mood-reveal')).toHaveCSS('height','0px');
  const b=(await handle.boundingBox())!;
  await page.mouse.move(b.x+40,b.y+22);await page.mouse.down();
  await page.mouse.move(b.x+40,b.y-90,{steps:8});
  await page.mouse.move(b.x+40,b.y+35,{steps:10});await page.mouse.up();
  await expect(dialog.locator('.rp-mood')).toHaveAttribute('data-expanded','false');
});
test('reduced motion, modal focus, repeated open and close',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  const {dialog}=await boot(page);
  for(let i=0;i<3;i++) {
    await dialog.getByRole('button',{name:'編輯心境',exact:true}).click();
    await dialog.getByRole('slider').press('Escape');
    await expect(dialog.locator('.rp-mood')).toHaveAttribute('data-expanded','false');
    await dialog.getByRole('button',{name:'編輯心境',exact:true}).press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('top-utility-main')).toBeFocused();
    await page.getByTestId('top-utility-main').click();
    await expect(dialog).toHaveAttribute('data-motion','open');
  }
});
test('wide viewport narrow shell, enlarged text, scrolling and other tabs',async({page},info)=>{
  const {dialog,errors}=await boot(page,1440);
  await page.locator('#app').evaluate(e=>{e.style.width='430px';e.style.maxWidth='430px';});
  await expect.poll(()=>dialog.evaluate(e=>e.getBoundingClientRect().width)).toBeLessThanOrEqual(406);
  await dialog.locator('.dt-dock-body').evaluate(e=>{e.scrollTop=120;});
  const before=await dialog.locator('.dt-dock-body').evaluate(e=>e.scrollTop);
  await dialog.getByRole('button',{name:'編輯心境',exact:true}).click();
  await dialog.getByRole('button',{name:'取消',exact:true}).click();
  await expect.poll(()=>dialog.locator('.dt-dock-body').evaluate(e=>e.scrollTop)).toBe(before);
  await dialog.evaluate(e=>{e.style.zoom='1.25';});
  expect(await dialog.locator('.dt-dock-body').evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThanOrEqual(1);
  await dialog.evaluate(e=>{e.style.zoom='';});
  await dialog.getByRole('tab',{name:'飲水',exact:true}).click();
  await expect(dialog.getByRole('tab',{name:'飲水',exact:true})).toHaveAttribute('aria-selected','true');
  await dialog.getByRole('tab',{name:'報備',exact:true}).click();
  await page.waitForTimeout(700); // Capture settled spring geometry, not a transitional frame.
  await page.screenshot({path:`${evidence}/narrow-shell-${info.project.name}.png`});
  expectClean(errors.pageErrors,errors.consoleErrors);
});
test('month boundaries, history read-only and no future selection mistaken for today',async({page})=>{
  const {dialog}=await boot(page);
  await dialog.getByRole('button',{name:'查看詳細紀錄',exact:true}).click();
  await dialog.getByRole('button',{name:'上個月',exact:true}).click();
  await expect(dialog.locator('[aria-current="date"]')).toHaveCount(0);
  await dialog.locator('[data-date-key]').first().click();
  await dialog.getByRole('button',{name:'查看心境',exact:true}).click();
  await expect(dialog.getByTestId('daily-mood-readonly')).toBeVisible();
  await expect(dialog.getByRole('slider')).toHaveCount(0);
  await dialog.getByRole('button',{name:'收合心境',exact:true}).click();
  await dialog.getByRole('button',{name:'下個月',exact:true}).click();
  await expect(dialog.locator('[aria-current="date"]')).toHaveCount(1);
  await dialog.getByRole('button',{name:'下個月',exact:true}).click();
  await expect(dialog.locator('[aria-current="date"]')).toHaveCount(0);
  await expect(dialog.locator('[data-date-state="future"]')).toHaveCount(await dialog.locator('[data-date-key]').count());
});
test('horizontal range drag never moves the panel and dirty close is guarded',async({page})=>{
  const {dialog}=await boot(page,1440);
  await dialog.getByRole('button',{name:'編輯心境',exact:true}).click();
  const slider=dialog.getByRole('slider');
  await expect.poll(()=>dialog.locator('.rp-mood-reveal').evaluate(e=>e.getBoundingClientRect().height)).toBeGreaterThan(150);
  const box=(await slider.boundingBox())!;
  await page.mouse.move(box.x+box.width*.55,box.y+box.height/2);await page.mouse.down();
  await page.mouse.move(box.x+box.width*.95,box.y+box.height/2,{steps:8});await page.mouse.up();
  await expect(dialog.locator('.rp-mood')).toHaveAttribute('data-expanded','true');
  page.once('dialog',d=>d.dismiss());
  await dialog.getByRole('button',{name:'關閉',exact:true}).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button',{name:'取消',exact:true}).click();
});
test('touch handle follows and snaps without page scrolling',async({page,browserName})=>{
  test.skip(browserName !== 'chromium','Native touch injection is available through Chromium CDP; physical WebKit touch remains manual.');
  const {dialog}=await boot(page,390);
  const handle=dialog.locator('.rp-mood-handle');
  const box=(await handle.boundingBox())!;
  const cdp=await page.context().newCDPSession(page);
  const x=box.x+box.width/2, y=box.y+22;
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let i=1;i<=12;i++) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-i*12}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect(dialog.locator('.rp-mood')).toHaveAttribute('data-expanded','true');
  expect(await page.evaluate(()=>window.scrollY)).toBe(0);
  await cdp.detach();
});
