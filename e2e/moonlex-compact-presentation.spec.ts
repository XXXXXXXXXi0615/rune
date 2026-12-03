import { test, expect, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

// Optional deterministic QA assets: original configured Google Fonts, cached outside the repo.
// No assertions or Production files are changed by this test-only network fixture.
test.beforeEach(async ({ page, baseURL }) => {
  const directory = process.env.MOONLEX_P1_FONT_CACHE;
  if (!directory) return;
  const cache = JSON.parse(readFileSync(`${directory}/manifest.json`, 'utf8')) as { css: string; files: Record<string, string> };
  await page.route(`${baseURL}/moonlex`, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/<link[^>]+rel="preconnect"[^>]*>/g, '');
    await route.fulfill({ response, body });
  });
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: readFileSync(cache.css) }));
  await page.route('https://fonts.gstatic.com/**', async (route) => {
    const path = cache.files[route.request().url()];
    if (!path) { await route.abort('failed'); return; }
    await route.fulfill({ contentType: path.endsWith('.woff2') ? 'font/woff2' : 'font/ttf', body: readFileSync(path) });
  });
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({ contentType: 'text/event-stream', body: ': isolated telemetry fixture\n\n' }));
});


const KEY = 'lunartide-moonlex-v1';
const ja = { id:'compact-ja', language:'ja', term:'木漏れ日', reading:'こもれび', meanings:['葉隙間的陽光'], example:'木漏れ日が揺れる。', exampleTranslation:'葉隙陽光輕輕搖曳。' };
const jaLong = { id:'compact-ja-long', language:'ja', term:'国際宇宙研究共同開発機構', reading:'こくさいうちゅうけんきゅうきょうどうかいはつきこう', meanings:['完整保留第一個長詞義，不能因為卡片縮小而省略內容。','第二個詞義也必須完整顯示，保持原有資料順序。'], example:'これは読みやすさを検証するために書いた長い例文で、最後の文字まで表示します。', exampleTranslation:'這是為驗證完整顯示而撰寫的長例句翻譯，從開頭到最後一個字都不能裁切或省略。' };
const en = { id:'compact-en', language:'en', term:'linger', phonetic:'/ˈlɪŋɡə/', meanings:['逗留；縈繞'], example:'The warmth lingered.', exampleTranslation:'暖意仍然縈繞。' };
const enLong = { id:'compact-en-long', language:'en', term:'pneumonoultramicroscopicsilicovolcanoconiosis', phonetic:'/a deliberately long complete phonetic transcription/', meanings:['長英文詞彙的完整詞義，保留空間與所有標點。','第二個完整詞義不應消失。'], example:'This original sentence checks whether every word remains visible when the card becomes narrower and the preferred text size increases.', exampleTranslation:'這段原創翻譯用來確認窄螢幕與放大字級時，所有文字都能完整換行，而不被隱藏在卡片或 Dock 後面。' };
const fixture = { version:2, state:{ schemaVersion:2, entries:[ja,jaLong,en,enLong].map((entry,index)=>({ ...entry, tags:['synthetic'], difficulty:2, mastery:'learning', favorite:false, notes:'preserve original note', source:{type:'manual'}, createdAt:1700000000000+index, updatedAt:1700000000000+index })), practiceRecords:[{ id:'old-review', vocabularyId:'compact-ja', reviewedAt:1700000000000, result:'good', mode:'flip' }], selectedEntryId:ja.id, languageFilter:'all', practiceDifficulty:2 } };

async function boot(page: Page, width = 390, theme = 'dark', raw = JSON.stringify(fixture), fail = false) {
  const errors: string[] = [];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console', e=>{if(e.type()==='error')errors.push(e.text());});
  await unlockWithDefaults(page);
  await page.addInitScript(({raw,fail})=>{
    if(!sessionStorage.getItem('compact-fixture')){localStorage.setItem('lunartide-moonlex-v1',raw);sessionStorage.setItem('compact-fixture','true');}
    if(fail){const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='lunartide-moonlex-v1')throw new DOMException('Synthetic quota failure','QuotaExceededError');return set.call(this,k,v);};}
  },{raw,fail});
  await page.setViewportSize({width,height:1000});
  await page.goto('/moonlex'); await prepareInteractiveApp(page);
  if(await page.locator('html').getAttribute('data-theme')!==theme)await page.getByRole('button',{name:theme==='light'?'切換至淺色模式':'切換至深色模式'}).click();
  await expect(page.getByTestId('moonlex-page')).toBeVisible();
  if(process.env.MOONLEX_P1_FONT_CACHE){await expect.poll(()=>page.evaluate(()=>[...document.fonts].some(face=>face.status==='loaded'))).toBe(true);}
  await page.evaluate(()=>document.fonts.ready);
  return errors;
}
const data = (page: Page)=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).state,KEY);
const rawBytes = (page: Page)=>page.evaluate(key=>localStorage.getItem(key),KEY);
async function openFilters(page: Page) { await page.getByRole('button',{name:'篩選條件',exact:true}).click(); await expect(page.locator('#moonlex-filter-panel')).toBeVisible(); }
async function geometry(page: Page) {
  return page.evaluate(()=>{
    const card=document.querySelector<HTMLElement>('.moonlex-active-card')!, word=card.querySelector<HTMLElement>('.moonlex-active-term strong')!;
    const rect=(e:Element)=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
    const main=document.querySelector<HTMLElement>('.app-main')!, toolbar=document.querySelector('.moonlex-command-bar')!;
    const content=card.querySelector<HTMLElement>('.moonlex-card-content')!;
    const rgba=(color:string)=>{const c=document.createElement('canvas');c.width=c.height=1;const x=c.getContext('2d')!;x.fillStyle=color;x.fillRect(0,0,1,1);return [...x.getImageData(0,0,1,1).data];};
    const luminance=(rgb:number[])=>rgb.slice(0,3).map(v=>{const c=v/255;return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4);}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    const bg=rgba(getComputedStyle(content).backgroundColor), fg=rgba(getComputedStyle(content).color);
    const contrasts=[0,255].map(under=>{const b=bg.map((v,i)=>i<3?v*bg[3]/255+under*(1-bg[3]/255):255);const l1=luminance(fg),l2=luminance(b);return(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);});
    const ranges=[...card.querySelectorAll('.moonlex-active-term strong,.moonlex-active-term small,.moonlex-active-meaning,q,p')].flatMap(el=>{const range=document.createRange();range.selectNodeContents(el);return [...range.getClientRects()].filter(r=>r.width>0).map(r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom}));});
    const readability=[content,document.querySelector('.moonlex-hero')!,document.querySelector('.moonlex-stats')!].map(surface=>{
      const b=rgba(getComputedStyle(surface).backgroundColor),f=rgba(getComputedStyle(surface).color);
      return {surface:surface.className,ratios:[0,255].map(under=>{const composed=b.map((v,i)=>i<3?v*b[3]/255+under*(1-b[3]/255):255);const l1=luminance(f),l2=luminance(composed);return(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);})};
    });
    const fonts=[...document.fonts].map(face=>({family:face.family,status:face.status,weight:face.weight}));
    const glass=card.querySelector<HTMLElement>('.moonlex-card-glass')!;
    return {readability,fonts,card:rect(card),word:rect(word),content:rect(content),wordFont:parseFloat(getComputedStyle(word).fontSize),wordBase:parseFloat(word.style.getPropertyValue('--moonlex-word-base')),main:rect(main),toolbar:rect(toolbar),navigation:rect(card.querySelector('.moonlex-card-navigation')!),bodyScroll:document.scrollingElement!.scrollTop,overflow:document.documentElement.scrollWidth-innerWidth,appOverflow:main.scrollWidth-main.clientWidth,ranges,contrasts,glassBg:getComputedStyle(glass).backgroundColor,backdrop:getComputedStyle(glass).backdropFilter,scale:getComputedStyle(document.documentElement).getPropertyValue('--font-scale'),paddingTop:getComputedStyle(main).scrollPaddingTop};
  });
}

for(const width of [320,375,390,430,1440]) for(const theme of ['light','dark']) {
  test(`${width} ${theme}: density, scales, wallpaper, complete Japanese and English`,async({page},info)=>{
    const errors=await boot(page,width,theme);
    const original=await data(page);
    await expect(page.getByRole('button',{name:'篩選條件'})).toHaveAttribute('aria-expanded','false');
    await expect(page.locator('.moonlex-active-card')).toBeVisible();
    const samples=[];
    // High-frequency, opposite-luminance wallpaper behind the real learning surface.
    await page.evaluate(()=>{const main=document.querySelector<HTMLElement>('.app-main')!;main.style.background='repeating-conic-gradient(white 0% 25%, black 0% 50%) 0 0 / 24px 24px';});
    for(const scale of [1,.85,1.25]) {
      await page.evaluate(scale=>document.documentElement.style.setProperty('--font-scale',String(scale)),scale);
      await page.locator('.moonlex-active-card').scrollIntoViewIfNeeded();
      await expect.poll(async()=>Math.abs((await geometry(page)).wordFont/(await geometry(page)).wordBase-scale)).toBeLessThan(.02);
      const g=await geometry(page); samples.push({kind:'short-ja',scale,...g});
      expect(g.overflow).toBe(0);expect(g.appOverflow).toBe(0);expect(g.bodyScroll).toBe(0);
      expect(g.wordFont).toBeGreaterThanOrEqual(40*scale-.1);expect(g.wordFont).toBeLessThanOrEqual(64*scale+.1);
      expect(g.card.height).toBeLessThan(400*scale+70);
      if(scale===1){expect(g.card.height).toBeGreaterThanOrEqual(280);expect(g.card.height).toBeLessThanOrEqual(360);}
      expect(Math.min(...g.contrasts)).toBeGreaterThanOrEqual(4.5);
      for(const surface of g.readability)expect(Math.min(...surface.ratios),surface.surface).toBeGreaterThanOrEqual(4.5);
      expect(g.backdrop).not.toBe('none');
      await expect(page.locator('.moonlex-active-term ruby rt')).toHaveText(ja.reading);
      await expect(page.locator('.moonlex-active-term small')).toHaveText(ja.reading);
      for(const r of g.ranges){expect(r.left).toBeGreaterThanOrEqual(g.content.left-1);expect(r.right).toBeLessThanOrEqual(g.content.right+1);expect(r.top).toBeGreaterThanOrEqual(g.card.top-1);expect(r.bottom).toBeLessThanOrEqual(g.card.bottom+1);}
      await page.screenshot({path:info.outputPath(`${width}-${theme}-${scale}-short.png`),animations:'disabled'});
    }
    for(const [index,entry] of [[1,jaLong],[3,enLong]] as const) {
      await page.locator('.moonlex-card-rail button').nth(index).click();
      await page.waitForTimeout(450); // Complete the deliberate reveal before manually reading a long card.
      await expect(page.locator('.moonlex-active-meaning')).toHaveText(entry.meanings.join(' · '));
      for(const scale of [.85,1,1.25]){
        await page.evaluate(scale=>document.documentElement.style.setProperty('--font-scale',String(scale)),scale);
        await page.locator('.moonlex-card-navigation').scrollIntoViewIfNeeded();
        const g=await geometry(page);samples.push({kind:entry.language,scale,...g});writeFileSync(info.outputPath('geometry.json'),JSON.stringify(samples,null,2));
        expect(g.appOverflow).toBe(0);expect(g.overflow).toBe(0);expect(g.bodyScroll).toBe(0);
        expect(g.wordFont).toBeGreaterThanOrEqual((entry.language==='ja'?40:32)*scale-.1);
        for(const r of g.ranges){expect(r.left).toBeGreaterThanOrEqual(g.content.left-1);expect(r.right).toBeLessThanOrEqual(g.content.right+1);expect(r.top).toBeGreaterThanOrEqual(g.card.top-1);expect(r.bottom).toBeLessThanOrEqual(g.card.bottom+1);}
        expect(g.card.height).toBeGreaterThan(360);
        expect(g.navigation.bottom).toBeLessThanOrEqual(g.main.bottom+1);
        expect(g.navigation.top).toBeGreaterThanOrEqual(g.toolbar.bottom-1);
        await expect(page.locator('.moonlex-active-card q')).toHaveText(entry.example);
        await expect(page.locator('.moonlex-active-card p')).toHaveText(entry.exampleTranslation);
      }
      await page.screenshot({path:info.outputPath(`${width}-${theme}-${entry.language}-long.png`),animations:'disabled'});
    }
    await openFilters(page);
    for(const label of ['今天','全部','收藏','學習中'])await expect(page.getByRole('tab',{name:label,exact:true})).toBeVisible();
    await expect(page.getByRole('combobox',{name:'難度',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'篩選條件'}).press('Escape');
    await expect(page.locator('#moonlex-filter-panel')).toBeHidden(); // Escape is handled by the disclosure owner.
    await page.getByRole('button',{name:'篩選條件'}).focus();
    await expect(page.getByRole('button',{name:'篩選條件'})).toBeFocused();
    const targets=await page.locator('.moonlex-command-bar button,.moonlex-active-card button').evaluateAll(elements=>elements.filter(e=>e.getClientRects().length).map(e=>({width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height})));
    for(const r of targets){expect(r.width).toBeGreaterThanOrEqual(44);expect(r.height).toBeGreaterThanOrEqual(44);}
    const after=await data(page);expect(after.entries).toEqual(original.entries);expect(after.practiceRecords).toEqual(original.practiceRecords);
    writeFileSync(info.outputPath('geometry.json'),JSON.stringify(samples,null,2));
    expect(errors).toEqual([]);
  });
}

test('favorites, navigation, swipe, focus and reduced motion retain canonical data semantics',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  const errors=await boot(page,390);
  const before=await data(page);
  await page.getByRole('button',{name:'下一個',exact:true}).focus();await page.keyboard.press('Enter');
  await expect(page.locator('.moonlex-active-term ruby rt')).toHaveText(jaLong.reading);
  await page.keyboard.press('ArrowLeft');await expect(page.locator('.moonlex-active-term ruby rt')).toHaveText(ja.reading);
  const word=await page.locator('.moonlex-active-term strong').boundingBox();
  await page.mouse.move(word!.x+word!.width*.8,word!.y+word!.height*.7);await page.mouse.down();await page.mouse.move(word!.x-word!.width*.3,word!.y+word!.height*.7,{steps:10});await page.mouse.up();
  await expect(page.locator('.moonlex-active-term ruby rt')).toHaveText(jaLong.reading);
  await page.getByRole('button',{name:'收藏',exact:true}).click();
  expect((await data(page)).entries.find((e:{id:string})=>e.id===jaLong.id).favorite).toBe(true);
  await page.getByRole('button',{name:'取消收藏',exact:true}).click();
  const after=await data(page);expect(after.practiceRecords).toEqual(before.practiceRecords);
  expect(after.entries.map((e:{updatedAt:number})=>({...e,updatedAt:0}))).toEqual(before.entries.map((e:{updatedAt:number})=>({...e,updatedAt:0})));
  expect(errors).toEqual([]);
});

for(const kind of ['v1','v3','unknown','corrupt','write-failure'])test(`P0-B ${kind}: visible read-only notice and original bytes retained`,async({page})=>{
  const raw=kind==='corrupt'?'{bad-json':JSON.stringify({...fixture,version:kind==='v1'?1:kind==='v3'?3:kind==='unknown'?99:2});
  const errors=await boot(page,390,'dark',raw,kind==='write-failure');
  if(kind==='write-failure')await page.getByRole('button',{name:'收藏',exact:true}).click();
  await expect(page.getByTestId('moonlex-safety-notice')).toContainText('目前為唯讀');
  if(kind==='write-failure'){await expect(page.getByTestId('moonlex-safety-notice')).toContainText('儲存未完成');await expect(page.getByRole('button',{name:'收藏',exact:true})).toBeDisabled();}
  await expect(page.getByRole('button',{name:'新增詞彙',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'EN',exact:true})).toBeDisabled();
  await openFilters(page);await expect(page.getByRole('combobox',{name:'難度'})).toBeDisabled();
  expect(await rawBytes(page)).toBe(raw);await page.reload();await prepareInteractiveApp(page);expect(await rawBytes(page)).toBe(raw);
  expect(errors).toEqual([]);
});

// Deliberate transitions must reveal the actual word, without the test scrolling it.
const shortTransitionFixture = {
  ...fixture,
  state: { ...fixture.state, practiceRecords: [], selectedEntryId: 'reveal-0',
    entries: [0, 1, 2].map(index => ({ ...fixture.state.entries[0], ...ja, id: `reveal-${index}`, term: ['安らぎ', '木漏れ日', '余韻'][index], updatedAt: 1700000000000 + index })) },
};
async function readingPosition(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector<HTMLElement>('.app-main')!;
    const rect = (selector: string) => { const r = document.querySelector(selector)!.getBoundingClientRect(); return { top:r.top, bottom:r.bottom, left:r.left, right:r.right }; };
    const viewport = main.getBoundingClientRect();
    const dock = rect('.mobile-tab-bar');
    const toolbar = rect('.moonlex-command-bar');
    const word = rect('.moonlex-active-term strong');
    return { word, toolbar, dock, main: {top:viewport.top,bottom:viewport.bottom,left:viewport.left,right:viewport.right}, scrollTop:main.scrollTop, bodyScroll:document.scrollingElement!.scrollTop,
      visible:word.top >= Math.max(viewport.top, toolbar.bottom) && word.bottom <= Math.min(viewport.bottom,dock.top) && word.left >= viewport.left && word.right <= viewport.right };
  });
}
async function expectRevealed(page: Page) {
  await expect.poll(async () => (await readingPosition(page)).visible).toBe(true);
  expect((await readingPosition(page)).bodyScroll).toBe(0);
}
for (const width of [320,375,390,430,1440]) {
  test(`${width} short viewport: deliberate middle and final card reveal across themes/scales`, async ({page}, info) => {
    const errors = await boot(page,width,'dark',JSON.stringify(shortTransitionFixture));
    await page.setViewportSize({width,height:740});
    const original = await data(page);
    const measurements = [];
    for (const theme of ['dark','light']) {
      if (await page.locator('html').getAttribute('data-theme') !== theme) await page.getByRole('button',{name:theme==='light'?'切換至淺色模式':'切換至深色模式'}).click();
      for (const scale of [.85,1,1.25]) {
        await page.evaluate(scale => document.documentElement.style.setProperty('--font-scale',String(scale)),scale);
        if(await page.locator('.moonlex-active-term .moonlex-ruby-base').textContent() !== '安らぎ') await page.locator('.moonlex-card-rail button').first().click();
        await expect.poll(() => page.locator('.moonlex-active-term .moonlex-ruby-base').textContent()).toBe('安らぎ');
        // Let the explicit first-card transition finish, then exercise manual reading.
        await expectRevealed(page);
        await page.waitForTimeout(400);
        // Signal genuine reading input; a bare JS scroll is not a user gesture.
        await page.mouse.move(Math.min(width/2,200),400);
        await page.mouse.wheel(0,500);
        await page.waitForTimeout(500); // WebKit wheel scrolling settles asynchronously.

        await page.locator('.app-main').evaluate(main => { main.scrollTop = main.scrollHeight; });
        const scrolled = (await readingPosition(page)).scrollTop;
        await page.waitForTimeout(450);
        expect((await readingPosition(page)).scrollTop).toBeCloseTo(scrolled,0);
        if(width===390 && scale===1) await page.screenshot({path:info.outputPath(`${theme}-scrolled-before-next.png`),animations:'disabled'});
        await page.getByRole('button',{name:'下一個',exact:true}).click();
        await expect(page.locator('.moonlex-active-term .moonlex-ruby-base')).toHaveText('木漏れ日');
        await expectRevealed(page);
        measurements.push({width,theme,scale,card:'middle',...await readingPosition(page)});
        await page.locator('.app-main').evaluate(main => { main.scrollTop = main.scrollHeight; });
        await page.getByRole('button',{name:'下一個',exact:true}).focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('.moonlex-active-term .moonlex-ruby-base')).toHaveText('余韻');
        await expectRevealed(page);
        const previous = page.getByRole('button',{name:'上一個',exact:true});
        await expect(previous).toBeFocused();
        expect(await previous.evaluate(e=>getComputedStyle(e).outlineStyle)).not.toBe('none');
        // Preserve the layout animation and wait for actual focused-control geometry.
        // The test never scrolls the new card or its focus target into view.
        await expect.poll(async () => {
          const focus = await previous.boundingBox(), position = await readingPosition(page);
          writeFileSync(info.outputPath('focus-diagnostic.json'),JSON.stringify({theme,scale,focus,...position},null,2));
          return !!focus && focus.y >= position.toolbar.bottom
            && focus.y + focus.height <= Math.min(position.main.bottom,position.dock.top);
        }).toBe(true);
        const g = await readingPosition(page);
        expect(g.visible).toBe(true);
        measurements.push({width,theme,scale,card:'last',...g});
        if(scale===1) await page.screenshot({path:info.outputPath(`${width}-${theme}-last-revealed.png`),animations:'disabled'});
        await page.keyboard.press('Space');
        await expect(page.locator('.moonlex-active-term .moonlex-ruby-base')).toHaveText('木漏れ日');
        await expectRevealed(page);
      }
    }
    writeFileSync(info.outputPath('reveal-measurements.json'),JSON.stringify(measurements,null,2));
    const after=await data(page);expect(after.entries).toEqual(original.entries);expect(after.practiceRecords).toEqual(original.practiceRecords);
    expect(errors).toEqual([]);
  });
}

test('390 short viewport: first/last focus boundaries, Tab order and rail keyboard operation', async ({page}) => {
  const errors=await boot(page,390,'dark',JSON.stringify(shortTransitionFixture));
  await page.setViewportSize({width:390,height:740});
  const next=page.getByRole('button',{name:'下一個',exact:true});
  const previous=page.getByRole('button',{name:'上一個',exact:true});
  await next.focus();await page.keyboard.press('Enter');
  await expectRevealed(page);await expect(next).toBeFocused();
  await page.keyboard.press('Shift+Tab');await expect(previous).toBeFocused();
  await page.keyboard.press('Space');await expect(next).toBeFocused();
  await expect(page.locator('.moonlex-active-term .moonlex-ruby-base')).toHaveText('安らぎ');await expectRevealed(page);
  await page.keyboard.press('Enter');await expectRevealed(page);await expect(next).toBeFocused();
  await page.keyboard.press('Enter');await expect(previous).toBeFocused();await expectRevealed(page);
  await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'再看',exact:true})).toBeFocused();
  await page.keyboard.press('Shift+Tab');await expect(previous).toBeFocused();
  const rail=page.locator('.moonlex-card-rail button').first();
  await rail.focus();await page.keyboard.press('Enter');
  await expect(page.locator('.moonlex-active-term .moonlex-ruby-base')).toHaveText('安らぎ');
  await expectRevealed(page);await expect(next).toBeFocused();
  const box=await next.boundingBox(),g=await readingPosition(page);
  expect(box!.y).toBeGreaterThanOrEqual(g.toolbar.bottom);expect(box!.y+box!.height).toBeLessThanOrEqual(g.main.bottom);
  expect(await next.evaluate(e=>getComputedStyle(e).outlineStyle)).not.toBe('none');
  expect(errors).toEqual([]);
});

test('manual wheel input cancels pending reveal without recentering reading', async ({page}) => {
  const errors=await boot(page,390,'dark',JSON.stringify(shortTransitionFixture));
  await page.setViewportSize({width:390,height:740});
  await page.getByRole('button',{name:'下一個',exact:true}).click();
  await expect(page.locator('.moonlex-active-term .moonlex-ruby-base')).toHaveText('木漏れ日');
  await page.mouse.move(190,400);await page.mouse.wheel(0,500);
  await page.waitForTimeout(100);
  const manual=(await readingPosition(page)).scrollTop;
  expect(manual).toBeGreaterThan(0);
  await page.waitForTimeout(450);
  expect((await readingPosition(page)).scrollTop).toBeCloseTo(manual,0);
  expect(errors).toEqual([]);
});
