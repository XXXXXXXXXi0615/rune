import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { unlockWithDefaults, prepareInteractiveApp, collectErrors, expectClean } from './helpers/unlock';

const evidence = 'docs/reports/evidence/observatory-agent-council-o1-p0a';

async function boot(page: Page, query = '', width = 390, height = 844) {
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.route('http://127.0.0.1:47832/**', route => route.fulfill({ status: 200, contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: ': test relay\n\n' }));
  await page.setViewportSize({ width, height });
  await page.goto(`/tidewatch?view=agent${query}`);
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('tidewatch-agent-view')).toBeVisible();
  return { errors };
}
async function openRoom(page: Page) {
  await page.getByTestId('agent-council-entry').click();
  const room = page.getByTestId('agent-council-room');
  await expect(room).toBeVisible();
  return room;
}
const storage = (page: Page) => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
const setScale = (page: Page, value: number) => page.locator('html').evaluate((el, scale) => el.style.setProperty('--font-scale', String(scale)), value);
const bubbleFont = (page: Page) => page.locator('.ac-bubble--deepseek p').first().evaluate(el => Number.parseFloat(getComputedStyle(el).fontSize));

test.beforeAll(async () => { await mkdir(evidence, { recursive: true }); });

test('title is Agent Council and identity detail is condensed, not shrunk', async ({ page }) => {
  const { errors } = await boot(page, '&council=dialogue');
  await openRoom(page);
  const heading = page.locator('.ac-room h2').first();
  await expect(heading).toHaveText('Agent Council');
  await expect(heading).not.toContainText('DeepSeek');
  await expect(page.locator('.ac-eyebrow')).toHaveText('OBSERVATORY');
  await expect(page.getByTestId('council-peer-deepseek').locator('.ac-peer-name strong')).toHaveText('DeepSeek');
  await expect(page.getByTestId('council-peer-codex').locator('.ac-peer-name strong')).toHaveText('Codex');
  await expect(page.getByTestId('council-peer-deepseek').locator('.ac-peer-name small')).toHaveText('PRIMARY');
  const model = page.getByTestId('council-model-deepseek');
  await expect(model).not.toHaveAttribute('open', '');
  const summarySize = await model.locator('summary').evaluate(el => Number.parseFloat(getComputedStyle(el).fontSize));
  expect(summarySize).toBeGreaterThanOrEqual(9.5);
  await model.locator('summary').click();
  await expect(model).toHaveAttribute('open', '');
  await expect(model.locator('code')).toContainText('deepseek-chat');
  for (const peer of ['deepseek', 'codex']) {
    const card = page.getByTestId(`council-peer-${peer}`);
    expect(await card.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
  const titleSize = await heading.evaluate(el => Number.parseFloat(getComputedStyle(el).fontSize));
  expect(titleSize).toBeGreaterThanOrEqual(15);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('Rune font scale 85/100/125 grows text without overflow', async ({ page }) => {
  const { errors } = await boot(page, '&council=dialogue');
  await openRoom(page);
  const sizes: number[] = [];
  for (const scale of [0.85, 1, 1.25]) {
    await setScale(page, scale);
    sizes.push(await bubbleFont(page));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    for (const peer of ['deepseek', 'codex']) {
      expect(await page.getByTestId(`council-peer-${peer}`).evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
    expect(await page.locator('.ac-thread').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
  expect(sizes[0]).toBeLessThan(sizes[1]);
  expect(sizes[1]).toBeLessThan(sizes[2]);
  expect(sizes[0]).toBeGreaterThanOrEqual(11);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('avatar falls back to the SVG mark without layout shift on image failure', async ({ page }) => {
  await boot(page, '&council=dialogue');
  await openRoom(page);
  await page.waitForTimeout(250);
  const codex = page.getByTestId('council-peer-codex').getByTestId('council-avatar-codex');
  await expect(codex.locator('svg')).toHaveCount(1);
  await expect(codex.locator('img')).toHaveCount(0);
  const before = (await page.getByTestId('council-peer-codex').boundingBox())!;
  await page.goto('/tidewatch?view=agent&council=dialogue&avatar-codex=url:data:image/png;base64,AAAA');
  await prepareInteractiveApp(page);
  await openRoom(page);
  await page.waitForTimeout(250);
  const broken = page.getByTestId('council-peer-codex').getByTestId('council-avatar-codex');
  await expect(broken.locator('svg')).toHaveCount(1);
  await expect(broken.locator('img')).toHaveCount(0);
  const after = (await page.getByTestId('council-peer-codex').boundingBox())!;
  expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(1);
  const box = (await broken.boundingBox())!;
  expect(Math.round(box.width)).toBe(30);
  expect(Math.round(box.height)).toBe(30);
});

test('a configured local asset renders a circular avatar through the existing asset store', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'IndexedDB Blob persistence is not supported by the WebKit harness (existing project convention).');
  const { errors } = await boot(page);
  await page.evaluate(async () => {
    // Deterministic 1x1 PNG: canvas.toBlob is not reliable in headless WebKit.
    const base64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const bytes = Uint8Array.from(atob(base64), value => value.charCodeAt(0));
    const blob = new Blob([bytes], { type: 'image/png' });
    const assets = await import(/* @vite-ignore */ '/src/store/assets.ts') as { saveAssetWithId: (id: string, blob: Blob, type: string) => Promise<void> };
    await assets.saveAssetWithId('council-avatar-test', blob, 'image/png');
  });
  await page.goto('/tidewatch?view=agent&council=dialogue&avatar-deepseek=asset:council-avatar-test');
  await prepareInteractiveApp(page);
  await openRoom(page);
  const avatar = page.getByTestId('council-peer-deepseek').getByTestId('council-avatar-deepseek');
  const image = avatar.locator('img');
  await expect(image).toHaveCount(1);
  await expect.poll(() => image.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const style = await avatar.evaluate(el => {
    const computed = getComputedStyle(el);
    return { radius: computed.borderRadius, width: computed.width, height: computed.height, overflow: computed.overflow };
  });
  expect(style.radius).toBe('50%');
  expect(style.width).toBe('30px');
  expect(style.height).toBe('30px');
  expect(style.overflow).toBe('hidden');
  expect(await image.evaluate(el => getComputedStyle(el).objectFit)).toBe('cover');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('icon controls keep accessible names, visible status text and 44px targets', async ({ page }) => {
  const { errors } = await boot(page, '&council=delegating');
  await openRoom(page);
  const panel = page.getByRole('button', { name: 'Activity Console', exact: true });
  const close = page.getByTestId('agent-council-close');
  const stop = page.getByTestId('council-stop');
  const send = page.getByTestId('council-send');
  await expect(panel.locator('svg')).toHaveCount(1);
  await expect(panel).toHaveAttribute('title', '返回 Activity Console');
  await expect(close.locator('svg')).toHaveCount(1);
  await expect(close).toHaveAttribute('aria-label', '關閉對話室');
  await expect(stop.locator('svg')).toHaveCount(1);
  await expect(stop).toContainText('停止');
  await expect(send.locator('svg')).toHaveCount(1);
  await expect(send).toContainText('送出');
  const copy = page.getByTestId('council-copy-g1');
  await expect(copy.locator('svg')).toHaveCount(1);
  await expect(copy).toHaveAttribute('aria-label', '複製使用者訊息');
  for (const target of [panel, close, stop, send, copy]) {
    const box = (await target.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  // Stop must never read as the room close control.
  expect(await stop.getAttribute('aria-label')).toBeNull();
  await expect(page.getByRole('button', { name: '停止' }).and(stop)).toHaveCount(1);
  await expect(close).not.toHaveText('停止');
  await expect(page.getByTestId('council-job')).toContainText('%');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('composer clears the Dock and stays reachable in a keyboard-sized viewport', async ({ page }) => {
  const { errors } = await boot(page, '&council=dialogue', 390, 844);
  await openRoom(page);
  await page.evaluate(() => { const main = document.querySelector('main.app-main'); if (main) main.scrollTop = main.scrollHeight; });
  await page.waitForTimeout(150);
  const dock = page.locator('.mobile-tab-bar');
  if (await dock.count()) {
    const dockBox = (await dock.boundingBox())!;
    const composer = (await page.locator('.ac-composer').boundingBox())!;
    expect(composer.y + composer.height).toBeLessThanOrEqual(dockBox.y + 1);
  }
  await page.setViewportSize({ width: 390, height: 420 });
  const textarea = page.getByTestId('council-composer');
  await textarea.scrollIntoViewIfNeeded();
  await textarea.focus();
  await expect(textarea).toBeFocused();
  const box = (await textarea.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(420);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('the room keeps exactly one optical layer and no runtime side effects', async ({ page }) => {
  const { errors } = await boot(page, '&council=dialogue');
  const before = await storage(page);
  const requests: string[] = [];
  page.on('request', request => { if (!request.url().includes('/@vite') && !request.url().includes('.tsx') && !request.url().includes('.ts')) requests.push(`${request.method()} ${request.url()}`); });
  await openRoom(page);
  const blurOwners = await page.locator('.ac-room, .ac-room *').evaluateAll(nodes => nodes.filter(node => {
    const value = getComputedStyle(node).backdropFilter;
    return value && value !== 'none';
  }).length);
  expect(blurOwners).toBe(1);
  expect(await page.locator('.ac-bubble').first().evaluate(el => getComputedStyle(el).backdropFilter)).toBe('none');
  await page.getByTestId('council-composer').fill('測試訊息');
  await page.getByTestId('council-send').click();
  expect(await storage(page)).toEqual(before);
  expect(requests.filter(entry => entry.startsWith('POST') || /4783\d|council-|bridge/i.test(entry))).toEqual([]);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const state of ['offline', 'dialogue', 'delegating', 'completed', 'failed'] as const) {
  test(`state ${state} renders the new chrome without overflow`, async ({ page }) => {
    const { errors } = await boot(page, state === 'offline' ? '' : `&council=${state}`);
    const room = await openRoom(page);
    await expect(room).toHaveAttribute('data-council-state', state);
    await expect(page.locator('.ac-peer')).toHaveCount(2);
    await expect(page.locator('.ac-room h2').first()).toHaveText('Agent Council');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    expect(await room.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('cancelled state after stop keeps the chrome and the visible status text', async ({ page }) => {
  const { errors } = await boot(page, '&council=delegating');
  const room = await openRoom(page);
  await page.getByTestId('council-stop').click();
  await expect(room).toHaveAttribute('data-council-state', 'cancelled');
  await expect(page.locator('.ac-note').last()).toContainText('已停止');
  await expect(page.getByTestId('council-stop')).toBeDisabled();
  await expect(page.locator('.ac-job')).toContainText('cancelled');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const [width, height] of [[360, 800], [390, 844], [430, 932], [390, 500], [1440, 900]] as const) {
  test(`geometry ${width}x${height} stays inside the shell`, async ({ page }) => {
    const { errors } = await boot(page, '&council=dialogue', width, height);
    if (width === 1440) await page.locator('#app').evaluate(el => { el.style.width = '430px'; el.style.maxWidth = '430px'; });
    const room = await openRoom(page);
    const box = (await room.boundingBox())!;
    const limit = width === 1440 ? 406 : width + 1;
    expect(box.width).toBeLessThanOrEqual(limit);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    expect(await page.locator('#app').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`after visual ${theme}`, async ({ page }) => {
    const { errors } = await boot(page, '&council=dialogue');
    await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
    await openRoom(page);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${evidence}/after-dialogue-390-${theme}.png` });
    await page.getByTestId('council-message-d3').scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${evidence}/after-tool-390-${theme}.png` });
    await page.goto('/tidewatch?view=agent');
    await prepareInteractiveApp(page);
    await openRoom(page);
    await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${evidence}/after-offline-390-${theme}.png` });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('after visual font scale 125', async ({ page }) => {
  const { errors } = await boot(page, '&council=dialogue');
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await openRoom(page);
  await setScale(page, 1.25);
  await page.evaluate(() => { const main = document.querySelector('main.app-main'); if (main) main.scrollTop = 0; });
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${evidence}/after-dialogue-125-light.png` });
  const send = page.getByTestId('council-send');
  await send.scrollIntoViewIfNeeded();
  await expect(send).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});
