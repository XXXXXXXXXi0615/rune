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

async function openColors(page: Page, width = 1440, theme: 'light'|'dark' = 'light') {
  await page.setViewportSize({ width, height: width < 1000 ? 844 : 900 });
  await page.goto('/stash'); await page.waitForSelector('#pre-splash',{state:'detached'});
  await page.evaluate(() => history.replaceState({ usr: { stashContext: { filter: 'color', workspaceTab: 'library', scrollY: 0 } }, key: 'stash-color-test' }, '', '/stash'));
  await page.reload(); await page.waitForSelector('#pre-splash',{state:'detached'});
  // Desktop picker contract requires a wide workspace, not just a wide viewport.
  if(width>=1024) await page.addStyleTag({content:'.app-content-layer{max-width:960px!important;width:100%!important}'});
  await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
  await page.getByRole('region',{name:'色彩工作區'}).getByRole('tab',{name:'調色台'}).click();
  await expect(page.getByTestId('color-lab')).toBeVisible();
}

async function reopenColors(page: Page) {
  await page.evaluate(() => history.replaceState({ usr: { stashContext: { filter: 'color', workspaceTab: 'library', scrollY: 0 } }, key: 'stash-color-test' }, '', '/stash'));
  await page.reload(); await page.waitForSelector('#pre-splash',{state:'detached'});
}

test('Arc picker pointer, keyboard/numeric fallback, HEX and named/unnamed saves persist', async ({ page }) => {
  await openColors(page);
  const hue = page.getByRole('spinbutton',{name:'色相',exact:true}); const before = Number(await hue.inputValue());
  const hueSlider = page.getByRole('slider',{name:'色相滑桿'}); await hueSlider.scrollIntoViewIfNeeded(); await hueSlider.fill('220');
  await expect.poll(async()=>Number(await hue.inputValue())).not.toBe(before);
  const plane = page.getByLabel('飽和度與明度平面'); await plane.scrollIntoViewIfNeeded(); const planeBox = await plane.boundingBox();
  await page.mouse.move(planeBox!.x + planeBox!.width * .8, planeBox!.y + planeBox!.height * .2); await page.mouse.down(); await page.mouse.up();
  expect(Number(await page.getByRole('spinbutton',{name:'飽和度',exact:true}).inputValue())).toBeGreaterThan(70);
  await page.getByLabel('HEX').fill('#123456'); await page.getByLabel('名稱').fill('深海藍'); await page.getByLabel('標籤').fill('深色, 海'); await page.getByRole('button',{name:'儲存顏色'}).click();
  await page.getByLabel('HEX').fill('#ABCDEF'); await page.getByRole('button',{name:'儲存顏色'}).click();
  await reopenColors(page); await page.getByRole('tab',{name:'所有顏色'}).click();
  await expect(page.locator('[data-stash-id]').filter({hasText:'深海藍'})).toContainText('#123456');
  await expect(page.locator('[data-stash-id]').filter({hasText:'#ABCDEF'})).toBeVisible();
});

test('mixer uses canonical result, library preference reloads, copy and palette work', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read','clipboard-write']);
  await openColors(page,430,'dark');
  await page.getByLabel('顏色 A').fill('#000000'); await page.getByLabel('顏色 B').fill('#FFFFFF'); await page.getByLabel('混色比例').fill('50');
  await expect(page.locator('.stash-mix-result')).toContainText('#808080'); await page.getByRole('button',{name:'使用結果'}).click(); await expect(page.getByLabel('HEX')).toHaveValue('#808080'); await page.getByRole('button',{name:'儲存顏色'}).click();
  await page.getByRole('tab',{name:'所有顏色'}).click(); await page.getByRole('button',{name:'緊湊'}).click(); await expect(page.locator('.stash-color-library')).toHaveClass(/is-compact/);
  const card=page.locator('[data-stash-id="a"]'); await card.click(); if(browserName==='chromium') expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe('#5B717C');
  await card.getByRole('button',{name:'更多操作'}).click(); await page.getByRole('menuitem',{name:'加入混色器 A'}).click(); await expect(page.getByLabel('顏色 A')).toHaveValue('#5b717c');
  await page.getByRole('region',{name:'色彩工作區'}).getByRole('tab',{name:'已存配色'}).click(); await expect(page.getByText('月潮',{exact:true})).toBeVisible(); await expect(page.getByRole('button',{name:'複製 CSS 變數'})).toBeVisible();
  await reopenColors(page); await page.getByRole('tab',{name:'所有顏色'}).click(); await expect(page.locator('.stash-color-library')).toHaveClass(/is-compact/);
});

test('responsive light/dark matrix is overflow-safe and Pet avoids critical regions', async ({ page }, testInfo) => {
  for (const width of [390,430,1440]) for (const theme of ['light','dark'] as const) {
    await openColors(page,width,theme);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const pickerNode=page.locator('.stash-arc-color-picker');
    await expect.poll(async()=>pickerNode.evaluate((node)=>node.getBoundingClientRect().width)).toBeLessThanOrEqual(320);
    const picker=await pickerNode.boundingBox(); expect(picker!.width).toBeGreaterThanOrEqual(200);
    await expect.poll(async()=>page.evaluate(()=>{const pet=document.querySelector<HTMLElement>('.companion-pet');if(!pet)return false;const a=pet.getBoundingClientRect();return Array.from(document.querySelectorAll<HTMLElement>('.stash-header,.stash-arc-color-picker,.stash-current-color,.stash-inline-mixer')).some((node)=>{const b=node.getBoundingClientRect();return a.right>b.left&&a.left<b.right&&a.bottom>b.top&&a.top<b.bottom})})).toBe(false);
    await page.screenshot({path:`artifacts/rune-stash-2a-${width}-${theme}-${testInfo.project.name}.png`,fullPage:false,animations:'disabled'});
  }
});
