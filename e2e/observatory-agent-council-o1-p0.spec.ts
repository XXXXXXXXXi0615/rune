import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { unlockWithDefaults, prepareInteractiveApp, collectErrors, expectClean } from './helpers/unlock';

const evidence = 'docs/reports/evidence/observatory-agent-council-o1-p0';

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

test.beforeAll(async () => { await mkdir(evidence, { recursive: true }); });

test('offline is explicit, shows no agent answer and writes no storage', async ({ page }) => {
  const { errors } = await boot(page);
  await expect(page.getByTestId('agent-council-entry-state')).toHaveText('Offline');
  const before = await storage(page);
  const room = await openRoom(page);
  await expect(room).toHaveAttribute('data-council-state', 'offline');
  await expect(room).toHaveAttribute('data-council-mode', 'offline');
  const peers = page.locator('.ac-peer');
  await expect(peers).toHaveCount(2);
  for (const peer of await peers.all()) {
    await expect(peer).toHaveAttribute('data-connection', 'offline');
    await expect(peer.locator('.ac-peer-state')).toHaveText('Offline');
    await expect(peer.locator('code')).toHaveText('— 未連線');
  }
  await expect(page.getByTestId('council-offline')).toBeVisible();
  await expect(page.locator('[data-kind="text"]')).toHaveCount(0);
  await expect(page.locator('.ac-bubble')).toHaveCount(0);
  await expect(page.getByTestId('council-composer')).toBeDisabled();
  await expect(page.getByTestId('council-send')).toBeDisabled();
  expect(await storage(page)).toEqual(before);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const [width, height] of [[360, 800], [390, 844], [430, 932]] as const) {
  test(`layout ${width}x${height}: no horizontal overflow and reachable controls`, async ({ page }) => {
    const { errors } = await boot(page, '&council=dialogue', width, height);
    const room = await openRoom(page);
    const overflow = await page.evaluate(() => ({
      doc: document.documentElement.scrollWidth - window.innerWidth,
      app: document.getElementById('app')?.scrollWidth ?? 0,
      appClient: document.getElementById('app')?.clientWidth ?? 0,
    }));
    expect(overflow.doc).toBeLessThanOrEqual(1);
    expect(overflow.app - overflow.appClient).toBeLessThanOrEqual(1);
    const box = (await room.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(-1);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    for (const peer of await page.locator('.ac-peer').all()) {
      const peerBox = (await peer.boundingBox())!;
      expect(peerBox.x + peerBox.width).toBeLessThanOrEqual(box.x + box.width + 1);
    }
    const entryExit = page.getByRole('button', { name: 'Activity Console' });
    expect((await entryExit.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const send = page.getByTestId('council-send');
    await send.scrollIntoViewIfNeeded();
    expect((await send.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(send).toBeVisible();
    const longBubble = page.locator('[data-role="user"] .ac-bubble').last();
    const wrap = await longBubble.evaluate(el => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(wrap.scroll - wrap.client).toBeLessThanOrEqual(1);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('1440 viewport with 430 shell keeps the room inside the container', async ({ page }) => {
  const { errors } = await boot(page, '&council=dialogue', 1440, 900);
  await page.locator('#app').evaluate(el => { el.style.width = '430px'; el.style.maxWidth = '430px'; });
  const room = await openRoom(page);
  await expect.poll(() => room.evaluate(el => el.getBoundingClientRect().width)).toBeLessThanOrEqual(406);
  const overflow = await page.locator('#app').evaluate(el => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('fixture dialogue: sides, distinct agents, tool call, code, copy and composer', async ({ page }) => {
  const { errors } = await boot(page, '&council=dialogue');
  const room = await openRoom(page);
  await expect(room).toHaveAttribute('data-council-state', 'dialogue');
  await expect(page.getByTestId('council-preview-banner')).toContainText('PREVIEW');

  const userRow = page.locator('.ac-row--user').first();
  const agentRow = page.locator('[data-role="deepseek"]').first();
  expect(await userRow.evaluate(el => getComputedStyle(el).justifyContent)).toBe('flex-end');
  expect(await agentRow.evaluate(el => getComputedStyle(el).justifyContent)).toBe('flex-start');
  const [userBox, agentBox] = [(await userRow.locator('.ac-bubble').boundingBox())!, (await agentRow.locator('.ac-bubble').boundingBox())!];
  expect(userBox.x + userBox.width).toBeGreaterThan(agentBox.x + agentBox.width);
  expect(userBox.x).toBeGreaterThan(agentBox.x);

  const dsh = await page.locator('.ac-bubble--deepseek').first().evaluate(el => getComputedStyle(el).backgroundColor);
  const codex = await page.locator('.ac-bubble--codex').first().evaluate(el => getComputedStyle(el).backgroundColor);
  expect(dsh).not.toBe(codex);

  const tool = page.locator('[data-kind="tool"]');
  await expect(tool).toHaveCount(1);
  await expect(tool.locator('.ac-tool-label')).toHaveText('TOOL CALL');
  expect(await tool.locator('.ac-tool-args').evaluate(el => getComputedStyle(el).fontFamily)).toContain('monospace');
  await expect(tool.locator('.ac-tool-result')).toContainText('write_performed: false');

  const code = page.locator('.ac-code');
  await expect(code).toHaveCount(1);
  await expect(code).toHaveAttribute('data-lang', 'text');
  expect(await code.evaluate(el => getComputedStyle(el).overflowX)).toBe('auto');

  await page.getByTestId('council-copy-d1').click();
  await expect(page.locator('.ac-copy-state')).toHaveText('已複製');

  const composer = page.getByTestId('council-composer');
  await expect(composer).toBeEnabled();
  await composer.fill('第一行\n第二行');
  await expect(composer).toHaveValue('第一行\n第二行');
  await page.getByTestId('council-send').click();
  const local = page.locator('.ac-row--user').last();
  await expect(local.locator('.ac-chip')).toHaveText('未送出');
  await expect(page.locator('.ac-composer-note')).toContainText('訊息留在本機，未送出');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('stop control is keyboard reachable and terminates the running tool call', async ({ page }) => {
  const { errors } = await boot(page, '&council=delegating');
  const room = await openRoom(page);
  const bar = page.getByRole('progressbar', { name: '任務進度' });
  await expect(bar).toHaveAttribute('aria-valuenow', '62');
  const stop = page.getByTestId('council-stop');
  await expect(stop).toBeEnabled();
  await stop.focus();
  await page.keyboard.press('Enter');
  await expect(room).toHaveAttribute('data-council-state', 'cancelled');
  await expect(page.locator('[data-kind="tool"]')).toHaveAttribute('data-state', 'stopped');
  await expect(page.locator('.ac-note').last()).toContainText('已停止');
  await expect(stop).toBeDisabled();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('failed state names the layer and offers no retry in O1-P0', async ({ page }) => {
  const { errors } = await boot(page, '&council=failed');
  const room = await openRoom(page);
  await expect(room).toHaveAttribute('data-council-state', 'failed');
  await expect(page.locator('.ac-bubble.is-error')).toBeVisible();
  await expect(page.locator('.ac-error-label')).toHaveText('ERROR · Codex provider');
  await expect(page.getByTestId('council-job')).toHaveAttribute('data-state', 'failed');
  await expect(page.getByRole('button', { name: /重試/ })).toHaveCount(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('keyboard entry, internal focus and Escape return to the existing console', async ({ page }) => {
  const { errors } = await boot(page, '&council=dialogue');
  const entry = page.getByTestId('agent-council-entry');
  await entry.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('agent-council-room')).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe('agent-council-room');
  await page.getByTestId('council-composer').focus();
  await expect(page.getByTestId('council-composer')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('agent-council-room')).toHaveCount(0);
  await expect(page.getByTestId('agent-council-entry')).toBeFocused();
  await expect(page.getByTestId('tidewatch-agent-view')).toBeVisible();
  await expect(page.locator('.tw-agent-console')).toBeVisible();
  await expect(page.getByTestId('tidewatch-codex-bridge')).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('reduced motion and increased contrast fall back to a solid, static surface', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', contrast: 'more' });
  const { errors } = await boot(page, '&council=dialogue');
  const room = await openRoom(page);
  await expect(room).toBeVisible();
  const bubble = await page.locator('.ac-bubble--deepseek').first().evaluate(el => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, filter: style.backdropFilter };
  });
  expect(bubble.background).toMatch(/^rgb\(/);
  expect(bubble.filter === 'none' || bubble.filter === '').toBe(true);
  const duration = await page.locator('.ac-job-track i').evaluate(el => getComputedStyle(el).transitionDuration);
  expect(parseFloat(duration)).toBeLessThanOrEqual(0.02);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('short viewport 390x500 scrolls internally without clipping the composer', async ({ page }) => {
  const { errors } = await boot(page, '&council=dialogue', 390, 500);
  await openRoom(page);
  const thread = page.getByTestId('council-thread');
  const metrics = await thread.evaluate(el => ({ scroll: el.scrollHeight, client: el.clientHeight, overflow: getComputedStyle(el).overflowY }));
  expect(metrics.overflow).toBe('auto');
  expect(metrics.scroll).toBeGreaterThan(metrics.client);
  await page.getByTestId('council-send').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('council-composer')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('touch opens the room and terminates a running job', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.route('http://127.0.0.1:47832/**', route => route.fulfill({ status: 200, contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: ': test relay\n\n' }));
  await page.goto('/tidewatch?view=agent&council=delegating');
  await prepareInteractiveApp(page);
  await page.getByTestId('agent-council-entry').tap();
  const stop = page.getByTestId('council-stop');
  await expect(stop).toBeVisible();
  await stop.tap();
  await expect(page.getByTestId('agent-council-room')).toHaveAttribute('data-council-state', 'cancelled');
  expectClean(errors.pageErrors, errors.consoleErrors);
  await context.close();
});

for (const theme of ['light', 'dark'] as const) {
  test(`production visual ${theme}`, async ({ page }) => {
    const { errors } = await boot(page);
    await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
    const room = await openRoom(page);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${evidence}/offline-390-${theme}.png` });
    await expect(room).toBeVisible();
    await page.goto('/tidewatch?view=agent&council=dialogue');
    await prepareInteractiveApp(page);
    const fixtureRoom = await openRoom(page);
    await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${evidence}/dialogue-390-${theme}.png` });
    await page.getByTestId('council-message-d3').scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${evidence}/dialogue-tool-390-${theme}.png` });
    await expect(fixtureRoom).toBeVisible();
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}
