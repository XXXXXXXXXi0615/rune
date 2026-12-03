import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { unlockWithDefaults, prepareInteractiveApp, collectErrors } from './helpers/unlock';
const evidence = 'reports/rune-app-switcher-phase6b-2026-10-18';
test.use({ video: { mode: 'on', size: { width: 1200, height: 900 } } });
const modal = (p: Page) => p.locator('.recent-pages-switcher');
async function boot(p: Page, width = 390, route = '/') {
  await p.setViewportSize({ width, height: 900 }); await unlockWithDefaults(p);
  await p.goto(route); await prepareInteractiveApp(p); mkdirSync(evidence, { recursive: true });
}
async function launcher(p: Page) { await p.getByTestId('route-status-island').click(); await expect(p.getByRole('menu', { name: 'Rune 快捷工具' })).toBeVisible(); }
async function open(p: Page, keyboard = false) { if (keyboard) { await p.getByTestId('route-status-island').focus(); await p.keyboard.press('Enter'); } else await launcher(p); await p.getByRole('menuitem', { name: '開啟最近頁面' }).click(); await expect(modal(p)).toBeVisible(); await expect.poll(() => modal(p).evaluate(n => n.matches(':modal'))).toBe(true); }
async function root(p: Page, id: string) {
  if (['home', 'music', 'chat', 'calendar'].includes(id)) await p.locator(`[data-tab-id="${id}"]`).click();
  else { await launcher(p); await p.getByRole('menuitem', { name: id === 'settings' ? '打開設定' : '打開觀測站' }).click(); }
  await prepareInteractiveApp(p);
  const roots: Record<string, string> = { home: '[data-home-edit-mode]', music: '.lm-shell', chat: '.chat-landing-page', calendar: '#calendar-view', settings: '.settings-category-list', tidewatch: '[data-testid="tidewatch-page-root"]' };
  await expect(p.locator(roots[id])).toBeVisible();
}
async function swipe(p: Page, id: string, dx: number, dy: number, cancel = false) {
  const face = p.locator(`[data-drag-page="${id}"]`); await face.scrollIntoViewIfNeeded(); const b = (await face.boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await p.mouse.move(x, y); await p.mouse.down();
  if (cancel) await face.dispatchEvent('pointercancel', { pointerId: 1 });
  await p.mouse.move(x + dx, y + dy, { steps: 8 }); await p.mouse.up();
}
for (const width of [360, 390, 430, 1200]) test(`MRU native modal navigation and geometry ${width}`, async ({ page }, info) => {
  const errors = collectErrors(page); await boot(page, width);
  for (const id of ['music', 'chat', 'calendar', 'settings', 'tidewatch']) await root(page, id);
  await open(page);
  expect(await page.locator('[data-page-id]').evaluateAll(ns => ns.map(n => n.getAttribute('data-page-id')))).toEqual(['tidewatch', 'settings', 'calendar', 'chat', 'music', 'home']);
  const geometry = await page.evaluate(() => {
    const shell = document.querySelector<HTMLElement>('#app')!, dialog = document.querySelector<HTMLDialogElement>('.recent-pages-switcher')!;
    const r = dialog.getBoundingClientRect(), button = dialog.querySelector('button')!, b = button.getBoundingClientRect();
    return { viewport: [innerWidth, innerHeight, devicePixelRatio], shell: shell.getBoundingClientRect().toJSON(), client: shell.clientWidth, scroll: shell.scrollWidth, dialog: r.toJSON(), modal: dialog.matches(':modal'), hit: document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === button, dock: document.querySelector('.mobile-tab-bar')?.getBoundingClientRect().toJSON(), padding: getComputedStyle(dialog).padding, dockPadding: document.querySelector('.mobile-tab-bar') ? getComputedStyle(document.querySelector('.mobile-tab-bar')!).paddingBottom : null, overflow: document.documentElement.scrollWidth > innerWidth };
  });
  expect(geometry.hit).toBe(true); expect(geometry.overflow).toBe(false); expect(geometry.dialog.left).toBeGreaterThanOrEqual(geometry.shell.left); expect(geometry.dialog.right).toBeLessThanOrEqual(geometry.shell.right);
  if (width === 1200) expect(geometry.shell.width).toBe(430);
  await page.screenshot({ path: `${evidence}/${info.project.name}-${width}.png` });
  writeFileSync(`${evidence}/${info.project.name}-${width}-geometry.json`, JSON.stringify(geometry, null, 2));
  await page.keyboard.press('End'); await expect(page.locator('[data-open-page="home"]')).toBeFocused();
  await page.keyboard.press('Home'); await expect(page.locator('[data-open-page="tidewatch"]')).toBeFocused();
  await swipe(page, 'tidewatch', 0, -30); await expect(page.locator('[data-page-id="tidewatch"]')).toBeVisible();
  await swipe(page, 'tidewatch', 40, -60); await expect(page.locator('[data-page-id="tidewatch"]')).toBeVisible();
  await swipe(page, 'tidewatch', 0, -80, true); await expect(page.locator('[data-page-id="tidewatch"]')).toBeVisible();
  await swipe(page, 'tidewatch', 0, -80); await expect(page.locator('[data-page-id="tidewatch"]')).toHaveCount(0); await expect(page).toHaveURL(/\/tidewatch$/);
  await page.keyboard.press('Escape'); await expect(modal(page)).toHaveCount(0); await expect(page.getByTestId('route-status-island')).toBeFocused();
  await open(page); await expect(page.locator('[data-page-id="tidewatch"]')).toHaveCount(0);
  await page.locator('[data-open-page="music"]').click(); await expect(page).toHaveURL(/\/music$/);
  await page.goBack(); await expect(page).toHaveURL(/\/tidewatch$/); await open(page);
  await page.goBack(); await expect(page).toHaveURL(/\/settings$/); await expect(modal(page)).toHaveCount(0);
  await open(page); await page.locator('[data-open-page="settings"]').click(); await page.goBack(); await expect(page).toHaveURL(/\/calendar$/);
  if (width === 1200) {
    await launcher(page); await expect(page.getByRole('menuitem', { name: '開啟最近頁面' })).toHaveAttribute('aria-disabled', 'true');
    writeFileSync(`${evidence}/${info.project.name}-calendar-gate-geometry.json`, JSON.stringify(await page.evaluate(() => {
      const rect = (s: string) => document.querySelector(s)?.getBoundingClientRect().toJSON();
      return { shell: rect('#app'), panel: rect('#calendar-utility-panel'), launcher: rect('.rune-launcher-popover'), footer: rect('.rune-launcher-recent'), viewport: [innerWidth, innerHeight] };
    }), null, 2));
    await page.screenshot({ path: `${evidence}/${info.project.name}-calendar-gate.png` });
    await page.keyboard.press('Escape'); await root(page, 'home');
  }
  await open(page); while (await page.locator('[data-page-id]').count()) await page.getByRole('button', { name: /^從最近頁面移除 / }).first().click();
  await expect(page.getByText('尚無最近頁面')).toBeVisible(); await page.getByRole('button', { name: '繼續目前頁面' }).click(); await open(page); await expect(page.getByText('尚無最近頁面')).toBeVisible();
  await page.keyboard.press('Escape'); await root(page, 'music'); await open(page); await expect(page.locator('[data-page-id]')).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.keyboard.press('Escape'); await page.reload(); await prepareInteractiveApp(page); await open(page); await expect(page.locator('[data-page-id]')).toHaveCount(1);
  expect(errors.pageErrors).toEqual([]);
});

test('safe source and competing modal gates preserve route and work', async ({ page }) => {
  await boot(page, 390, '/settings/about'); await launcher(page); await expect(page.getByRole('menuitem', { name: '開啟最近頁面' })).toHaveAttribute('aria-disabled', 'true'); await page.getByRole('menuitem', { name: '開啟最近頁面' }).focus(); await page.keyboard.press('Enter'); await expect(modal(page)).toHaveCount(0);
  await page.keyboard.press('Escape'); await root(page, 'home');
  await page.locator('[data-home-edit-mode]').evaluate(n => n.setAttribute('data-home-edit-mode', 'on')); await launcher(page); await expect(page.getByRole('menuitem', { name: '開啟最近頁面' })).toHaveAttribute('aria-disabled', 'true'); await page.keyboard.press('Escape'); await page.locator('[data-home-edit-mode]').evaluate(n => n.setAttribute('data-home-edit-mode', 'off'));
  await open(page); await page.evaluate(() => { const d = document.createElement('dialog'); d.id = 'test-priority-dialog'; d.textContent = 'priority'; document.body.append(d); d.showModal(); });
  await expect(modal(page)).toHaveCount(0); await page.evaluate(() => document.querySelector('#test-priority-dialog')?.remove());
  await root(page, 'calendar'); await page.evaluate(() => { const p = document.createElement('aside'); p.id = 'calendar-utility-panel'; document.body.append(p); }); await launcher(page); await expect(page.getByRole('menuitem', { name: '開啟最近頁面' })).toHaveAttribute('aria-disabled', 'true');
});

function wav(seconds: number, hz: number) {
  const rate = 16000, size = rate * seconds * 2, buffer = Buffer.alloc(44 + size);
  buffer.write('RIFF'); buffer.writeUInt32LE(36 + size, 4); buffer.write('WAVEfmt ', 8); buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22); buffer.writeUInt32LE(rate, 24); buffer.writeUInt32LE(rate * 2, 28); buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(size, 40);
  for (let i = 0; i < size / 2; i++) buffer.writeInt16LE(Math.round(Math.sin(i * hz * Math.PI * 2 / rate) * 2500), 44 + i * 2);
  return buffer;
}
test('real Music Audio continuity and business data integrity', async ({ page }, info) => {
  test.setTimeout(90000);
  await page.addInitScript(() => {
    const w = window as any;
    w.__recentAudioListeners = new WeakMap();
    const add = HTMLMediaElement.prototype.addEventListener, remove = HTMLMediaElement.prototype.removeEventListener;
    HTMLMediaElement.prototype.addEventListener = function(type: any, listener: any, options: any) {
      const map = w.__recentAudioListeners.get(this) ?? new Map();
      const set = map.get(type) ?? new Set(); set.add(listener); map.set(type, set); w.__recentAudioListeners.set(this, map);
      return add.call(this, type, listener, options);
    } as any;
    HTMLMediaElement.prototype.removeEventListener = function(type: any, listener: any, options: any) {
      w.__recentAudioListeners.get(this)?.get(type)?.delete(listener);
      return remove.call(this, type, listener, options);
    } as any;
  });
  await boot(page, 390, '/music/library');
  await page.locator('input[accept*="audio"]').setInputFiles([{ name: 'switcher-a.wav', mimeType: 'audio/wav', buffer: wav(60, 330) }, { name: 'switcher-b.wav', mimeType: 'audio/wav', buffer: wav(75, 550) }]);
  await page.locator('.rune-library__track').filter({ hasText: 'switcher-a' }).last().click();
  await expect(page.locator('.mc-seek')).toBeEnabled(); await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.currentTime)).toBeGreaterThan(0.5);
  await page.evaluate(() => { (window as any).__switcherAudio = (window as any).__e2e_musicAudio; });
  await page.getByTestId('route-status-island').focus(); await page.keyboard.press('Enter'); await expect(page.getByRole('menuitem', { name: '開啟最近頁面' })).toHaveAttribute('aria-disabled', 'true'); await page.keyboard.press('Escape');
  await root(page, 'music'); await root(page, 'home'); await expect(page.locator('.music-island')).toBeVisible();
  const read = () => page.evaluate(() => {
    const w = window as any, a = w.__e2e_musicAudio, s = w.__e2e_musicStore.getState();
    const data = JSON.parse(localStorage.getItem('lunartide_data')!).state;
    return { listeners: [...(w.__recentAudioListeners.get(a) ?? new Map()).entries()].map(([type, listeners]: any) => [type, listeners.size]).sort(), sameAudio: a === w.__switcherAudio, time: a.currentTime, paused: a.paused, id: s.currentTrackId, queue: s.queueTrackIds, tracks: s.tracks, data: { conversations: data.conversations, messages: data.messages, profile: data.profile, partner: data.partner, auth: data.auth } };
  });
  const assets = () => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('lunartide-assets', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const records = await new Promise<any[]>((resolve, reject) => { const r = db.transaction('assets', 'readonly').objectStore('assets').getAll(); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    db.close();
    return Promise.all(records.map(async r => ({ id: r.id, fileType: r.fileType, digest: [...new Uint8Array(await crypto.subtle.digest('SHA-256', r.data instanceof Blob ? await r.data.arrayBuffer() : r.data))].map(n => n.toString(16).padStart(2, '0')).join('') })));
  });
  const assetsBefore = await assets(); expect(assetsBefore.length).toBeGreaterThanOrEqual(2);
  const before = await read();
  await open(page); await page.getByRole('button', { name: '從最近頁面移除 Home' }).click();
  await page.getByRole('button', { name: '從最近頁面移除 Music' }).click(); await page.getByRole('button', { name: '繼續目前頁面' }).click();
  await expect(page.locator('.music-island')).toBeVisible(); await root(page, 'chat');
  await expect(page.locator('.music-island')).not.toHaveClass(/music-island--home/);
  const collisions = [];
  for (const width of [360, 390, 430, 1200]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(450); // settle the existing Island width transition before hit measurement
    await page.screenshot({ path: `${evidence}/${info.project.name}-${width}-launcher-hit.png` });
    collisions.push(await page.evaluate(() => { const orb = document.querySelector<HTMLElement>('[data-testid="route-status-island"]')!; const rect = orb.getBoundingClientRect(); const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2); return { width: innerWidth, orb: rect.toJSON(), island: document.querySelector('.music-island')?.getBoundingClientRect().toJSON(), hit: hit?.outerHTML.slice(0, 300), correct: !!hit && orb.contains(hit) }; }));
  }
  writeFileSync(`${evidence}/${info.project.name}-launcher-island-hit.json`, JSON.stringify(collisions, null, 2));
  await page.setViewportSize({ width: 390, height: 900 });
  await open(page, true); await page.keyboard.press('Escape');
  await root(page, 'music'); await root(page, 'home'); await open(page); await page.locator('[data-open-page="music"]').click();
  const after = await read(); expect(after.sameAudio).toBe(true); expect(after.paused).toBe(false); expect(after.time).toBeGreaterThan(before.time); expect(after.id).toBe(before.id); expect(after.queue).toEqual(before.queue); expect(after.tracks).toEqual(before.tracks); expect(after.listeners).toEqual(before.listeners); expect(after.data).toEqual(before.data);
  const assetsAfter = await assets(); expect(assetsAfter).toEqual(assetsBefore);
  writeFileSync(`${evidence}/${info.project.name}-audio.json`, JSON.stringify({ before, after, assetsBefore, assetsAfter }, null, 2));
});

test('query identity, native keyboard containment, auth session reset', async ({ page }) => {
  await boot(page); await root(page, 'music'); await root(page, 'tidewatch');
  await page.getByRole('tab', { name: 'AGENT', exact: true }).click(); await expect(page).toHaveURL(/view=agent/);
  await open(page); expect(await page.locator('[data-page-id]').evaluateAll(ns => ns.map(n => n.getAttribute('data-page-id')))).toEqual(['tidewatch', 'music', 'home']);
  await page.keyboard.press('Tab'); await expect.poll(() => page.evaluate(() => document.activeElement?.closest('dialog')?.classList.contains('recent-pages-switcher'))).toBe(true);
  await page.getByRole('button', { name: '關閉最近頁面' }).focus(); await page.keyboard.press('Shift+Tab'); await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('dialog'))).toBe(true);
  await page.keyboard.press('Escape');
  // Existing SPA history POP must close the native modal, not consume browser Back.
  await open(page); await page.goBack(); await expect(page).toHaveURL(/\/music$/); await expect(modal(page)).toHaveCount(0);
  await page.goForward(); await expect(page).toHaveURL(/\/tidewatch\?view=agent$/);
  await open(page); await page.locator('[data-open-page="home"]').dblclick(); await expect(page).toHaveURL(/\/$/); await page.goBack(); await expect(page).toHaveURL(/\/tidewatch\?view=agent$/);
  await page.evaluate(async () => { const { useAppStore } = await import('/src/store/useAppStore.ts'); useAppStore.setState(s => ({ auth: { ...s.auth, isUnlocked: true } })); useAppStore.getState().lockAuth(); });
  await open(page); await expect(page.getByText('尚無最近頁面')).toBeVisible(); await page.keyboard.press('Escape');
});

test('real Calendar and Focus panels deny switching without cancelling their owners', async ({ page }) => {
  await boot(page); await root(page, 'calendar');
  await page.getByRole('gridcell').nth(10).click(); await expect(page.locator('#calendar-utility-panel')).toBeVisible();
  // The existing modal makes the Orb unavailable; no second overlay can be opened.
  await expect(modal(page)).toHaveCount(0); await page.getByRole('button', { name: '關閉日程面板' }).click();
  await root(page, 'home');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('tidebound:open-quick', { detail: { task: 'Switcher safety fixture' } })));
  const panel = page.getByTestId('tidebound-quick-panel'); await expect(panel).toBeVisible(); await panel.getByRole('button', { name: '開始這一輪' }).click();
  await expect(modal(page)).toHaveCount(0); await panel.getByRole('button', { name: '關閉 TIDEBOUND 快捷面板' }).click();
  await open(page); await page.keyboard.press('Escape'); await root(page, 'chat'); await expect(page.getByTestId('route-focus-status')).toBeVisible();
  await page.getByTestId('route-focus-status').click(); await panel.getByRole('button', { name: '完整設定' }).click(); await expect(page.locator('.tidebound-window')).toBeVisible();
  await page.getByTestId('route-status-island').focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: '開啟最近頁面' })).toHaveAttribute('aria-disabled', 'true'); await expect(page.locator('.tidebound-window')).toBeVisible();
});

test('trusted touch swipe and horizontal browsing', async ({ page, context }, info) => {
  await boot(page); await root(page, 'music'); await root(page, 'home'); await open(page);
  const face = page.locator('[data-drag-page="home"]'); const b = (await face.boundingBox())!; const x = b.x + b.width / 2, y = b.y + b.height / 2;
  if (info.project.name === 'chromium') {
    const session = await context.newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) { await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 10 }] }); await page.waitForTimeout(40); }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await session.detach();
  } else await swipe(page, 'home', 0, -80);
  await expect(page.locator('[data-page-id="home"]')).toHaveCount(0); await expect(page).toHaveURL(/\/$/);
  await page.getByRole('button', { name: '關閉最近頁面' }).click(); await root(page, 'chat'); await root(page, 'music'); await open(page);
  await page.getByRole('button', { name: '下一張' }).click(); await expect(page.locator('[data-open-page="chat"]')).toBeFocused(); await page.keyboard.press('ArrowLeft'); await expect(page.locator('[data-open-page="music"]')).toBeFocused();
});

test('acceptance gate: Launcher pointer entry with active MusicIsland', async ({ page }, info) => {
  await boot(page, 390, '/music/library');
  await page.locator('input[accept*="audio"]').setInputFiles({ name: 'pointer-gate.wav', mimeType: 'audio/wav', buffer: wav(40, 440) });
  await page.locator('.rune-library__track').filter({ hasText: 'pointer-gate' }).last().click(); await expect(page.locator('.mc-seek')).toBeEnabled(); await page.locator('.mc-ctrl--play').click();
  await expect.poll(() => page.evaluate(() => (window as any).__e2e_musicAudio.currentTime)).toBeGreaterThan(0.5);
  await root(page, 'chat'); await expect(page.locator('.music-island')).not.toHaveClass(/music-island--home/); await page.waitForTimeout(450);
  const rect = (await page.getByTestId('route-status-island').boundingBox())!;
  // Trusted browser pointer input, without force-clicking or bypassing hit testing.
  await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.screenshot({ path: `${evidence}/${info.project.name}-pointer-gate.png` });
  await expect(page.getByRole('menu', { name: 'Rune 快捷工具' }), 'Normal Orb click must reach Launcher before a pointer user can enter Recent Pages').toBeVisible({ timeout: 1500 });
});

test('supplemental: light theme and reduced motion', async ({ page }, info) => {
  await boot(page); await page.getByRole('button', { name: '切換至淺色模式' }).click(); await expect(page.getByRole('button', { name: '切換至深色模式' })).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' }); await open(page);
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
  expect(await page.locator('.recent-pages-switcher__cards').evaluate(n => getComputedStyle(n).scrollSnapType)).toBe('none');
  await page.screenshot({ path: `${evidence}/${info.project.name}-light-reduced.png` });
  await page.getByRole('button', { name: '從最近頁面移除 Home' }).focus(); await page.keyboard.press('Enter'); await expect(page.getByText('尚無最近頁面')).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.getByTestId('route-status-island')).toBeFocused();
});

test('supplemental: unavailable native modal fails closed', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { value: undefined, configurable: true }); });
  await boot(page); await launcher(page); const action = page.getByRole('menuitem', { name: '開啟最近頁面' }); await expect(action).toHaveAttribute('aria-disabled', 'true'); await expect(page.getByText('此瀏覽器不支援安全的最近頁面視窗')).toBeVisible();
  await action.focus(); await page.keyboard.press('Enter'); await expect(modal(page)).toHaveCount(0); await expect(page).toHaveURL(/\/$/);
});

test('supplemental: objects unmount preserves MRU and auth lock clears it while detached', async ({ page }) => {
  await boot(page, 390, '/objects'); await expect(page.locator('#objects-root')).toBeVisible(); await page.locator('.olm-page-back').click(); await expect(page.getByTestId('route-status-island')).toBeVisible();
  await root(page, 'music'); await page.goBack(); await expect(page).toHaveURL(/\/$/); await page.goBack(); await expect(page.locator('#objects-root')).toBeVisible(); await expect(page.getByTestId('route-status-island')).toHaveCount(0);
  await page.goForward(); await expect(page.getByTestId('route-status-island')).toBeVisible(); await open(page); expect(await page.locator('[data-page-id]').evaluateAll(ns => ns.map(n => n.getAttribute('data-page-id')))).toEqual(['home', 'music']); await page.keyboard.press('Escape');
  await page.goBack(); await expect(page.locator('#objects-root')).toBeVisible();
  await page.evaluate(async () => { const { useAppStore } = await import('/src/store/useAppStore.ts'); useAppStore.setState(s => ({ auth: { ...s.auth, isUnlocked: true } })); useAppStore.getState().lockAuth(); });
  await page.goForward(); await expect(page.getByTestId('route-status-island')).toBeVisible(); await open(page); await expect(page.locator('[data-page-id]')).toHaveCount(1); await expect(page.locator('[data-page-id="home"]')).toBeVisible();
});
