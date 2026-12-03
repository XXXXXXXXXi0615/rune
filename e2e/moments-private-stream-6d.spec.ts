import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
import fs from 'node:fs';
async function boot(page: Page, theme: string) {
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); if (m.text() === '__6d_reject__') errors.push('unhandledrejection'); }); page.on('pageerror', e => errors.push(e.message));
  await unlockWithDefaults(page); await page.addInitScript(() => addEventListener('unhandledrejection', () => console.debug('__6d_reject__')));
  await page.goto('/chat/moments'); await prepareInteractiveApp(page);
  await page.evaluate(theme => { const s = (window as any).__store.getState(); s.setTheme(theme); s.updateProfile({ displayName: 'User QA', avatarInitial: 'U' }); s.updatePartner({ displayName: 'Agent QA', avatarInitial: 'A' }); }, theme);
  return () => expect(errors).toEqual([]);
}
for (const width of [360,390,430,1024,1440]) for (const theme of ['light','dark']) test(`${width} ${theme}: feed hierarchy, media, identity, keyboard and Dock`, async ({page}, info) => {
  await page.setViewportSize({width,height:900}); const clean = await boot(page,theme);
  const ids = await page.evaluate(async () => {
    const store = (await import(performance.getEntriesByType('resource').map(e => e.name).reverse().find(name => name.includes('/src/features/moments/store.ts')) ?? '/src/features/moments/store.ts')).useMomentsStore;
    const blob = await (await fetch('/assets/navigation/rune-chat-moon-orb.png')).blob();
    const {savePortableAsset} = await import('/src/store/assets.ts');
    const media = await Promise.all(Array.from({length:9},async(_,order)=>({id:crypto.randomUUID(),assetId:await savePortableAsset(blob,blob.type),order,width:256,height:256})));
    const single = await store.getState().publishPost({text:'中文 111111111111111 mixed 123 https://example.com/path。',media:media.slice(0,1),visibility:'only-me'});
    const multi = await store.getState().publishPost({text:'Nine images',media,visibility:'everyone'});
    const agent = await store.getState().publishPost({text:'Agent plain body',media:[],visibility:'everyone'},'agent:current');
    return {single,multi,agent};
  });
  const user = page.locator(`[data-post-id="${ids.single}"]`), agent = page.locator(`[data-post-id="${ids.agent}"]`), multi = page.locator(`[data-post-id="${ids.multi}"]`);
  await expect(user.locator('.moment-post-identity strong')).toHaveText('User QA'); await expect(agent.locator('.moment-post-identity strong')).toHaveText('Agent QA'); await expect(agent.getByRole('button',{name:'編輯動態'})).toHaveCount(0);
  for (const post of [user,agent,multi]) {
    const author=(await post.locator('.moment-post-header').boundingBox())!, body=(await post.locator('.moment-post-body').boundingBox())!;
    expect(author.height).toBeLessThanOrEqual(72); expect(body.y-author.y-author.height).toBeGreaterThanOrEqual(0); expect(body.y-author.y-author.height).toBeLessThanOrEqual(12);
    const avatar=(await post.locator('.capsule-avatar').boundingBox())!, name=(await post.locator('.moment-post-identity').boundingBox())!; expect(name.x-avatar.x-avatar.width).toBeLessThanOrEqual(12);
    await expect(post.locator('.capsule-avatar')).toHaveCSS('width','38px'); await expect(post.locator('.moment-post-header')).toHaveCSS('padding','0px');
    for (const button of await post.locator('.moment-post-footer button').all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await expect(user.locator('.moment-post-body > p')).not.toHaveAttribute('href'); await expect(user.locator('.moment-post-body a')).toHaveCount(1); await expect(user.locator('.moment-post-body a')).toHaveAttribute('href','https://example.com/path');
  const detail=user.locator('.moment-detail-link'); await detail.focus(); await expect(detail).toBeFocused(); expect(await detail.evaluate(n=>getComputedStyle(n).outlineStyle)).not.toBe('none');
  await user.locator('.moment-post-body a').focus(); await expect(user.locator('.moment-post-body a')).toBeFocused();
  const single=(await user.locator('.moment-media-grid').boundingBox())!; expect(single.width).toBeLessThanOrEqual(320.5); await expect(multi.locator('.moment-media-cell')).toHaveCount(9);
  await user.getByRole('button',{name:'開啟圖片 1，共 1 張'}).click(); await expect(page.getByRole('dialog',{name:'圖片檢視器'})).toBeVisible(); await page.keyboard.press('Escape');
  const cover=(await page.getByTestId('moments-cover').boundingBox())!, feed=(await page.getByTestId('moments-feed').boundingBox())!; expect(feed.y-cover.y-cover.height).toBeGreaterThanOrEqual(0); expect(feed.y-cover.y-cover.height).toBeLessThanOrEqual(24); expect(Math.abs(feed.x-cover.x)).toBeLessThanOrEqual(1); expect(feed.width).toBe(cover.width);
  await expect(page.getByTestId('moon-broadcast')).toHaveCount(0); await expect(page.getByTestId('moments-board')).toHaveCount(0);
  await user.getByRole('button',{name:'刪除動態'}).scrollIntoViewIfNeeded();
  const last=(await user.locator('.moment-post-footer').boundingBox())!, dock=(await page.getByRole('navigation',{name:'主要導航'}).boundingBox())!; expect(last.y+last.height).toBeLessThanOrEqual(dock.y+2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
  if(width===390||width===1440){fs.mkdirSync('docs/reports/moments-private-6d',{recursive:true}); await page.mouse.move(0,0); await page.screenshot({path:`docs/reports/moments-private-6d/${info.project.name}-${theme}-${width}.png`}); await page.locator('.app-main').evaluate(n=>n.scrollTop=0); await page.screenshot({path:`docs/reports/moments-private-6d/${info.project.name}-${theme}-${width}-top.png`});}
  clean();
});
test('quiet empty state, existing create/edit/cancel/save/delete/reload and focus',async({page})=>{
  const clean=await boot(page,'light'); const empty=page.locator('.moments-empty-state'); await expect(empty).toBeVisible(); expect((await empty.boundingBox())!.height).toBeLessThan(260);
  await page.getByRole('button',{name:'發一條動態'}).click(); await page.getByLabel('動態內容').fill('Plain numeric 111111111111111'); await page.getByRole('button',{name:'發佈',exact:true}).click();
  const post=page.locator('.moment-post').filter({hasText:'Plain numeric'}); await expect(post).toHaveCount(1); const edit=post.getByRole('button',{name:'編輯動態'});
  await edit.click(); await page.getByLabel('動態內容').fill('cancelled'); await page.getByRole('button',{name:'取消',exact:true}).click(); await expect(edit).toBeFocused(); await expect(post).toContainText('Plain numeric');
  await edit.click(); await page.getByLabel('動態內容').fill('Plain numeric updated'); await page.getByRole('button',{name:'儲存',exact:true}).click(); await expect(edit).toBeFocused(); await expect(post).toHaveCount(1);
  await page.reload(); await prepareInteractiveApp(page); await expect(post).toContainText('updated'); await post.getByRole('button',{name:'刪除動態'}).click(); await page.getByRole('button',{name:'刪除',exact:true}).click(); await expect(page.locator('.moment-post')).toHaveCount(0); await expect(empty).toBeVisible(); clean();
});
