import { expect, test, type Page } from '@playwright/test';
const url = '/playgrounds/stash-hub/';
const mode = (p: Page, id: 'A' | 'B') => p.getByRole('tablist', { name: '布局比較' }).getByRole('tab', { name: id === 'A' ? 'A · 橫向分類' : 'B · Moon Glass Hub', exact: true });
async function reset(p: Page, id: 'A' | 'B') { await mode(p, id === 'A' ? 'B' : 'A').click(); await mode(p, id).click(); }
async function category(p: Page, id: 'A' | 'B', label: string) {
  if (id === 'A') await p.getByRole('tablist', { name: 'A 素材分類' }).getByRole('tab', { name: label, exact: true }).click();
  else await p.getByRole('group', { name: '素材分類', exact: true }).getByRole('button', { name: new RegExp(label) }).click();
}
async function themeTool(p: Page, id: 'A' | 'B') {
  if (id === 'A') { await category(p,id,'聊天外觀'); await p.getByRole('button', { name:'開啟聊天氣泡工作台 · 模擬', exact:true }).click(); }
  else { await p.getByRole('tablist',{name:'主要入口'}).getByRole('tab',{name:'創作工坊',exact:true}).click(); await p.getByRole('button',{name:/開啟模擬工作台.*聊天氣泡工作台/}).click(); }
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __iaWrites: string[]; __iaErrors: string[] };
    w.__iaWrites = []; w.__iaErrors = [];
    window.addEventListener('error', e => w.__iaErrors.push(e.message));
    window.addEventListener('unhandledrejection', e => w.__iaErrors.push(String(e.reason)));
    for (const key of ['setItem','removeItem','clear'] as const) {
      const original=Storage.prototype[key];
      Object.defineProperty(Storage.prototype,key,{configurable:true,value:function(...args:unknown[]){w.__iaWrites.push(`Storage.${key}`);return Reflect.apply(original,this,args);}});
    }
    for (const key of ['open','deleteDatabase'] as const) {
      const original=IDBFactory.prototype[key];
      Object.defineProperty(IDBFactory.prototype,key,{configurable:true,value:function(...args:unknown[]){w.__iaWrites.push(`IndexedDB.${key}`);return Reflect.apply(original,this,args);}});
    }
  });
});
test.afterEach(async ({ page }) => {
  if (page.url() !== 'about:blank') {
    expect(await page.evaluate(() => (window as unknown as { __iaWrites:string[] }).__iaWrites)).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { __iaErrors:string[] }).__iaErrors)).toEqual([]);
  }
});
for (const width of [320,375,390,430,1440]) for (const scale of ['0.85','1','1.25']) for (const theme of ['dark','light']) {
  test(`A/B ${width} ${scale} ${theme}: material, text, targets and safe bottom`, async ({ page },info) => {
    await page.setViewportSize({width,height:900}); await page.goto(url);
    await page.getByLabel('字級',{exact:true}).selectOption(scale); await page.getByLabel('顯示主題',{exact:true}).selectOption(theme);
    await page.getByRole('button',{name:'柔光背景',exact:true}).click();
    for (const layout of ['A','B'] as const) {
      await mode(page,layout).click();
      await expect(page.getByRole('heading',{name:'顏文字',exact:true})).toBeVisible();
      const input = page.getByRole('textbox',{name:'搜尋目前分類：顏文字'}); await expect(input).toBeVisible();
      const measures=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth,cards:[...document.querySelectorAll('.sh-asset-card')].map(n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,bg:getComputedStyle(n).backgroundColor};}),buttons:[...document.querySelectorAll<HTMLButtonElement>('.sh-shell button')].filter(n=>n.getClientRects().length).map(n=>({height:n.getBoundingClientRect().height,width:n.getBoundingClientRect().width})),blurred:[...document.querySelectorAll('.sh-asset-card')].map(n=>getComputedStyle(n).backdropFilter)}));
      expect(measures.overflow).toBeLessThanOrEqual(0);
      expect(measures.cards.length).toBeGreaterThan(0);
      for (const c of measures.cards) { expect(c.left).toBeGreaterThanOrEqual(0); expect(c.right).toBeLessThanOrEqual(width); expect(c.bg).not.toBe('rgba(0, 0, 0, 0)'); }
      for (const b of measures.buttons) { expect(b.height).toBeGreaterThanOrEqual(44); expect(b.width).toBeGreaterThanOrEqual(44); }
      expect(measures.blurred.every(v=>v==='none')).toBe(true);
      if (scale==='1' && (width===390||width===1440)) {
        await page.evaluate(()=>scrollTo(0,0));
        await page.screenshot({path:info.outputPath(`${layout}-${width}-${theme}.png`),fullPage:true});
      }
      if (width<=430) {
        await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
        const end=await page.locator('.sh-page-footer>span').last().boundingBox(); expect(end!.y+end!.height).toBeLessThanOrEqual(900-88);
      }
      if (layout==='B') {
        await page.getByRole('tablist',{name:'主要入口'}).getByRole('tab',{name:'創作工坊',exact:true}).click();
        const geometry=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth,art:[...document.querySelectorAll('.sh-tool-illustration')].map(n=>n.getBoundingClientRect().height),cards:[...document.querySelectorAll('.sh-tool-card')].map(n=>({width:n.getBoundingClientRect().width,right:n.getBoundingClientRect().right,blur:getComputedStyle(n).backdropFilter})),buttons:[...document.querySelectorAll('.sh-tool-body button')].map(n=>({width:n.getBoundingClientRect().width,height:n.getBoundingClientRect().height})),shellBlur:getComputedStyle(document.querySelector('.sh-shell')!).backdropFilter,navBlur:getComputedStyle(document.querySelector('.sh-navigation')!).backdropFilter,font:parseFloat(getComputedStyle(document.querySelector('.sh-tool-body h3')!).fontSize)}));
        expect(geometry.overflow).toBeLessThanOrEqual(0);expect(geometry.art).toHaveLength(2);expect(geometry.art.every(h=>h<=94)).toBe(true);
        expect(geometry.font).toBeCloseTo(14*Number(scale)*1.12,1);
        expect(geometry.shellBlur).not.toBe('none');expect(geometry.navBlur).toBe('none');
        for(const c of geometry.cards){expect(c.width).toBeGreaterThan(0);expect(c.right).toBeLessThanOrEqual(width);expect(c.blur).toBe('none');}
        for(const b of geometry.buttons){expect(b.width).toBeGreaterThanOrEqual(44);expect(b.height).toBeGreaterThanOrEqual(44);}
        if(scale==='1'&&(width===390||width===1440)){await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:info.outputPath(`B-workshop-${width}-${theme}.png`),fullPage:true});}
      }
    }
  });
}
test('four task paths are measured from identical starting states in A and B', async ({ page },info) => {
  await page.goto(url); const record: { layout:string; task:string; steps:number }[]=[];
  for (const id of ['A','B'] as const) {
    await reset(page,id); await category(page,id,'指針'); await expect(page.getByRole('heading',{name:'Rune 月光指針',exact:true})).toBeVisible(); await expect(page.locator('.sh-step-count')).toHaveText('本次操作 1 步');record.push({layout:id,task:'指針方案',steps:1});
    await reset(page,id); await category(page,id,'Prompt'); await page.getByRole('button',{name:'只看收藏',exact:true}).click(); await expect(page.getByRole('heading',{name:'工程交接檢查',exact:true})).toBeVisible(); await expect(page.getByRole('heading',{name:'月光寫作練習',exact:true})).toHaveCount(0); await expect(page.locator('.sh-step-count')).toHaveText('本次操作 2 步');record.push({layout:id,task:'收藏 Prompt',steps:2});
    await reset(page,id); await themeTool(page,id); await expect(page.getByRole('dialog',{name:'聊天氣泡工作台 · 模擬',exact:true})).toBeVisible();await expect(page.locator('.sh-step-count')).toHaveText('本次操作 2 步');record.push({layout:id,task:'工作台',steps:2});await page.keyboard.press('Escape');
    await reset(page,id); if(id==='B')await page.getByRole('tablist',{name:'主要入口'}).getByRole('tab',{name:'創作工坊',exact:true}).click();
    const note=page.locator('[aria-label="Same Moon 狀態"]'); await note.scrollIntoViewIfNeeded();await expect(note).toContainText('未接入');await expect(note).toContainText('不可安裝或啟用');await expect(note.getByRole('button')).toHaveCount(0);await expect(page.locator('.sh-step-count')).toHaveText(`本次操作 ${id==='A'?0:1} 步`);record.push({layout:id,task:'辨認未接入',steps:id==='A'?0:1});
  }
  await info.attach('measured-task-paths',{body:JSON.stringify(record,null,2),contentType:'application/json'});
});
test('search scope and favorites are honest; future features are not clickable',async({page})=>{
  await page.goto(url);await category(page,'B','Prompt');await page.getByRole('textbox',{name:'搜尋目前分類：Prompt'}).fill('Rune');await expect(page.getByRole('heading',{name:'這個分類找不到符合項目'})).toBeVisible();await page.getByRole('button',{name:'清除篩選'}).click();await expect(page.getByRole('heading',{name:'工程交接檢查'})).toBeVisible();
  await category(page,'B','指針');await expect(page.getByRole('button',{name:'只看收藏',exact:true})).toHaveCount(0);await expect(page.getByText('未安裝 · 合成',{exact:true})).toBeVisible();
  await page.getByRole('tablist',{name:'主要入口'}).getByRole('tab',{name:'創作工坊',exact:true}).click();await expect(page.locator('.sh-future').getByRole('button')).toHaveCount(0);await expect(page.locator('.sh-future')).toContainText('規劃中');
});
test('keyboard navigation, discard guard, focus return, mock save and refresh stay memory-only',async({page})=>{
  await page.goto(url);await mode(page,'B').focus();await page.keyboard.press('Home');await expect(mode(page,'A')).toHaveAttribute('aria-selected','true');await page.keyboard.press('End');await expect(mode(page,'B')).toHaveAttribute('aria-selected','true');
  await themeTool(page,'B');const dialog=page.getByRole('dialog',{name:'聊天氣泡工作台 · 模擬',exact:true});const field=dialog.getByLabel('示例名稱');await field.fill('未保存的月光');await page.keyboard.press('Escape');const warning=page.getByRole('alertdialog',{name:'放棄這次示例修改？'});await expect(warning).toBeVisible();await warning.getByRole('button',{name:'繼續編輯'}).click();await expect(field).toHaveValue('未保存的月光');await page.keyboard.press('Escape');await warning.getByRole('button',{name:'放棄並返回'}).click();await expect(dialog).not.toBeVisible();await expect(page.getByRole('button',{name:/開啟模擬工作台.*聊天氣泡工作台/})).toBeFocused();
  await page.getByRole('button',{name:/開啟模擬工作台.*聊天氣泡工作台/}).click();await expect(dialog.getByLabel('示例名稱')).toHaveValue('月光習作');await dialog.getByRole('button',{name:'模擬保存'}).click();await expect(page.locator('.sh-feedback')).toContainText('仍只存在記憶體');await page.keyboard.press('Escape');await page.reload();await expect(page.locator('.sh-step-count')).toHaveText('本次操作 0 步');await expect(page.getByRole('heading',{name:'顏文字',exact:true})).toBeVisible();
});
test('touch alternative, visible focus and reduced motion',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.emulateMedia({reducedMotion:'reduce'});await page.goto(url);
  const button=page.getByRole('group',{name:'素材分類',exact:true}).getByRole('button',{name:/指針/});await button.tap();await expect(page.getByRole('heading',{name:'指針',exact:true})).toBeVisible();await page.keyboard.press('Tab');await button.focus();expect(await button.evaluate(n=>getComputedStyle(n).outlineStyle)).not.toBe('none');expect(await button.evaluate(n=>getComputedStyle(n).transitionDuration)).toBe('0s');await page.keyboard.press('Enter');await expect(page.getByRole('heading',{name:'指針',exact:true})).toBeVisible();
});
