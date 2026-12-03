import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

// Deterministic external translator mutation, not a claim of native Chrome Translate.
async function translateText(page: Page) {
  return page.locator('.tw-rulebook').evaluate(root => {
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);const nodes:Text[]=[];
    while(walker.nextNode()) { const node=walker.currentNode as Text;if(node.textContent?.trim() && !node.parentElement?.closest('select,option,script,style,font,[translate="no"]'))nodes.push(node); }
    for(const node of nodes){const outer=document.createElement('font');outer.setAttribute('data-translator-fixture','true');const inner=document.createElement('font');inner.textContent=node.textContent;outer.append(inner);node.parentNode!.replaceChild(outer,node);}
    return nodes.length;
  });
}
for(const width of [360,390,430,1024,1440]) for(const translated of [false,true]) {
 test(`${width} ${translated?'external translation mutation':'normal'} lifecycle`,async({page},info)=>{
  test.setTimeout(120000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{(window as any).__rulebookErrors=[];window.addEventListener('unhandledrejection',e=>(window as any).__rulebookErrors.push(String(e.reason)));const original=console.error;console.error=(...args)=>{(window as any).__rulebookErrors.push(args.map(String).join(' '));original(...args);};});
  await page.setViewportSize({width,height:width<500?844:900});await unlockWithDefaults(page);await page.goto('/');await expect(page.locator('#pre-splash')).toHaveCount(0,{timeout:20000});await page.getByRole('link',{name:'查看今日活動詳情'}).click();
  const tasks=page.locator('summary').filter({hasText:'今日任務與規則'});
  await tasks.click();
  const opener=page.getByRole('button',{name:'查看規則簿'});
  for(let i=0;i<10;i++){
   await opener.press('Enter');const dialog=page.getByRole('dialog',{name:'規則簿'});await expect(dialog).toBeVisible();await expect(dialog).toBeFocused();
   if(translated)expect(await translateText(page)).toBeGreaterThan(0);
   await dialog.locator('.tw-rulebook-disclosure').click();await expect(dialog.locator('.tw-rulebook-disclosure')).toHaveAttribute('aria-expanded','true');await expect(dialog.locator('.tw-rulebook-disclosure')).toContainText('收起可調設定');
   if(translated)await translateText(page);
   await dialog.getByRole('slider',{name:'規則簿後果強度'}).fill('4');await expect(dialog.locator('output')).toHaveText('★★★★☆');
   await dialog.getByRole('slider',{name:'規則簿後果強度'}).fill('3');await expect(dialog.locator('output')).toHaveText('★★★☆☆');
   await dialog.locator('.tw-rulebook-disclosure').click();await expect(dialog.locator('.tw-rulebook-disclosure')).toHaveAttribute('aria-expanded','false');
   for(const name of ['審核紀錄','後果帳簿','規則']) {await dialog.getByRole('button',{name,exact:true}).click();if(translated)await translateText(page);}
   if(i===0 && (width===390 || width===1440))await page.screenshot({path:`docs/reports/tidewatch-rulebook-dom-mutation/${info.project.name}-${width}-${translated?'translator-fixture':'normal'}.png`});
   if(i%2)await page.keyboard.press('Escape');else await dialog.locator('.tw-rulebook-close').click();
   await expect(dialog).toHaveCount(0);await expect(opener).toBeFocused();
  }
  await page.getByRole('tab',{name:'Rune',exact:true}).click();await expect(page.getByRole('tabpanel',{name:'Rune'})).toBeVisible();await page.getByRole('tab',{name:'你',exact:true}).click();await tasks.click();
  await opener.press('Enter');if(translated)await translateText(page);
  // Real history navigation unmounts the open portal without a forced click through its scrim.
  await page.goBack();await expect(page.locator('.tw-rulebook-layer')).toHaveCount(0);await page.goForward();await expect(page.locator('#pre-splash')).toHaveCount(0,{timeout:20000});await tasks.click();await expect(opener).toBeVisible();await opener.press('Enter');await expect(page.getByRole('dialog',{name:'規則簿'})).toBeFocused();await page.keyboard.press('Escape');await expect(opener).toBeFocused();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
  expect(errors).toEqual([]);expect(await page.evaluate(()=>(window as any).__rulebookErrors)).toEqual([]);
 });
}
