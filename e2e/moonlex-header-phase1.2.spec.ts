import { test, expect, type Page } from '@playwright/test';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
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


// Owner-approved P1 amendment; never overwrite Phase 1.1/1.2 historical baselines.
const out = `${process.env.MOONLEX_P1_EVIDENCE ?? '/tmp/moonlex-compact-p1'}/phase1.2`;
async function measure(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => {
      const e = document.querySelector<HTMLElement>(selector)!;
      const r = e.getBoundingClientRect(), s = getComputedStyle(e);
      return { top:r.top, bottom:r.bottom, left:r.left, right:r.right, width:r.width, height:r.height, font:s.fontSize, padding:s.padding, radius:s.borderRadius, position:s.position, minHeight:s.minHeight, scrollPaddingTop:s.scrollPaddingTop, scrollWidth:e.scrollWidth, clientWidth:e.clientWidth };
    };
    return { header:box('.system-top-bar'), main:box('.app-main'), toolbar:box('.moonlex-command-bar'), search:box('.moonlex-search'), add:box('.moonlex-add-button'), filters:box('.moonlex-tabs'), difficulty:box('.moonlex-difficulty'), select:box('.moonlex-difficulty select'), card:box('.moonlex-active-card'), stage:box('.moonlex-deck-stage'), content:box('.moonlex-card-content'), glass:box('.moonlex-card-glass'), word:box('.moonlex-active-term strong'), phonetic:box('.moonlex-active-term small'), meaning:box('.moonlex-active-meaning'), example:box('.moonlex-active-card q'), navigation:box('.moonlex-card-navigation'), overflow:document.documentElement.scrollWidth-innerWidth, difficultyLabel:getComputedStyle(document.querySelector('.moonlex-difficulty > span')!).display };
  });
}

for (const [width,height] of [[360,800],[390,844],[430,932],[1440,900]]) {
  for (const theme of ['light','dark']) {
    test(`${width}x${height} ${theme}: header protection and P1 compact card amendment`, async ({ page }, info) => {
      const consoleErrors: string[] = [], pageErrors: string[] = [];
      page.on('console', e => { if (e.type() === 'error') consoleErrors.push(e.text()); });
      page.on('pageerror', e => pageErrors.push(e.message));
      await page.setViewportSize({ width,height });
      await unlockWithDefaults(page);
      await page.goto('/moonlex');
      await prepareInteractiveApp(page);
      await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
      if (await page.locator('html').getAttribute('data-theme') !== theme) {
        await page.getByRole('button', { name: theme === 'light' ? '切換至淺色模式' : '切換至深色模式' }).click();
      }
      await page.locator('.moonlex-overview-hitbox').filter({ hasText:'serendipity' }).click();
      await expect(page.locator('.moonlex-active-card')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(600);
      await page.getByRole('button', { name: '篩選條件', exact: true }).click();
      await expect.poll(() => page.locator('.app-main').evaluate(e => parseFloat(getComputedStyle(e).scrollPaddingTop) - document.querySelector('.moonlex-command-bar')!.getBoundingClientRect().height)).toBeGreaterThanOrEqual(0);
      await page.locator('.app-main').evaluate(e => { e.scrollTop = 0; });
      const initial = await measure(page);
      expect(initial.header.position).toBe('relative');
      expect(initial.main.top).toBeCloseTo(initial.header.bottom, 1);
      expect(initial.search.top).toBeGreaterThanOrEqual(initial.header.bottom);
      expect(initial.toolbar.position).toBe('sticky');
      expect(parseFloat(initial.main.scrollPaddingTop)).toBeGreaterThanOrEqual(initial.toolbar.height);
      expect(initial.overflow).toBe(0);
      expect(initial.main.scrollWidth).toBe(initial.main.clientWidth);
      expect(initial.filters.scrollWidth).toBeLessThanOrEqual(initial.filters.clientWidth);
      expect(initial.add.width).toBeGreaterThanOrEqual(44);
      expect(initial.add.height).toBeGreaterThanOrEqual(44);
      // Disclosed filters retain labels at every width; only their geometry is reopened.
      expect(initial.difficulty.top).toBeGreaterThanOrEqual(initial.filters.bottom);
      expect(initial.difficultyLabel).not.toBe('none');
      await expect(page.locator('.system-top-bar .rune-brand-logo')).toHaveCount(1);
      await expect(page.locator('.route-status-island .rune-brand-logo__image')).toHaveAttribute('src', /branding\/rune\/rune-logo-neutral\.png$/);
      await expect(page.locator('.stb-right .rune-brand-logo, .stb-right img')).toHaveCount(0);
      for (const e of await page.locator('.moonlex-tabs button').all()) {
        expect(await e.evaluate(e => getComputedStyle(e).whiteSpace)).toBe('nowrap');
      }
      const name = `${info.project.name}-${width}x${height}-${theme}`;
      // Explicit replacement for the reopened size/padding/font baseline only.
      expect(initial.card.minHeight).toBe('0px');
      expect(initial.card.width).toBeCloseTo(Math.min(620, initial.stage.width - 40), 1);
      expect(initial.glass.width).toBeCloseTo(initial.card.width, 1);
      expect(initial.card.padding).toBe('0px');
      expect(initial.card.radius).toBe('24px');
      expect(parseFloat(initial.word.font)).toBeGreaterThanOrEqual(32);
      expect(parseFloat(initial.word.font)).toBeLessThanOrEqual(64);
      expect(initial.word.scrollWidth).toBeLessThanOrEqual(initial.word.clientWidth + 1);
      expect(initial.phonetic.scrollWidth).toBeLessThanOrEqual(initial.phonetic.clientWidth + 1);
      expect(initial.meaning.scrollWidth).toBeLessThanOrEqual(initial.meaning.clientWidth + 1);
      mkdirSync(out,{recursive:true});
      await page.screenshot({path:`${out}/${name}-top.png`,timeout:30000});
      const sweep = await page.evaluate(async () => {
        const main = document.querySelector<HTMLElement>('.app-main')!;
        const max = main.scrollHeight - main.clientHeight;
        const samples = [];
        // Include intermediate clipping positions, exact bottom and reverse scrolling.
        for (const fraction of [0,.05,.1,.2,.35,.5,.7,.9,1,.75,.4,0]) {
          main.scrollTop=max*fraction;
          await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
          const header=document.querySelector('.system-top-bar')!.getBoundingClientRect();
          const m=main.getBoundingClientRect();
          const controls=['.moonlex-search','.moonlex-add-button'].map(selector=>{
            const e=document.querySelector(selector)!,r=e.getBoundingClientRect();
            const exposed=[[r.left+3,(r.top+r.bottom)/2],[r.right-3,(r.top+r.bottom)/2],[(r.left+r.right)/2,r.top+3],[(r.left+r.right)/2,r.bottom-3]].every(([x,y])=>{const hit=document.elementFromPoint(x,y);return hit!==null && e.contains(hit);});
            return { selector,top:r.top,bottom:r.bottom,exposed };
          });
          samples.push({scrollTop:main.scrollTop,max,headerBottom:header.bottom,mainBottom:m.bottom,controls});
        }
        return samples;
      });
      for (const sample of sweep) for (const control of sample.controls) {
        expect(control.top, JSON.stringify(sample)).toBeGreaterThanOrEqual(sample.headerBottom-.1);
        expect(control.bottom).toBeLessThanOrEqual(sample.mainBottom);
        expect(control.exposed, JSON.stringify(sample)).toBe(true);
      }
      // Focus-driven scrolling must respect the toolbar's actual measured inset.
      await page.locator('.moonlex-search input').focus();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button',{name:'新增詞彙'})).toBeFocused();
      await page.getByRole('button',{name:'新增詞彙'}).click();
      await expect(page.getByPlaceholder('單詞',{exact:true})).toBeVisible();
      await page.getByRole('button',{name:'新增詞彙'}).click();
      await expect(page.locator('.moonlex-add-form')).toHaveCount(0);
      await page.locator('.moonlex-active-card').evaluate(e=>e.scrollIntoView({block:'start'}));
      await page.waitForTimeout(400);
      const study=await measure(page);
      expect(study.card.top).toBeGreaterThanOrEqual(study.toolbar.bottom-1);
      expect(study.card.bottom).toBeLessThanOrEqual(study.main.bottom+1);
      // Preserve Dock avoidance against its canonical dynamic reservation, not a stale 66px visual height.
      const dock = await page.evaluate(() => {
        const main = document.querySelector<HTMLElement>('.app-main')!;
        return { reservation: parseFloat(getComputedStyle(main).marginBottom), top: document.querySelector('.mobile-tab-bar')!.getBoundingClientRect().top };
      });
      expect(dock.reservation).toBeGreaterThanOrEqual(120);
      expect(height-study.main.bottom).toBeCloseTo(dock.reservation, 1);
      expect(study.main.bottom).toBeLessThan(dock.top);
      expect(study.navigation.bottom).toBeLessThan(dock.top);
      await page.screenshot({path:`${out}/${name}-study.png`,timeout:30000});
      // Utility is still reachable after removing its redundant avatar presentation.
      if (width < 600) {
        await expect(page.getByTestId('route-status-island')).toHaveAttribute('aria-label', '開啟 Rune 功能選單');
        await page.getByTestId('route-status-island').click();
        await expect(page.getByRole('dialog',{name:'Rune 快捷工具'})).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog',{name:'Rune 快捷工具'})).toHaveCount(0);
      }
      expect(consoleErrors).toEqual([]); expect(pageErrors).toEqual([]);
      writeFileSync(`${out}/${name}.json`,JSON.stringify({initial,study,sweep,consoleErrors,pageErrors},null,2));
    });
  }
}
