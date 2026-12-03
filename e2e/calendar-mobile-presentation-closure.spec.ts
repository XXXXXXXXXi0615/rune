import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults, collectErrors, expectClean } from './helpers/unlock';

async function waitForFonts(page: Page) { await page.evaluate(async()=>{ await document.fonts.ready; }); }

async function boot(page: Page, width: number, theme: 'light'|'dark' = 'light') {
  const errors = collectErrors(page);
  await page.setViewportSize({width,height:900});
  await unlockWithDefaults(page);
  await page.addInitScript((value)=>{
    if(sessionStorage.getItem('mobile-presentation-seeded')) return;
    sessionStorage.setItem('mobile-presentation-seeded','1');
    const raw=JSON.parse(localStorage.getItem('lunartide_data')||'{}');
    raw.state={...raw.state,theme:value,holidayRegion:'CN',customEvents:[]};
    localStorage.setItem('lunartide_data',JSON.stringify(raw));
  },theme);
  await page.goto('/calendar?date=2026-10-08');
  await prepareInteractiveApp(page);
  return errors;
}
async function gridGeometry(page:Page) {
  return page.locator('.cal-grid').evaluate(node=>{
    const grid=node.getBoundingClientRect(), style=getComputedStyle(node);
    const cells=[...node.querySelectorAll<HTMLElement>('.cal-day')].map(cell=>{
      const box=cell.getBoundingClientRect(), n=cell.querySelector('.cal-day-num')!, stem=cell.querySelector('.cal-day-stem')!;
      return {x:box.x,right:box.right,width:box.width,height:box.height,num:parseFloat(getComputedStyle(n).fontSize),stem:parseFloat(getComputedStyle(stem).fontSize)};
    });
    return {x:grid.x,right:grid.right,width:grid.width,columns:style.gridTemplateColumns.split(' ').length,scrollWidth:node.scrollWidth,cells};
  });
}
for(const width of [360,390,430,768]) for(const theme of ['light','dark'] as const) {
 test(`${width}px ${theme}: full calendar, one sheet, utility content, CRUD and safe scroll`, async({page},info)=>{
  const errors=await boot(page,width,theme);
  const stage=page.getByTestId('calendar-main-stage');
  await expect(stage).toHaveAttribute('data-calendar-workspace','sheet');
  await expect(page.locator('.calendar-utility-rail')).toHaveCount(0);
  await expect(page.locator('#calendar-utility-panel')).toHaveCount(0);
  const app=await page.locator('#app').boundingBox();
  const card=await page.locator('.timehub-calendar-card').boundingBox();
  expect(card!.width).toBeGreaterThan(app!.width-12);
  expect(card!.x).toBeGreaterThanOrEqual(app!.x);
  expect(card!.x+card!.width).toBeLessThanOrEqual(app!.x+app!.width);
  const geometry=await gridGeometry(page);
  expect(geometry.columns).toBe(7);
  expect(geometry.scrollWidth).toBeLessThanOrEqual(Math.ceil(geometry.width)+1);
  expect(geometry.cells.every(c=>c.x>=geometry.x-1 && c.right<=geometry.right+1 && c.width>=44 && c.height>=44 && c.num>=18 && c.stem>=11)).toBe(true);
  const controls=await page.locator('.cal-month-nav button').evaluateAll(nodes=>nodes.map(node=>{const b=node.getBoundingClientRect();return{width:b.width,height:b.height,x:b.x,right:b.right};}));
  expect(controls.every(c=>c.width>=44&&c.height>=44&&c.x>=app!.x&&c.right<=app!.x+app!.width)).toBe(true);
  await page.getByRole('button',{name:'週',exact:true}).click();
  await expect(page.locator('.cal-grid.is-week .cal-day')).toHaveCount(7);
  expect((await gridGeometry(page)).columns).toBe(7);
  await page.getByRole('button',{name:'月',exact:true}).click();
  await page.getByRole('button',{name:'上個月'}).click();
  await expect(page.locator('.cal-month-label')).toContainText('2026年9月');
  await page.getByRole('button',{name:'下個月'}).click();
  await expect(page.locator('.cal-month-label')).toContainText('2026年10月');
  await page.locator('.app-main').evaluate(node=>{node.scrollTop=node.scrollHeight;});
  const safe=await page.evaluate(()=>{const last=document.querySelector('.cal-day:last-child')!.getBoundingClientRect();const dock=document.querySelector('.mobile-tab-bar')!.getBoundingClientRect();return{last:last.bottom,dock:dock.top};});
  expect(safe.last).toBeLessThanOrEqual(safe.dock+1);
  await expect(page.locator('.cal-day-stem').first()).toBeVisible();
  expect(await page.locator('.app-main').evaluate(n=>n.scrollLeft)).toBe(0);
  const visibleGrid=await gridGeometry(page);
  expect(visibleGrid.x).toBeGreaterThanOrEqual(app!.x);
  expect(visibleGrid.right).toBeLessThanOrEqual(app!.x+app!.width);
  await waitForFonts(page);
  await page.screenshot({path:`docs/reports/evidence/calendar-mobile-presentation/${width}-${theme}-${info.project.name}-calendar.png`});
  await page.locator('[data-date="2026-10-08"]').click();
  const sheet=page.locator('.calendar-inspector-modal');
  const panel=page.locator('#calendar-utility-panel');
  await expect(panel).toHaveCount(1);
  await expect(panel).toHaveAttribute('data-presentation','modal');
  await expect(panel).toContainText('2026.10.08');
  await expect(panel).toContainText('星期四');
  await expect(panel).toContainText('農曆');
  await expect(page.locator('.mobile-dock-host')).toBeHidden();
  const tabs=sheet.getByRole('navigation',{name:'日曆工具'});
  await tabs.getByRole('button',{name:'身體',exact:true}).click();
  await expect(panel).toHaveAttribute('data-utility','body');
  await tabs.getByRole('button',{name:'生活',exact:true}).click();
  await expect(panel).toHaveAttribute('data-utility','life');
  await expect(panel).toContainText('2026.10.08');
  await tabs.getByRole('button',{name:'日程',exact:true}).click();
  await tabs.getByRole('button',{name:'日程',exact:true}).click();
  await expect(panel).toHaveCount(0);
  await page.locator('[data-date="2026-10-08"]').click();
  await expect(panel).toBeVisible();
  await panel.getByRole('button',{name:'新增日程',exact:true}).click();
  await page.locator('#calendar-entry-title').fill('Mobile presentation acceptance');
  await page.getByRole('button',{name:'建立',exact:true}).click();
  await expect(panel.locator('.timehub-event-card')).toContainText('Mobile presentation acceptance');
  await expect(page).toHaveURL(/date=2026-10-08/);
  await expect(panel).toHaveCSS('opacity','1');
  await page.waitForTimeout(350);
  const sheetBox=await sheet.locator('.calendar-inspector-modal__surface').boundingBox();
  expect(sheetBox!.x).toBeGreaterThanOrEqual(app!.x-1);
  expect(sheetBox!.width).toBeLessThanOrEqual(app!.width+1);
  expect(sheetBox!.y).toBeGreaterThanOrEqual(55);
  await waitForFonts(page);
  await page.screenshot({path:`docs/reports/evidence/calendar-mobile-presentation/${width}-${theme}-${info.project.name}-sheet.png`});
  await panel.getByRole('button',{name:'關閉日程面板'}).click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator('[data-date="2026-10-08"]')).toHaveAttribute('aria-pressed','true');
  await expect(page).toHaveURL(/date=2026-10-08/);
  await expect(page.locator('.mobile-dock-host')).toBeVisible();
  await page.reload();await prepareInteractiveApp(page);
  await expect(page.locator('[data-date="2026-10-08"]')).toHaveAttribute('aria-pressed','true');
  await page.locator('[data-date="2026-10-08"]').click();
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('2026.10.08');
  await expect(panel.locator('.timehub-event-card')).toContainText('Mobile presentation acceptance');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expectClean(errors.pageErrors,errors.consoleErrors);
 });
}
for(const width of [1076,1440]) test(`${width}px desktop preserves docked calendar, inspector and rail`,async({page},info)=>{
 const errors=await boot(page,width);
 await expect(page.getByTestId('calendar-main-stage')).toHaveAttribute('data-calendar-workspace','docked');
 await expect(page.locator('.calendar-inspector-sheet')).toHaveCount(0);
 await expect(page.locator('.calendar-utility-rail')).toBeVisible();
 const card=await page.locator('.timehub-calendar-card').boundingBox(), panel=await page.locator('#calendar-utility-panel').boundingBox(), rail=await page.locator('.calendar-utility-rail').boundingBox();
 expect(card!.x+card!.width).toBeLessThanOrEqual(panel!.x+1);
 expect(panel!.x+panel!.width).toBeLessThanOrEqual(rail!.x+1);
 for(const name of ['身體','生活','日程']) {await page.getByRole('button',{name,exact:true}).click();await expect(page.locator('#calendar-utility-panel')).toContainText('2026.10.08');}
 await page.getByRole('button',{name:'下個月'}).click();await expect(page.locator('.cal-month-label')).toContainText('2026年11月');
 await page.getByRole('button',{name:'上個月'}).click();
 await page.locator('[data-date="2026-10-09"]').click();
 await expect(page.locator('#calendar-utility-panel')).toContainText('2026.10.09');
 await waitForFonts(page);
 await page.screenshot({path:`docs/reports/evidence/calendar-mobile-presentation/${width}-${info.project.name}-desktop.png`});
 expectClean(errors.pageErrors,errors.consoleErrors);
});

test('container transitions keep exactly one inspector and preserve date', async({page})=>{
 const errors=await boot(page,390);
 await page.locator('[data-date="2026-10-08"]').click();
 for(const width of [430,767,768,1023,1024,1076,1440,390]) {
  await page.setViewportSize({width,height:900});
  await expect(page.locator('#calendar-utility-panel')).toHaveCount(1);
  const stage=page.getByTestId('calendar-main-stage');
  await expect.poll(()=>stage.getAttribute('data-calendar-workspace')).toBe(width>=1024?'docked':'sheet');
  await expect(page.locator('.calendar-inspector-modal')).toHaveCount(width>=1024?0:1);
  await expect(page.locator('#calendar-utility-panel')).toContainText('2026.10.08');
  expect((await gridGeometry(page)).columns).toBe(7);
 }
 await page.setViewportSize({width:1076,height:900});
 await page.addStyleTag({content:'#app.app--calendar-wide {width:430px !important;max-width:430px !important;}'});
 await expect(page.getByTestId('calendar-main-stage')).toHaveAttribute('data-calendar-workspace','sheet');
 await expect(page.locator('.calendar-utility-rail')).toHaveCount(0);
 await expect(page.locator('#calendar-utility-panel')).toHaveCount(1);
 const tabs=page.locator('#calendar-utility-panel').getByRole('navigation',{name:'日曆工具'});
 await tabs.getByRole('button',{name:'日程',exact:true}).focus();
 await page.keyboard.press('ArrowRight');
 await expect(page.locator('#calendar-utility-panel')).toHaveAttribute('data-utility','anniversary');
 await expect(tabs.getByRole('button',{name:'紀念日',exact:true})).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(page.locator('#calendar-utility-panel')).toHaveCount(0);
 await expect(page.locator('[data-date="2026-10-08"]')).toBeFocused();
 expectClean(errors.pageErrors,errors.consoleErrors);
});
