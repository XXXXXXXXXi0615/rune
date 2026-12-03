import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { collectErrors, expectClean, prepareInteractiveApp } from './helpers/unlock';

const OUT = resolve('artifacts/journal-feed-phase1.1');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function entry(id: string, content: string, createdAt: string, imageCount = 0) {
  return { id, kind:'diary', author:'user', content, createdAt, updatedAt:createdAt, occurredOn:'2026-08-09', origin:'user', source:'manual', tags:[], attachments:[], favorite:false, pinned:false, pinnedAt:null, isLiked:false, archived:false, aiAccess:'private', lifecycle:'active', access:'normal', visibility:{}, imageRefs:Array.from({length:imageCount},(_,index)=>({photoId:`${id}-photo-${index}`,caption:`${content} ${index + 1}`,order:index})) };
}

async function seed(page: Page) {
  const newer = entry('journal-newer','第二則動態','2026-08-09T04:40:00.000Z',3);
  const older = entry('journal-older','第一則單圖動態','2026-08-09T04:30:00.000Z',1);
  await page.addInitScript(({ entries, png }) => {
    const state = { journalWorkspaceEntries:entries, auth:{authEnabled:false}, profile:{displayName:'shuri',avatarInitial:'S',avatarColor:'user'}, userName:'shuri', partner:{displayName:'LUNARIS',avatarInitial:'L',avatarColor:'char'}, theme:'light', language:'zh-TW', settingsVersion:2, memoryEntries:[], diaryEntries:[], activityLogs:[], healthRecords:[], mealEntries:[], dietReceipts:[], sleepReceipts:[], forumPosts:[], forumReplies:[], forumNotifications:[], chatContacts:[], conversations:[], messages:[], todos:[], countdowns:[], customEvents:[], locations:[], hiddenWidgets:[], tideCheckIns:[], tidePointLedger:[] };
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data',JSON.stringify({state,version:0}));
    const photoEntries = entries.flatMap((item:any)=>item.imageRefs.map((ref:any)=>({id:ref.photoId,imageData:png,caption:ref.caption,date:'2026-08-09',time:'04:30',rotation:0,offsetX:0,offsetY:0,pinColor:'#d87c4c',aspectRatio:'portrait',createdAt:Date.now()})));
    if (!localStorage.getItem('lunartide-photo-wall')) localStorage.setItem('lunartide-photo-wall',JSON.stringify({state:{photoEntries},version:0}));
    localStorage.setItem('lunartide_update_seen_version_v1','2026.06.15');
    sessionStorage.setItem('lunartide_session','true'); sessionStorage.setItem('lunartide_auth_unlocked','true');
  }, { entries:[newer,older], png:PNG });
}

async function open(page: Page, width = 1280, height = 900) {
  await page.setViewportSize({width,height}); await seed(page); await page.goto('/journal'); await prepareInteractiveApp(page); await expect(page.locator('.jf-post-card')).toHaveCount(2);
}

test.beforeAll(async()=>{ await mkdir(OUT,{recursive:true}); });

test('single image preview is bounded; lightbox closes with Escape and restores focus', async ({page})=>{
  const errors=collectErrors(page); await open(page);
  const card=page.locator('[data-entry-id="journal-older"]'); const trigger=card.locator('.jf-image-cell');
  expect((await trigger.boundingBox())!.height).toBeLessThanOrEqual(480);
  await trigger.click(); await expect(page.getByRole('dialog',{name:'圖片預覽'})).toBeVisible();
  await expect(page.locator('.jf-lightbox-stage img')).toHaveCSS('object-fit','contain'); await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog',{name:'圖片預覽'})).toHaveCount(0); await expect(trigger).toBeFocused(); expectClean(errors.pageErrors,errors.consoleErrors);
});

test('Like is independent, filled, persisted, and can be removed', async ({page})=>{
  const errors=collectErrors(page); await open(page); const card=page.locator('[data-entry-id="journal-newer"]'); const like=card.getByRole('button',{name:'讚'});
  await like.click(); await expect(card.getByRole('button',{name:'取消讚'})).toHaveAttribute('aria-pressed','true');
  const state=await page.evaluate(()=>JSON.parse(localStorage.getItem('lunartide_data')!).state.journalWorkspaceEntries.find((item:any)=>item.id==='journal-newer'));
  expect(state.isLiked).toBe(true); expect(state.favorite).toBe(false); await page.reload(); await prepareInteractiveApp(page);
  await page.locator('[data-entry-id="journal-newer"]').getByRole('button',{name:'取消讚'}).click(); await expect(page.locator('[data-entry-id="journal-newer"]').getByRole('button',{name:'讚'})).toHaveAttribute('aria-pressed','false'); expectClean(errors.pageErrors,errors.consoleErrors);
});

test('More menu pins, replaces atomically, persists, and unpins', async ({page})=>{
  const errors=collectErrors(page); await open(page); const older=page.locator('[data-entry-id="journal-older"]');
  await older.getByRole('button',{name:'更多貼文操作'}).click(); await expect(page.getByRole('menu')).toBeVisible(); await page.getByRole('menuitem',{name:'置頂這則動態'}).click(); await expect(page.locator('.jf-post-card').first()).toHaveAttribute('data-entry-id','journal-older');
  await page.reload(); await prepareInteractiveApp(page); await expect(page.locator('.jf-post-card').first()).toHaveAttribute('data-entry-id','journal-older');
  const newer=page.locator('[data-entry-id="journal-newer"]'); await newer.getByRole('button',{name:'更多貼文操作'}).click(); await page.getByRole('menuitem',{name:'置頂這則動態'}).click(); await expect(page.getByRole('alertdialog')).toContainText('目前已有一則置頂動態'); await page.getByRole('button',{name:'取代'}).click();
  await expect(page.locator('.jf-post-card').first()).toHaveAttribute('data-entry-id','journal-newer'); expect(await page.locator('.jf-pinned-mark').count()).toBe(1);
  const pins=await page.evaluate(()=>JSON.parse(localStorage.getItem('lunartide_data')!).state.journalWorkspaceEntries.filter((item:any)=>item.pinnedAt)); expect(pins.map((item:any)=>item.id)).toEqual(['journal-newer']);
  await newer.getByRole('button',{name:'更多貼文操作'}).click(); await page.getByRole('menuitem',{name:'取消置頂'}).click(); await expect(page.locator('.jf-pinned-mark')).toHaveCount(0); expectClean(errors.pageErrors,errors.consoleErrors);
});

test('menu mouse focus is restrained; keyboard focus-visible, edit and delete remain real', async ({page})=>{
  const errors=collectErrors(page); await open(page); const more=page.locator('[data-entry-id="journal-newer"]').getByRole('button',{name:'更多貼文操作'}); await more.click();
  expect(await more.evaluate(el=>getComputedStyle(el).outlineStyle)).toBe('none'); await page.keyboard.press('Escape'); await more.focus(); expect(await more.evaluate(el=>getComputedStyle(el).outlineStyle)).not.toBe('none');
  await more.click(); await page.getByRole('menuitem',{name:'編輯'}).click(); await expect(page).toHaveURL(/\/journal\/fragments\/journal-newer$/);
  await page.goto('/journal'); await prepareInteractiveApp(page); await page.locator('[data-entry-id="journal-older"]').getByRole('button',{name:'更多貼文操作'}).click(); await page.getByRole('menuitem',{name:'刪除'}).click(); await page.getByRole('alertdialog').getByRole('button',{name:'刪除'}).click(); await expect(page.locator('[data-entry-id="journal-older"]')).toHaveCount(0); expectClean(errors.pageErrors,errors.consoleErrors);
});

test('390px media, menu, lightbox and 44px actions stay in viewport', async ({page})=>{
  const errors=collectErrors(page); await open(page,390,844); const card=page.locator('[data-entry-id="journal-older"]'); const image=card.locator('.jf-image-cell');
  expect((await image.boundingBox())!.height).toBeLessThanOrEqual(380); for(const button of await card.locator('.jf-post-actions button').all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await card.getByRole('button',{name:'更多貼文操作'}).click(); const menuBox=(await page.getByRole('menu').boundingBox())!; expect(menuBox.x).toBeGreaterThanOrEqual(0); expect(menuBox.x+menuBox.width).toBeLessThanOrEqual(390);
  await page.keyboard.press('Escape'); await image.click(); expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true); await page.screenshot({path:resolve(OUT,'journal-feed-mobile-390.png'),fullPage:true}); await page.keyboard.press('Escape'); await page.setViewportSize({width:1280,height:900}); await page.goto('/journal'); await prepareInteractiveApp(page); await page.evaluate(()=>scrollTo(0,0)); await page.screenshot({path:resolve(OUT,'journal-feed-desktop.png'),fullPage:true}); expectClean(errors.pageErrors,errors.consoleErrors);
});
