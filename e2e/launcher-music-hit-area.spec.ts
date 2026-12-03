import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
const evidence = process.env.RUNE_EVIDENCE_DIR ?? 'reports/rune-launcher-music-phase6b1-2026-10-18';
const before = process.env.RUNE_CAPTURE_BEFORE === '1';
test.use({ video: { mode: 'on', size: { width: 1200, height: 900 } } });
function wav(seconds: number, hz: number) {
  const rate = 16000, size = rate * seconds * 2, buffer = Buffer.alloc(44 + size);
  buffer.write('RIFF'); buffer.writeUInt32LE(36 + size, 4); buffer.write('WAVEfmt ', 8); buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22); buffer.writeUInt32LE(rate, 24); buffer.writeUInt32LE(rate * 2, 28); buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(size, 40);
  for (let i = 0; i < size / 2; i++) buffer.writeInt16LE(Math.round(Math.sin(i * hz * Math.PI * 2 / rate) * 2500), 44 + i * 2);
  return buffer;
}
for (const width of [360, 390, 430, 1200]) test(`shell-owned Island pointer geometry ${width}`, async ({ page }, info) => {
  test.setTimeout(90000); mkdirSync(evidence, { recursive: true });
  await page.setViewportSize({ width, height: 900 }); await unlockWithDefaults(page); await page.goto('/music/library'); await prepareInteractiveApp(page);
  await page.locator('input[accept*="audio"]').setInputFiles([{ name: 'hit-area-a.wav', mimeType: 'audio/wav', buffer: wav(80, 330) }, { name: 'hit-area-b.wav', mimeType: 'audio/wav', buffer: wav(90, 550) }]);
  await page.locator('.rune-library__track').filter({ hasText: 'hit-area-a' }).last().click(); await expect(page.locator('.mc-seek')).toBeEnabled(); await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.currentTime)).toBeGreaterThan(.5);
  await page.evaluate(() => { (window as any).__hitAudio = (window as any).__e2e_musicAudio; });
  await page.locator('[data-tab-id="chat"]').click(); await expect(page.locator('.chat-landing-page')).toBeVisible();
  const island = page.locator('.music-island'); await expect(island).not.toHaveClass(/--home/); await page.waitForTimeout(450);
  const records: any[] = [];
  async function record(label: string) {
    const data = await page.evaluate(label => {
      const rect = (s: string) => document.querySelector(s)?.getBoundingClientRect().toJSON();
      const orb = document.querySelector<HTMLElement>('[data-testid="route-status-island"]')!, r = orb.getBoundingClientRect();
      const points = [[.5,.5],[.2,.5],[.8,.5],[.5,.2],[.5,.8]].map(([x,y]) => { const hit = document.elementFromPoint(r.x+r.width*x,r.y+r.height*y); return { x:r.x+r.width*x,y:r.y+r.height*y, correct:!!hit&&orb.contains(hit), target: hit?.outerHTML.slice(0,200) }; });
      const a = (window as any).__e2e_musicAudio;
      const node = document.querySelector<HTMLElement>('.music-island')!;
      const ancestors = []; for(let e: HTMLElement|null = node; e; e=e.parentElement) { const s=getComputedStyle(e); ancestors.push({ tag:e.tagName,class:e.className,id:e.id,position:s.position,zIndex:s.zIndex,pointerEvents:s.pointerEvents,transform:s.transform,overflow:s.overflow,filter:s.filter }); }
      return { label, viewport:[innerWidth,innerHeight,devicePixelRatio], visualViewport: visualViewport && { width:visualViewport.width,height:visualViewport.height,top:visualViewport.offsetTop,left:visualViewport.offsetLeft }, shell:rect('#app'), header:rect('.system-top-bar'), launcher:rect('[data-testid="route-status-island"]'), island:rect('.music-island'), slot:rect('.music-island-floating-slot'), main:rect('.app-main'), dock:rect('.mobile-tab-bar'), shellClient:document.querySelector('#app')?.clientWidth,shellScroll:document.querySelector('#app')?.scrollWidth,points,ancestors,headerPadding:getComputedStyle(document.querySelector('.system-top-bar')!).paddingTop, overflow:document.documentElement.scrollWidth>innerWidth,sameAudio:a===(window as any).__hitAudio,time:a.currentTime,paused:a.paused };
    }, label); records.push(data); return data;
  }
  const initial = await record('collapsed');
  await page.screenshot({ path:`${evidence}/${info.project.name}-${width}-${before?'before':'after'}.png` });
  if (before) {
    const r = (await page.getByTestId('route-status-island').boundingBox())!; await page.mouse.click(r.x+r.width/2,r.y+r.height/2);
    records.push({ label:'actual-center-click', launcherOpened:await page.getByRole('menu',{name:'Rune 快捷工具'}).isVisible() });
    writeFileSync(`${evidence}/${info.project.name}-${width}-before.json`,JSON.stringify(records,null,2)); return;
  }
  expect(initial.points.every((p:any)=>p.correct)).toBe(true); expect(initial.island.top).toBeGreaterThanOrEqual(initial.header.bottom+7); expect(initial.island.left).toBeGreaterThanOrEqual(initial.shell.left); expect(initial.island.right).toBeLessThanOrEqual(initial.shell.right); expect(initial.overflow).toBe(false); expect(initial.main.top).toBeGreaterThanOrEqual(initial.slot.bottom);
  await page.getByTestId('route-status-island').click(); await expect(page.getByRole('menu',{name:'Rune 快捷工具'})).toBeVisible();
  await page.getByRole('menuitem',{name:'開啟最近頁面'}).click(); await expect(page.locator('.recent-pages-switcher')).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.getByTestId('route-status-island')).toBeFocused();
  // A real app action in the desktop arc must also remain above the Island.
  await page.getByTestId('route-status-island').click(); await page.getByRole('menuitem',{name:'打開設定'}).click(); await expect(page.locator('.settings-category-list')).toBeVisible(); await page.locator('[data-tab-id="chat"]').click(); await expect(page.locator('.chat-landing-page')).toBeVisible();
  await island.locator('.music-island__play').click(); await expect.poll(()=>page.evaluate(()=>(window as any).__e2e_musicAudio.paused)).toBe(true); await island.locator('.music-island__play').click();
  await island.locator('.music-island__expand').click(); await expect(island).toHaveClass(/--expanded/); await page.waitForTimeout(450);
  await page.screenshot({ path:`${evidence}/${info.project.name}-${width}-expanded.png` });
  const expanded = await record('expanded'); expect(expanded.points.every((p:any)=>p.correct)).toBe(true); expect(expanded.island.bottom).toBeLessThan(expanded.dock.top);
  await page.getByTestId('route-status-island').click();
  expect(await page.getByRole('menuitem').evaluateAll(nodes=>nodes.every(n=>{const r=n.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!hit&&n.contains(hit);}))).toBe(true);
  await page.getByRole('menuitem',{name:'開啟最近頁面'}).click(); await page.keyboard.press('Escape');
  await island.locator('.music-island__expand').focus(); await page.keyboard.press('Escape'); await expect(island).not.toHaveClass(/--expanded/);
  await page.emulateMedia({reducedMotion:'reduce'}); await island.locator('.music-island__expand').click();
  await expect(island.locator('.music-island__dismiss, .music-island__return')).toHaveCount(0);
  expect(await page.evaluate(()=>(window as any).__e2e_musicAudio.paused)).toBe(false);
  await page.locator('[data-tab-id="music"]').click(); await page.locator('.lm-back').click(); await expect(island).toHaveClass(/--home/); await expect(page.locator('.music-island-floating-slot')).toHaveCount(0);
  await page.locator('[data-tab-id="chat"]').click(); await expect(island).not.toHaveClass(/--home/);
  await page.setViewportSize({width:width===1200?360:1200,height:900}); await page.waitForTimeout(450); const resized=await record('resized'); expect(resized.points.every((p:any)=>p.correct)).toBe(true); expect(resized.island.left).toBeGreaterThanOrEqual(resized.shell.left); expect(resized.island.right).toBeLessThanOrEqual(resized.shell.right); expect(resized.overflow).toBe(false); expect(resized.sameAudio).toBe(true); expect(resized.paused).toBe(false); expect(resized.time).toBeGreaterThan(initial.time);
  writeFileSync(`${evidence}/${info.project.name}-${width}-after.json`,JSON.stringify(records,null,2));
});
