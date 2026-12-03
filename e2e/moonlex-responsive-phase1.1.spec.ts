import { test, expect } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';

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


// P1 amendment evidence is separate; historical Phase 1.1 artifacts remain immutable.
const out = `${process.env.MOONLEX_P1_EVIDENCE ?? '/tmp/moonlex-compact-p1'}/phase1.1`;
for (const [width, height] of [[360,800], [390,844], [430,932], [1440,900]]) {
  for (const theme of ['light', 'dark']) {
    test(`${width}x${height} ${theme} learning reflow`, async ({ page }, info) => {
      const consoleErrors: string[] = [], pageErrors: string[] = [];
      page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
      page.on('pageerror', e => pageErrors.push(e.message));
      await page.setViewportSize({ width, height });
      await unlockWithDefaults(page);
      await page.goto('/moonlex');
      await prepareInteractiveApp(page);
      await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
      if (await page.locator('html').getAttribute('data-theme') !== theme) {
        await page.getByRole('button', { name: theme === 'light' ? '切換至淺色模式' : '切換至深色模式' }).click();
      }
      await page.locator('.moonlex-overview-hitbox').filter({ hasText: 'serendipity' }).click();
      await expect(page.locator('.moonlex-active-card')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(600);
      await page.getByRole('button', { name: '篩選條件', exact: true }).click();
      const name = `${info.project.name}-${width}x${height}-${theme}`;
      mkdirSync(out, { recursive: true });
      await page.screenshot({ timeout: 30000, path: `${out}/${name}-top.png` });
      const geometry = await page.evaluate(() => {
        const rect = (selector: string) => {
          const e = document.querySelector<HTMLElement>(selector)!;
          const r = e.getBoundingClientRect(), s = getComputedStyle(e);
          return { x:r.x, y:r.y, width:r.width, height:r.height, bottom:r.bottom, right:r.right, font:s.fontSize, padding:s.padding, radius:s.borderRadius, scrollWidth:e.scrollWidth, clientWidth:e.clientWidth };
        };
        return { card:rect('.moonlex-active-card'), word:rect('.moonlex-active-term strong'), phonetic:rect('.moonlex-active-term small'), meaning:rect('.moonlex-active-meaning'), search:rect('.moonlex-search'), add:rect('.moonlex-add-button'), main:rect('.app-main'), language:rect('.moonlex-language'), overflow:document.documentElement.scrollWidth-innerWidth, appOverflow:document.querySelector('.app-main')!.scrollWidth-document.querySelector('.app-main')!.clientWidth, tabs:[...document.querySelectorAll('.moonlex-tabs button,.moonlex-language button')].map(e=>({height:e.getBoundingClientRect().height, width:e.getBoundingClientRect().width, whiteSpace:getComputedStyle(e).whiteSpace})), subtitle:rect('.moonlex-hero p') };
      });
      expect(geometry.overflow).toBe(0);
      expect(geometry.appOverflow).toBe(0);
      expect(geometry.search.width).toBeGreaterThan(240);
      expect(geometry.add.width).toBeGreaterThanOrEqual(44);
      expect(geometry.add.height).toBeGreaterThanOrEqual(44);
      expect(geometry.language.y).toBeGreaterThan(geometry.search.y);
      expect(geometry.subtitle.height).toBeLessThanOrEqual(42);
      expect(geometry.card.width).toBeLessThanOrEqual(640);
      expect(geometry.card.height).toBeLessThan(600);
      expect(geometry.word.scrollWidth).toBeLessThanOrEqual(geometry.word.clientWidth + 1);
      for (const control of geometry.tabs) { expect(control.height).toBeGreaterThanOrEqual(44); expect(control.whiteSpace).toBe('nowrap'); }
      await page.locator('.moonlex-active-card').scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await page.screenshot({ timeout: 30000, path: `${out}/${name}-study.png` });
      const measureSafe = () => page.evaluate(() => {
        const r = (s:string) => document.querySelector(s)!.getBoundingClientRect();
        const main=r('.app-main'), nav=r('.moonlex-card-navigation'), example=r('.moonlex-active-card q');
        const orb = document.querySelector('[data-testid="route-status-island"]')?.getBoundingClientRect();
        const collisions = orb ? [...document.querySelectorAll('.moonlex-page button,.moonlex-page input,.moonlex-page select')].filter(e=>{const c=e.getBoundingClientRect();const visible={left:Math.max(c.left,main.left),right:Math.min(c.right,main.right),top:Math.max(c.top,main.top),bottom:Math.min(c.bottom,main.bottom)};return visible.bottom>visible.top && visible.right>visible.left && visible.left<orb.right && visible.right>orb.left && visible.top<orb.bottom && visible.bottom>orb.top;}).map(e=>({tag:e.tagName,className:e.className,rect:{top:e.getBoundingClientRect().top,bottom:e.getBoundingClientRect().bottom,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right},orb:{top:orb.top,bottom:orb.bottom,left:orb.left,right:orb.right}})) : [];
        return { mainBottom:main.bottom, reservedBottom:innerHeight-main.bottom, navBottom:nav.bottom, exampleTop:example.top, exampleBottom:example.bottom, mainTop:main.top, collisions, companionVisible:[...document.querySelectorAll('.companion-pet-host')].some(e=>getComputedStyle(e).display!=='none') };
      });
      let safe = await measureSafe();
      await expect.poll(async () => { safe = await measureSafe(); return safe.collisions; }).toEqual([]);
      expect(safe.navBottom).toBeLessThanOrEqual(safe.mainBottom + 1);
      expect(safe.exampleTop).toBeGreaterThanOrEqual(safe.mainTop);
      expect(safe.exampleBottom).toBeLessThanOrEqual(safe.mainBottom);
      expect(safe.reservedBottom).toBeGreaterThanOrEqual(100);
      expect(safe.collisions).toEqual([]);
      expect(safe.companionVisible).toBe(false);
      expect(consoleErrors).toEqual([]); expect(pageErrors).toEqual([]);
      writeFileSync(`${out}/${name}.json`, JSON.stringify({ geometry, safe, consoleErrors, pageErrors }, null, 2));
    });
  }
}

for (const width of [360, 1440]) {
  test(`${width} long words, Japanese and canonical actions`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
    await page.setViewportSize({ width, height: 900 });
    await unlockWithDefaults(page);
    await page.goto('/moonlex');
    await prepareInteractiveApp(page);
    await page.getByRole('button', { name: '新增詞彙' }).click();
    await page.getByPlaceholder('單詞', { exact: true }).fill('pneumonoultramicroscopicsilicovolcanoconiosis');
    await page.getByPlaceholder('音標', { exact: true }).fill('/long phonetic test/');
    await page.getByPlaceholder('詞義', { exact: true }).fill('長單詞換行測試');
    await page.getByRole('button', { name: '收進詞冊' }).click();
    await expect(page.locator('.moonlex-active-term strong')).toHaveText('pneumonoultramicroscopicsilicovolcanoconiosis');
    await page.waitForTimeout(400);
    const bounds = await page.locator('.moonlex-active-term strong').evaluate(e => {
      const rect = e.getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(e);
      return { width:e.clientWidth, scrollWidth:e.scrollWidth, font:parseFloat(getComputedStyle(e).fontSize), lines:[...range.getClientRects()].map(r=>({left:r.left, right:r.right})), left:rect.left, right:rect.right };
    });
    expect(bounds.font).toBeGreaterThanOrEqual(32);
    expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.width + 1);
    for (const line of bounds.lines) { expect(line.left).toBeGreaterThanOrEqual(bounds.left - 1); expect(line.right).toBeLessThanOrEqual(bounds.right + 1); }
    const persisted = async () => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-moonlex-v1')!).state);
    const before = await persisted();
    await page.getByRole('button', { name: '上一個', exact: true }).click();
    await expect(page.locator('.moonlex-active-term strong')).not.toHaveText('pneumonoultramicroscopicsilicovolcanoconiosis');
    await page.getByRole('button', { name: '下一個', exact: true }).click();
    const navigated = await persisted();
    expect(navigated.entries).toEqual(before.entries);
    expect(navigated.practiceRecords).toEqual(before.practiceRecords);
    await page.getByRole('button', { name: '收藏', exact: true }).click();
    expect((await persisted()).entries.find((e: {id:string})=>e.id===before.selectedEntryId).favorite).toBe(true);
    await page.getByRole('button', { name: '記得', exact: true }).click();
    expect((await persisted()).practiceRecords).toHaveLength(before.practiceRecords.length + 1);
    await page.getByRole('button', { name: '日', exact: true }).click();
    await page.locator('.moonlex-overview-hitbox').filter({ hasText: '木漏れ日' }).click();
    await expect(page.locator('.moonlex-active-term ruby rt')).toHaveText('こもれび');
    await expect(page.locator('.moonlex-active-term small')).toHaveText('こもれび');
    await expect(page.locator('.moonlex-active-meaning')).toHaveText('從樹葉縫隙灑落的陽光');
    await page.reload(); await prepareInteractiveApp(page);
    await expect(page.locator('.moonlex-active-term ruby rt')).toHaveText('こもれび');
    await page.getByRole('button', { name: '新增詞彙' }).focus();
    await expect(page.getByRole('button', { name: '新增詞彙' })).toBeFocused();
    expect(errors).toEqual([]);
  });
}
