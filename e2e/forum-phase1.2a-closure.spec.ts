import { test, expect, type Locator, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const shot=(name:string)=>`e2e-screenshots/forum-phase1.2a-${name}.png`;
const intersects=(a:DOMRect,b:DOMRect)=>a.right>b.left&&a.left<b.right&&a.bottom>b.top&&a.top<b.bottom;
async function noOverlap(a:Locator,b:Locator){if(await a.isVisible().catch(()=>false)&&await b.isVisible().catch(()=>false)){const [ar,br]=await Promise.all([a.boundingBox(),b.boundingBox()]);expect(ar&&br?intersects(ar as DOMRect,br as DOMRect):false).toBe(false);}}
async function boot(page:Page,path:string){await page.goto(path);await prepareInteractiveApp(page);}

test('1.2A canonical title, visible title input, author trigger and safe geometry',async({page})=>{
  const errors=collectErrors(page);await unlockWithDefaults(page);await page.setViewportSize({width:1440,height:1000});await boot(page,'/journal/new');
  const title=page.locator('#forum-title-input');await expect(title).toHaveAttribute('placeholder','這篇帖子想說什麼？');
  for(const theme of ['light','dark']){await page.evaluate((value)=>document.documentElement.dataset.theme=value,theme);const css=await title.evaluate((node)=>{const s=getComputedStyle(node);return{background:s.backgroundColor,border:s.borderTopWidth,color:s.color,placeholder:getComputedStyle(node,'::placeholder').color,height:node.getBoundingClientRect().height,opacity:s.opacity}});expect(css.border).not.toBe('0px');expect(css.height).toBeGreaterThanOrEqual(44);expect(css.opacity).toBe('1');expect(css.background).not.toBe('rgba(0, 0, 0, 0)');}
  await title.focus();await expect(title).toBeFocused();await title.fill('1.2A Canonical Title');await page.locator('#forum-composer-content').fill('短正文');
  await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
  await page.screenshot({path:shot('create'),fullPage:true});await page.getByRole('button',{name:'發布',exact:true}).click();
  await expect(page.getByRole('heading',{level:1,name:'1.2A Canonical Title'})).toBeVisible();await expect(page.getByRole('navigation',{name:'麵包屑'})).toContainText('1.2A Canonical Title');await expect(page).toHaveTitle(/1\.2A Canonical Title/);
  const author=page.locator('.jf-post-author-trigger').last();await author.click();await expect(page.getByRole('dialog',{name:/論壇資料/})).toBeVisible();await page.keyboard.press('Escape');await expect(author).toBeFocused();
  await page.screenshot({path:shot('thread'),fullPage:true});await page.reload();await prepareInteractiveApp(page);await expect(page.getByRole('heading',{level:1,name:'1.2A Canonical Title'})).toBeVisible();
  expectClean(errors.pageErrors,errors.consoleErrors);
});

test('1.2A dedicated nested reply mention persists once and opens canonical profile',async({page})=>{
  const errors=collectErrors(page);await unlockWithDefaults(page);await boot(page,'/journal/new');await page.locator('#forum-title-input').fill('Nested Mention');await page.locator('#forum-composer-content').fill('plain');await page.getByRole('button',{name:'發布',exact:true}).click();
  await page.locator('#jf-reply-textarea').fill('root reply');await page.getByRole('button',{name:'送出回覆'}).click();const root=page.locator('.jf-comment--root').first();await root.getByRole('button',{name:'回覆',exact:true}).click();
  const nested=root.getByRole('textbox',{name:'回覆內容'});await nested.fill('@lu');await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);await expect(page.getByRole('option').filter({hasText:'@lunaris'})).toBeVisible();await nested.press('Enter');await root.getByRole('button',{name:'回覆',exact:true}).last().click();
  await expect(root.getByRole('button',{name:'@lunaris'})).toBeVisible();const state=await page.evaluate(()=>JSON.parse(localStorage.getItem('lunartide_data')||'{}').state);const entry=state.journalWorkspaceEntries.find((item:{title?:string})=>item.title==='Nested Mention');const child=entry.comments.find((item:{parentId?:string})=>item.parentId);expect(child.mentions).toEqual([{identityId:'lunaris',handleSnapshot:'lunaris',displayNameSnapshot:'智能體'}]);expect(state.forumNotifications.filter((item:{type:string;replyId:string})=>item.type==='mention'&&item.replyId===child.id)).toHaveLength(1);
  await page.reload();await prepareInteractiveApp(page);const mention=page.getByRole('button',{name:'@lunaris'});await expect(mention).toBeVisible();await mention.click();await expect(page.getByRole('dialog',{name:/智能體 的論壇資料/})).toBeVisible();await page.keyboard.press('Escape');await expect(mention).toBeFocused();expectClean(errors.pageErrors,errors.consoleErrors);
});

test('1.2A board header/mobile safe areas and screenshots',async({page})=>{const errors=collectErrors(page);await unlockWithDefaults(page);for(const viewport of [{width:1440,height:1000},{width:1024,height:820},{width:390,height:844}]){await page.setViewportSize(viewport);await boot(page,'/journal');const header=page.locator('.forum-home-header');for(const utility of ['.moon-glass-clock','.focus-island','.companion-pet'])await noOverlap(header,page.locator(utility));expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);if(viewport.width===1440)await page.screenshot({path:shot('board'),fullPage:true});if(viewport.width===390)await page.screenshot({path:shot('mobile'),fullPage:true});}expectClean(errors.pageErrors,errors.consoleErrors);});
