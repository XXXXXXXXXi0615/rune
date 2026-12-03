import { expect, test, type Page } from '@playwright/test';

const runtimeErrors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const errors: string[] = []; runtimeErrors.set(page, errors);
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console.error:${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`pageerror:${error.message}`));
  await page.addInitScript(() => {
    window.addEventListener('unhandledrejection', (event) => console.error('__UNHANDLED_REJECTION__', event.reason));
    if (sessionStorage.getItem('rune-stash-2a-seeded')) return;
    const now = Date.now();
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, theme: 'light', conversations: [], providers: [], aiRoles: {} }, version: 2 }));
    localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items: [
      { id:'a',type:'color',title:'月霧藍',value:'#5B717C',tags:['冷色'],favorite:false,createdAt:now,updatedAt:now },
      { id:'b',type:'color',title:'珊瑚月',value:'#CC785C',tags:['暖色'],favorite:false,createdAt:now,updatedAt:now },
      { id:'p',type:'palette',title:'月潮',value:'月潮',colorIds:['a','b'],tags:[],favorite:false,createdAt:now,updatedAt:now },
    ] }, version: 1 }));
    localStorage.removeItem('lunartide-rune-stash-ui-v1');
    localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({ state: { preferences: { enabled:true,manuallyHidden:false,position:{mobile:{x:.82,y:.62},tablet:{x:.82,y:.62},desktop:{x:.82,y:.62}} } }, version:5 }));
    sessionStorage.setItem('lunartide_auth_unlocked','true'); sessionStorage.setItem('lunartide_session','true'); localStorage.setItem('lunartide_update_seen_version_v1','2026.06.15'); sessionStorage.setItem('rune-stash-2a-seeded','true');
  });
});
test.afterEach(({ page }) => expect(runtimeErrors.get(page)).toEqual([]));


for (const [width,height] of [[360,800],[390,844],[430,932],[768,1024],[1024,768],[1440,900]]) for(const theme of ['light','dark'] as const) {
 test(`Color Lab density ${width} ${theme}`,async({page},testInfo)=>{
  await page.setViewportSize({width,height});await page.goto('/stash');await page.waitForSelector('#pre-splash',{state:'detached'});
  if(width>=768) await page.addStyleTag({content:'.app-content-layer{max-width:960px!important;width:100%!important}'});
  await page.evaluate(t=>document.documentElement.setAttribute('data-theme',t),theme);
  await page.getByRole('tab',{name:'色彩',exact:true}).click();
  const lab=page.getByTestId('color-lab');await expect(lab).toBeVisible();await expect(page.locator('.stash-add')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
  for(const selector of ['.stash-lab-picker','.stash-color-summary','.stash-color-primary-actions','.stash-inline-mixer']){
   const r=await page.locator(selector).boundingBox();if(r&&r.width) {expect(r.x).toBeGreaterThanOrEqual(0);expect(r.x+r.width).toBeLessThanOrEqual(width+1);}
  }
  if(width<768){
   await expect(page.getByRole('slider',{name:'色相滑桿',exact:true})).toBeVisible();
   const boxes=await page.evaluate(()=>Object.fromEntries(['summary','picker','actions','mixer'].map((key,i)=>{const r=document.querySelector(['.stash-color-summary','.stash-lab-picker','.stash-color-primary-actions','.stash-inline-mixer'][i])!.getBoundingClientRect();return [key,{y:r.y}];})));
   expect(boxes.summary.y).toBeLessThan(boxes.picker.y);expect(boxes.picker.y).toBeLessThan(boxes.actions.y);expect(boxes.actions.y).toBeLessThan(boxes.mixer.y);
   const plane=(await page.getByLabel('飽和度與明度平面').boundingBox())!;
   expect(plane.width).toBeLessThanOrEqual(320);expect(plane.height).toBeGreaterThanOrEqual(180);expect(plane.height).toBeLessThanOrEqual(220);
   if(width===390) expect(plane.y+plane.height*.6).toBeLessThan(height);
   expect(await lab.evaluate(e=>e.scrollWidth-e.clientWidth)).toBe(0);
   await page.getByRole('spinbutton',{name:'色相',exact:true}).fill('359');await expect(page.getByRole('slider',{name:'色相滑桿',exact:true})).toHaveValue('359');
   await page.getByRole('slider',{name:'色相滑桿',exact:true}).fill('100');
   await expect(page.getByRole('spinbutton',{name:'色相',exact:true})).toHaveValue('100');
   await expect(page.locator('.stash-summary-hsv')).toContainText('H 100°');
  }else if(width>=1024){await expect(page.getByRole('slider',{name:'色相滑桿',exact:true})).toBeVisible();}
  await page.getByLabel('HEX',{exact:true}).fill('#123456');
  await expect(page.locator('.stash-current-preview')).toHaveCSS('background-color','rgb(18, 52, 86)');
  await page.screenshot({timeout:30000,path:`docs/reports/stash-mobile-runtime-color-entry/${testInfo.project.name}-${width}-${theme}.png`});
  await page.getByLabel('名稱',{exact:true}).fill('Density');await page.getByRole('button',{name:'儲存顏色',exact:true}).click();
  await page.getByLabel('顏色 A',{exact:true}).fill('#000000');await page.getByLabel('顏色 B',{exact:true}).fill('#FFFFFF');await page.getByLabel('混色比例',{exact:true}).fill('50');
  await expect(page.locator('.stash-mix-result')).toContainText('#808080');
  const useResult=page.getByRole('button',{name:'使用結果',exact:true});await useResult.scrollIntoViewIfNeeded();
  if(width<768){const b=(await useResult.boundingBox())!;const dock=(await page.locator('.mobile-tab-bar').boundingBox())!;expect(b.y+b.height).toBeLessThanOrEqual(dock.y);}
  await useResult.click();await expect(page.getByLabel('HEX',{exact:true})).toHaveValue('#808080');
  await page.getByRole('tab',{name:'所有顏色',exact:true}).click();await expect(page.locator('[data-stash-id]').filter({hasText:'Density'})).toContainText('#123456');
  await page.getByRole('tab',{name:'已存配色',exact:true}).click();await expect(page.getByText('月潮',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'新增配色',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'匯入配色',exact:true})).toBeVisible();
 });
}

for(const width of [1076,1440]) test(`wide viewport ${width} narrow shell`,async({page},testInfo)=>{
 await page.setViewportSize({width,height:900});await page.goto('/stash');await page.waitForSelector('#pre-splash',{state:'detached'});
 await page.addStyleTag({content:'.app-content-layer{max-width:430px!important;width:100%!important}'});
 await page.getByRole('tab',{name:'色彩',exact:true}).click();
 const lab=page.getByTestId('color-lab');await expect(lab).toHaveCSS('display','flex');
 await expect(page.getByRole('slider',{name:'色相滑桿',exact:true})).toBeVisible();
 expect(await lab.evaluate(e=>e.scrollWidth-e.clientWidth)).toBe(0);await expect(page.locator('.stash-current-color')).toHaveCSS('display','contents');
 await expect(page.locator('.stash-add')).toHaveCount(0);await expect(page.getByRole('menu',{name:'新增素材',exact:true})).toHaveCount(0);
 await page.screenshot({path:`docs/reports/stash-mobile-runtime-color-entry/${testInfo.project.name}-${width}-narrow-shell.png`});
 await page.getByRole('tab',{name:'所有顏色',exact:true}).click();await page.getByRole('button',{name:'新增顏色',exact:true}).click();await expect(lab).toBeVisible();
 await page.getByRole('tab',{name:'已存配色',exact:true}).click();await page.getByRole('button',{name:'新增配色',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'匯入配色',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.keyboard.press('Escape');
 await page.reload();await page.waitForSelector('#pre-splash',{state:'detached'});await page.getByRole('tab',{name:'色彩',exact:true}).click();await page.getByRole('tab',{name:'所有顏色',exact:true}).click();await expect(page.locator('[data-stash-id="a"]')).toContainText('#5B717C');
});
