import { test, expect, type Page, type Locator } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = process.env.RUNE_VIEWER_R1_EVIDENCE || '/Users/shidaoxiang/Documents/Rune-Moments-Original-Viewer-R1-20261106';
const beforeOnly = process.env.RUNE_VIEWER_R1_BEFORE === '1';

async function decoded(viewer: Locator) {
  await expect.poll(() => viewer.locator('img').evaluate(e => (e as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await viewer.locator('img').evaluate(async e => {
    await (e as HTMLImageElement).decode();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

test('wide desktop, actual reading threshold, pending load, unmount and safe focus fallback', async ({ browser }, info) => {
  test.skip(beforeOnly, 'Additional lifecycle acceptance is R1-only.');
  test.setTimeout(90000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
  await page.route(/https:\/\/fonts\.googleapis\.com\//, route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await unlockWithDefaults(page); await page.goto('/chat/moments'); await prepareInteractiveApp(page);
  await page.locator('#app').evaluate((e: HTMLElement) => e.style.setProperty('--app-preview-max-width', '1440px'));
  await seed(page);
  const thumb = page.getByRole('button', { name: '開啟圖片 1，共 5 張' });
  await thumb.click(); const viewer = page.getByRole('dialog', { name: '圖片檢視器' }); await decoded(viewer);
  const reader = viewer.getByRole('region', { name: '原圖閱讀區' });
  expect((await viewer.boundingBox())!.width).toBeGreaterThan(1300);
  await expect(viewer).toHaveAttribute('data-mode', 'fit-width');
  mkdirSync(`${out}/after`, { recursive: true });
  for (const theme of ['light', 'dark']) {
    await page.keyboard.press('Escape');
    if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('.home-theme-toggle').click();
    // Pointer activation with a different prior focus must return to the image.
    await page.locator('.home-theme-toggle').evaluate((e: HTMLElement) => e.focus());
    await thumb.click(); await decoded(viewer);
    await page.screenshot({ path: `${out}/after/1440-wide-${theme}-${info.project.name}-tall-top.png`, animations: 'disabled', timeout: 30000 });
    await viewer.getByRole('button', { name: '下一張圖片' }).click(); await decoded(viewer);
    // A portrait in a truly wide reading region can cross the same 1.5 threshold.
    const expected = await reader.evaluate(e => { const img = e.querySelector('img')!; return img.naturalHeight / img.naturalWidth * e.clientWidth > e.clientHeight * 1.5 ? 'fit-width' : 'contain'; });
    await expect(viewer).toHaveAttribute('data-mode', expected);
    await viewer.getByRole('button', { name: '下一張圖片' }).click(); await decoded(viewer); await expect(viewer).toHaveAttribute('data-mode', 'contain');
    await page.keyboard.press('ArrowLeft'); await decoded(viewer); await page.keyboard.press('ArrowLeft'); await decoded(viewer);
  }
  // ResizeObserver must use the actual reader, including safe-area changes.
  await page.locator('#app').evaluate((e: HTMLElement) => { e.style.setProperty('--app-preview-max-width', '430px'); e.style.setProperty('--r1-unrelated-live-style', 'retained'); });
  await expect.poll(async () => (await viewer.boundingBox())!.width).toBeLessThanOrEqual(430);
  await expect(viewer).toHaveAttribute('data-mode', 'fit-width');
  const baseline = await page.locator('.app-main').evaluate(e => ({ overflow: e.style.overflow, top: e.scrollTop }));
  // Simulate removal/unmount while open; no shared Overlay changes are involved.
  await page.evaluate(async () => { const resource = performance.getEntriesByType('resource').map(e => e.name).find(n => n.includes('/src/features/moments/store.ts'))!; (await import(resource)).useMomentsStore.setState({ posts: [] }); });
  await expect(viewer).toHaveCount(0);
  await expect(page.getByRole('button', { name: '開啟聊天導航' })).toBeFocused();
  await expect(page.locator('.app-workspace')).not.toHaveAttribute('inert', '');
  await expect(page.locator('.app-main')).toHaveCSS('overflow-y', 'auto');
  expect(await page.locator('#app').evaluate(e => e.style.getPropertyValue('--r1-unrelated-live-style'))).toBe('retained');
  // Force pending natural dimensions with an HTTP response held by the fixture.
  const png = await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 500; c.height = 5000; const b = await new Promise<Blob>(r => c.toBlob(b => r(b!))); return [...new Uint8Array(await b.arrayBuffer())]; });
  let release!: () => void; const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/r1-pending.png', async route => { await held; await route.fulfill({ contentType: 'image/png', body: Buffer.from(png) }); });
  // Mount the actual component with the same public props to isolate delayed loading.
  await page.evaluate(async () => {
    const reactModule = await import('/node_modules/.vite/deps/react.js'); const React = reactModule.default ?? reactModule;
    const domModule = await import('/node_modules/.vite/deps/react-dom_client.js'); const { createRoot } = domModule.default ?? domModule;
    const resource = performance.getEntriesByType('resource').map(e => e.name).find(n => n.includes('/src/components/chat/moments/MomentImageViewer.tsx')) || '/src/components/chat/moments/MomentImageViewer.tsx';
    const { MomentImageViewer } = await import(resource); const host = document.createElement('div'); document.getElementById('app')!.append(host);
    const root = createRoot(host); root.render(React.createElement(MomentImageViewer, { urls: ['/r1-pending.png'], index: 0, onIndex: () => {}, onClose: () => { root.unmount(); host.remove(); } }));
  });
  await expect(viewer.getByRole('status')).toHaveText('圖片載入中');
  await expect(viewer.getByRole('button', { name: '適合寬度', exact: true })).toBeDisabled();
  release(); await decoded(viewer); await expect(viewer).toHaveAttribute('data-mode', 'fit-width');
  await viewer.getByRole('button', { name: '適合畫面', exact: true }).click(); await expect(viewer).toHaveAttribute('data-mode', 'contain');
  await viewer.getByRole('button', { name: '適合寬度', exact: true }).click(); await reader.focus(); await page.keyboard.press('End');
  await expect.poll(() => reader.evaluate(e => e.scrollHeight - e.clientHeight - e.scrollTop)).toBeLessThan(2);
  await page.keyboard.press('Escape'); await expect(viewer).toHaveCount(0); await expect(page.locator('.app-main')).toHaveCSS('overflow-y', 'auto');
  expect(errors).toEqual([]);
  writeFileSync(`${out}/after/extra-${info.project.name}.json`, JSON.stringify({ baselineWhileLocked: baseline, wideDesktop: true, pendingLoad: true, unmountRestored: true, unrelatedStylePreserved: true, focusFallback: true, errors, physicalDevice: 'NOT TESTED' }, null, 2));
  await context.close();
});

async function seed(page: Page) {
  return page.evaluate(async () => {
    const resource = (s: string) => performance.getEntriesByType('resource').map(e => e.name).find(n => n.includes(s)) || s;
    const { savePortableAsset, getAsset } = await import(resource('/src/store/assets.ts'));
    const { useMomentsStore } = await import(resource('/src/features/moments/store.ts'));
    const media = [], hashes: Record<string, string> = {};
    const hash = async (b: Blob) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))).map(v => v.toString(16).padStart(2, '0')).join('');
    for (const [w, h] of [[500, 5000], [800, 1200], [1600, 900], [800, 800], [0, 0]]) {
      let blob: Blob;
      if (!w) blob = new Blob(['invalid-image-r1'], { type: 'image/png' });
      else {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d')!; x.fillStyle = '#f5eadd'; x.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 150) {
          x.fillStyle = y % 300 === 0 ? '#213d56' : '#705a84'; x.fillRect(0, y, w, 100);
          x.fillStyle = 'white'; x.font = '32px sans-serif'; x.fillText(`${w}×${h} · row ${y / 150}`, 20, y + 60);
        }
        blob = await new Promise<Blob>(r => c.toBlob(b => r(b!)));
      }
      const assetId = await savePortableAsset(blob, 'image'); hashes[assetId] = await hash((await getAsset(assetId))!);
      // Intentionally omit dimension metadata: viewer must use the decoded original.
      media.push({ id: assetId, assetId, order: media.length, crop: { aspect: '4:5', x: 33, y: 67, zoom: 1.5 } });
    }
    const post = { id: 'viewer-r1', authorId: 'user:self', createdAt: Date.now(), text: '原圖閱讀 R1', media, visibility: 'everyone', likedBy: [], commentIds: [] };
    useMomentsStore.setState({ hydrated: true, loading: false, posts: [post], comments: [] });
    return { hashes, media: JSON.stringify(media) };
  });
}

async function swipe(viewer: Locator, dx: number, dy: number) {
  await viewer.dispatchEvent('touchstart', { touches: [{ identifier: 1, clientX: 180, clientY: 180 }] });
  await viewer.dispatchEvent('touchend', { changedTouches: [{ identifier: 1, clientX: 180 + dx, clientY: 180 + dy }] });
}

for (const width of [360, 390, 430, 1440]) for (const theme of ['light', 'dark']) {
  test(`${width} ${theme}: original reader contract`, async ({ browser }, info) => {
    test.setTimeout(90000);
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 932 }, hasTouch: width < 600, deviceScaleFactor: width === 430 ? 3 : 1, reducedMotion: theme === 'dark' ? 'reduce' : 'no-preference' });
    const page = await context.newPage(); const errors: string[] = [];
    await page.route(/https:\/\/fonts\.googleapis\.com\//, route => route.fulfill({ status: 200, contentType: 'text/css', body: '/* deterministic local-font acceptance */' }));
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
    await unlockWithDefaults(page); await page.goto('/chat/moments'); await prepareInteractiveApp(page);
    if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('.home-theme-toggle').click();
    const original = await seed(page);
    const thumb = page.getByRole('button', { name: '開啟圖片 1，共 5 張' });
    await expect(thumb.locator('img')).toBeVisible();
    const originalUrls = await page.locator('.moment-media-cell img').evaluateAll(nodes => nodes.map(e => e.getAttribute('src')));
    const originalUrl = await thumb.locator('img').getAttribute('src');
    const main = page.locator('.app-main');
    // Exercise restoration of existing inline values and a nonzero background position.
    await main.evaluate(e => { e.style.setProperty('overscroll-behavior', 'auto', 'important'); e.scrollTop = 80; });
    await thumb.evaluate((e: HTMLElement) => e.focus({ preventScroll: true }));
    const background = await main.evaluate(e => ({ style: e.getAttribute('style'), top: e.scrollTop }));
    await thumb.press('Enter');
    const viewer = page.getByRole('dialog', { name: '圖片檢視器' });
    await expect(viewer).toBeVisible(); await decoded(viewer);
    const dir = `${out}/${beforeOnly ? 'before' : 'after'}`; mkdirSync(dir, { recursive: true });
    const prefix = `${dir}/${width}-${theme}-${info.project.name}`;
    await page.screenshot({ path: `${prefix}-tall-top.png`, animations: 'disabled', timeout: 30000 });
    if (beforeOnly) {
      for (const shape of ['portrait', 'landscape', 'square']) {
        await page.keyboard.press('ArrowRight'); await decoded(viewer);
        await page.screenshot({ path: `${prefix}-${shape}.png`, animations: 'disabled', timeout: 30000 });
      }
      await context.close(); return;
    }
    await page.locator('.app-workspace').evaluate((e: HTMLElement) => {
      e.dataset.r1BackgroundClicks = '0';
      e.addEventListener('click', () => { e.dataset.r1BackgroundClicks = String(Number(e.dataset.r1BackgroundClicks) + 1); });
    });
    const reader = viewer.getByRole('region', { name: '原圖閱讀區' });
    await expect(viewer).toHaveAttribute('data-mode', 'fit-width');
    await expect(viewer.locator('img')).toHaveAttribute('src', originalUrl!);
    await expect(viewer.getByRole('button', { name: '關閉圖片檢視器' })).toBeFocused();
    await expect(main).toHaveCSS('overflow-y', 'hidden');
    await expect(page.locator('.app-workspace')).toHaveAttribute('inert', '');
    await reader.evaluate(e => { e.scrollTop = e.scrollHeight; });
    await expect.poll(() => reader.evaluate(e => e.scrollHeight - e.clientHeight - e.scrollTop)).toBeLessThan(2);
    const bottom = await reader.evaluate(e => ({ top: e.scrollTop, height: e.clientHeight, total: e.scrollHeight, image: e.querySelector('img')!.getBoundingClientRect().toJSON() }));
    expect(bottom.top).toBeGreaterThan(2000);
    await page.screenshot({ path: `${prefix}-tall-bottom.png`, animations: 'disabled', timeout: 30000 });
    // Wheel and keyboard reading reach both ends without scrolling the feed.
    await reader.focus(); await page.keyboard.press('Home'); await expect.poll(() => reader.evaluate(e => e.scrollTop)).toBe(0);
    await page.keyboard.press('PageDown'); await expect.poll(() => reader.evaluate(e => e.scrollTop)).toBeGreaterThan(0);
    await page.keyboard.press('End'); await expect.poll(() => reader.evaluate(e => e.scrollHeight - e.clientHeight - e.scrollTop)).toBeLessThan(2);
    await page.mouse.wheel(0, 800);
    expect(await main.evaluate(e => e.scrollTop)).toBe(background.top);
    await swipe(reader, -100, 4); await expect(viewer.locator('.moment-viewer-count')).toHaveText('1 / 5');
    await swipe(reader, 55, 500); await expect(viewer.locator('.moment-viewer-count')).toHaveText('1 / 5');
    await viewer.getByRole('button', { name: '適合畫面', exact: true }).click();
    await expect(viewer).toHaveAttribute('data-mode', 'contain'); expect(await reader.evaluate(e => e.scrollTop)).toBe(0);
    await swipe(reader, 55, 500); await expect(viewer.locator('.moment-viewer-count')).toHaveText('1 / 5');
    await swipe(reader, -100, 5); await decoded(viewer); await expect(viewer.locator('.moment-viewer-count')).toHaveText('2 / 5');
    await expect(viewer).toHaveAttribute('data-mode', 'contain');
    for (const [shape, count] of [['portrait', 2], ['landscape', 3], ['square', 4]] as const) {
      if (count !== 2) { await viewer.getByRole('button', { name: '下一張圖片' }).click(); await decoded(viewer); }
      await expect(viewer).toHaveAttribute('data-mode', 'contain');
      await expect(viewer.locator('img')).toHaveAttribute('src', originalUrls[count - 1]!);
      await page.screenshot({ path: `${prefix}-${shape}.png`, animations: 'disabled', timeout: 30000 });
    }
    await viewer.getByRole('button', { name: '下一張圖片' }).click();
    await expect(viewer.getByRole('status')).toHaveText('圖片無法載入');
    await expect(viewer.getByRole('button', { name: '適合寬度', exact: true })).toBeDisabled();
    await viewer.getByRole('button', { name: '下一張圖片' }).click(); await decoded(viewer);
    await expect(viewer).toHaveAttribute('data-mode', 'fit-width'); expect(await reader.evaluate(e => e.scrollTop)).toBe(0);
    await viewer.getByRole('button', { name: '適合畫面', exact: true }).click();
    await viewer.getByRole('button', { name: '下一張圖片' }).click(); await decoded(viewer);
    await viewer.getByRole('button', { name: '上一張圖片' }).click(); await decoded(viewer);
    await expect(viewer).toHaveAttribute('data-mode', 'fit-width');
    // Background taps never dismiss or reach the post; focus cannot leave the dialog.
    await viewer.click({ position: { x: 3, y: 3 } }); await expect(viewer).toBeVisible();
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press(i < 6 ? 'Tab' : 'Shift+Tab');
      expect(await viewer.evaluate(e => e.contains(document.activeElement))).toBe(true);
    }
    await page.locator('.home-theme-toggle').evaluate((e: HTMLElement) => e.focus());
    expect(await viewer.evaluate(e => e.contains(document.activeElement))).toBe(true);
    // Simulated insets use the component's env-backed local variables, not global Shell changes.
    await viewer.evaluate((e: HTMLElement) => { e.style.setProperty('--moment-viewer-safe-top', '47px'); e.style.setProperty('--moment-viewer-safe-bottom', '34px'); e.style.setProperty('--moment-viewer-safe-left', '12px'); e.style.setProperty('--moment-viewer-safe-right', '12px'); });
    const safe = await viewer.evaluate(e => { const v = e.getBoundingClientRect(), close = e.querySelector('.moment-viewer-close')!.getBoundingClientRect(), footer = e.querySelector('.moment-viewer-footer')!.getBoundingClientRect(); return { top: close.top - v.top, bottom: v.bottom - footer.bottom, width: v.width, scroll: e.scrollWidth }; });
    expect(safe.top).toBeGreaterThanOrEqual(47); expect(safe.bottom).toBeGreaterThanOrEqual(34); expect(safe.scroll).toBeLessThanOrEqual(safe.width + 1);
    await page.screenshot({ path: `${prefix}-safe-area.png`, animations: 'disabled', timeout: 30000 });
    await expect(page.locator('.app-workspace')).toHaveAttribute('data-r1-background-clicks', '0');
    await page.keyboard.press('Escape'); await expect(viewer).toHaveCount(0); await expect(thumb).toBeFocused();
    expect(await main.evaluate(e => e.getAttribute('style'))).toBe(background.style);
    expect(await main.evaluate(e => e.scrollTop)).toBe(background.top);
    await expect(page.locator('.app-workspace')).not.toHaveAttribute('inert', '');
    await thumb.click();
    if (width < 600) await viewer.getByRole('button', { name: '關閉圖片檢視器' }).tap();
    else await viewer.getByRole('button', { name: '關閉圖片檢視器' }).click();
    await expect(thumb).toBeFocused();
    const final = await page.evaluate(async () => {
      const resource = (s: string) => performance.getEntriesByType('resource').map(e => e.name).find(n => n.includes(s)) || s;
      const { getAsset } = await import(resource('/src/store/assets.ts')); const { useMomentsStore } = await import(resource('/src/features/moments/store.ts'));
      const media = useMomentsStore.getState().posts[0].media; const hashes: Record<string, string> = {};
      for (const item of media) hashes[item.assetId] = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await (await getAsset(item.assetId))!.arrayBuffer()))).map(v => v.toString(16).padStart(2, '0')).join('');
      return { hashes, media: JSON.stringify(media) };
    });
    expect(final).toEqual(original);
    await page.getByRole('button', { name: '開啟聊天導航' }).click();
    await expect(page.getByRole('dialog', { name: '聊天導航' }).getByRole('link', { name: '朋友圈' })).toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
    writeFileSync(`${prefix}.json`, JSON.stringify({ original, final, bottom, safe, errors, mode: 'Candidate B', physicalDevice: 'NOT TESTED' }, null, 2));
    await context.close();
  });
}

test('published image survives viewer modes, refresh and existing three-route navigation', async ({ page }, info) => {
  test.skip(beforeOnly, 'R1 regression only.');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(/https:\/\/fonts\.googleapis\.com\//, route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await unlockWithDefaults(page); await page.goto('/chat/moments'); await prepareInteractiveApp(page);
  await page.getByRole('button', { name: /發一條動態|發第一條/ }).first().click();
  await page.getByLabel('動態內容').fill('R1 genuine upload regression');
  await page.locator('input[type=file][multiple]').setInputFiles('public/assets/navigation/rune-chat-moon-orb.png');
  await expect(page.locator('.moments-compose-preview img')).toBeVisible();
  await page.getByRole('button', { name: '發佈', exact: true }).click();
  const post = page.locator('.moment-post').filter({ hasText: 'R1 genuine upload regression' });
  await post.getByRole('button', { name: '開啟圖片 1，共 1 張' }).click();
  const viewer = page.getByRole('dialog', { name: '圖片檢視器' }); await decoded(viewer);
  await viewer.getByRole('button', { name: '適合寬度', exact: true }).click();
  await viewer.getByRole('button', { name: '適合畫面', exact: true }).click();
  await page.keyboard.press('Escape'); await page.reload(); await prepareInteractiveApp(page);
  await expect(post.locator('.moment-media-cell img')).toBeVisible();
  const menu = page.getByRole('button', { name: '開啟聊天導航' });
  const drawer = page.getByRole('dialog', { name: '聊天導航' });
  for (const [label, route] of [['訊息', '/chat'], ['朋友圈', '/chat/moments']]) {
    await menu.click(); await drawer.getByRole('link', { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${route}$`));
    await menu.click(); await expect(drawer.getByRole('link', { name: label, exact: true })).toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('Escape');
  }
  await expect(post.locator('.moment-media-cell img')).toBeVisible(); expect(errors).toEqual([]);
  writeFileSync(`${out}/after/upload-navigation-${info.project.name}.json`, JSON.stringify({ upload: true, refreshRetained: true, routes: ['/chat', '/chat/moments'], errors }, null, 2));
});
