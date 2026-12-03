import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false },
        profile: { displayName: 'Phase 7.2' },
        memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
        chatContacts: [], providers: [], conversations: [], messages: [],
        aiPrompting: { worldBookEntries: [] },
      },
      version: 0,
    }));
  });
}

async function ready(page: Page) {
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
}

async function rapidClicks(page: Page, count: number) {
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  const box = await pet.boundingBox();
  if (!box) throw new Error('CLAWD bounding box unavailable');
  for (let i = 0; i < count; i++) {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { delay: 18 });
  }
}

test.beforeEach(async ({ page }) => { await seed(page); });

test('single click → reaction only, no palette', async ({ page }) => {
  await ready(page);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await rapidClicks(page, 1);
  await page.waitForTimeout(420);
  await expect(pet).toHaveAttribute('data-clawd-reaction', 'tap');
  const palette = page.locator('[data-companion-palette]');
  await expect(palette).not.toBeVisible();
  await page.screenshot({ path: 'artifacts/clawd-primary-click-reaction.png' });
});

test('double click → poke/annoyed, no palette', async ({ page }) => {
  await ready(page);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await page.evaluate(() => { Math.random = () => 0.75; });
  await rapidClicks(page, 2);
  await page.waitForTimeout(420);
  await expect(pet).toHaveAttribute('data-clawd-reaction', 'poke');
  const palette = page.locator('[data-companion-palette]');
  await expect(palette).not.toBeVisible();
});

test('held → no palette', async ({ page }) => {
  await ready(page);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  const box = await pet.boundingBox();
  if (!box) throw new Error('Pet bounding box unavailable');
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.waitForTimeout(570);
  await expect(pet).toHaveAttribute('data-clawd-interaction', 'held');
  const palette = page.locator('[data-companion-palette]');
  await expect(palette).not.toBeVisible();
  await page.mouse.up();
});

test('drag → no palette', async ({ page }) => {
  await ready(page);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  const box = await pet.boundingBox();
  if (!box) throw new Error('Pet bounding box unavailable');
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 50, box.y + 50, { steps: 3 });
  await expect(pet).toHaveAttribute('data-clawd-interaction', 'dragging');
  const palette = page.locator('[data-companion-palette]');
  await expect(palette).not.toBeVisible();
  await page.mouse.up();
});

test('right click → compact palette opens', async ({ page }) => {
  await ready(page);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await pet.click({ button: 'right' });
  const palette = page.locator('[data-companion-palette]');
  await expect(palette).toBeVisible();
  await expect(palette).toHaveAttribute('data-clawd-palette', 'production');
  await expect(palette.getByRole('menuitemradio')).toHaveCount(6);
  await page.screenshot({ path: 'artifacts/clawd-quick-palette-desktop.png' });
});

test('right click toggles and outside click / Escape close', async ({ page }) => {
  await ready(page);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  const palette = page.locator('[data-companion-palette]');
  await pet.click({ button: 'right' });
  await expect(palette).toBeVisible();
  await pet.click({ button: 'right' });
  await expect(palette).not.toBeVisible();
  await pet.click({ button: 'right' });
  await page.keyboard.press('Escape');
  await expect(palette).not.toBeVisible();
  await pet.click({ button: 'right' });
  await page.locator('main').click({ position: { x: 4, y: 4 } });
  await expect(palette).not.toBeVisible();
});

test('palette is reaction-only; presentation controls remain in Settings', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: '月潮陪伴寵物' }).click({ button: 'right' });
  const palette = page.locator('[data-companion-palette]');
  await expect(palette).not.toContainText('氣泡');
  await expect(palette).not.toContainText('固定位置');
  await expect(palette).not.toContainText('回到預設位置');
  await expect(palette).not.toContainText('暫時隱藏');
  await page.goto('/settings/companion');
  const settings = page.getByTestId('companion-pet-settings-view');
  await expect(settings.getByText('氣泡顯示', { exact: true })).toBeVisible();
  await expect(settings.getByRole('button', { name: /固定目前位置/ })).toBeVisible();
  await expect(settings.getByRole('button', { name: '回到預設位置' })).toBeVisible();
  await expect(settings.getByRole('button', { name: '暫時隱藏桌寵' })).toBeVisible();
});

test('palette clamps beside CLAWD at all four viewport edges', async ({ page }) => {
  await ready(page);
  const positions = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }];
  for (const position of positions) {
    await page.evaluate(async (next) => {
      const mod = await import('/src/store/useCompanionPetStore.ts');
      mod.useCompanionPetStore.getState().setPosition('desktop', next);
    }, position);
    const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
    await expect.poll(async () => (await pet.boundingBox())?.x).toBeDefined();
    await pet.click({ button: 'right' });
    const box = await page.locator('[data-companion-palette]').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(11);
    expect(box!.y).toBeGreaterThanOrEqual(11);
    expect(box!.x + box!.width).toBeLessThanOrEqual(1440 - 11);
    expect(box!.y + box!.height).toBeLessThanOrEqual(900 - 11);
    await page.keyboard.press('Escape');
  }
});

test('palette uses production CLAWD assets only', async ({ page }) => {
  await ready(page);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await pet.click({ button: 'right' });
  const palette = page.locator('[data-companion-palette]');
  await expect(palette).toBeVisible();
  const images = palette.locator('img[data-companion-rendered-asset]');
  const count = await images.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const src = await images.nth(i).getAttribute('src');
    expect(src).toContain('/vendor/clawd-pet/pets/');
    expect(src).not.toContain('/assets/checkin-pet/');
    expect(src).not.toContain('.gif');
  }
});

test('unsupported legacy actions absent from palette', async ({ page }) => {
  await ready(page);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await pet.click({ button: 'right' });
  const palette = page.locator('[data-companion-palette]');
  await expect(palette).toBeVisible();
  const labels = palette.locator('small');
  const texts = await labels.allTextContents();
  expect(texts).not.toContain('向左跑');
  expect(texts).not.toContain('向右跑');
  expect(texts).not.toContain('向左看');
  expect(texts).not.toContain('向右看');
  expect(texts).not.toContain('跑步');
  expect(texts).not.toContain('等待');
});

test('select happy → temporary CLAWD happy preview', async ({ page }) => {
  await ready(page);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await pet.click({ button: 'right' });
  const palette = page.locator('[data-companion-palette]');
  await expect(palette).toBeVisible();
  await palette.getByRole('menuitemradio', { name: '開心，暫時預覽', exact: true }).click();
  await expect(palette).not.toBeVisible();
  await page.waitForTimeout(200);
  await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-clawd-manual-preview', 'attention');
  await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-clawd-asset-id', 'attention');
  await page.screenshot({ path: 'artifacts/clawd-manual-happy.png' });
});

test('manual reaction ends → runtime restored', async ({ page }) => {
  await ready(page);
  await page.evaluate(async () => {
    const mod = await import('/src/features/agentActivity/agentActivityState.ts');
    mod.emitAgentActivity({ type: 'request_started', requestId: 'r1', at: 1 } as never);
    mod.emitAgentActivity({ type: 'tool_call_started', requestId: 'r1', toolId: 't', at: 2 } as never);
  });
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-clawd-runtime-state', 'working');
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await pet.click({ button: 'right' });
  const palette = page.locator('[data-companion-palette]');
  await expect(palette).toBeVisible();
  const runtimeAsset = await host.getAttribute('data-clawd-asset-id');
  await palette.getByRole('menuitemradio', { name: '開心，暫時預覽', exact: true }).click();
  await page.waitForTimeout(200);
  await expect(host).toHaveAttribute('data-clawd-manual-preview', 'attention');
  await page.waitForTimeout(2700);
  await expect(host).not.toHaveAttribute('data-clawd-manual-preview', /.+/);
  await expect(host).toHaveAttribute('data-clawd-asset-id', runtimeAsset ?? 'working-typing');
  await page.screenshot({ path: 'artifacts/clawd-runtime-restore.png' });
});

test('no pink pet in rendered asset', async ({ page }) => {
  await ready(page);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  const img = pet.locator('img');
  const src = await img.getAttribute('src');
  expect(src).toContain('/vendor/clawd-pet/pets/');
  expect(src).not.toContain('/assets/checkin-pet/');
  expect(src).not.toContain('.gif');
  await page.screenshot({ path: 'artifacts/clawd-no-legacy-pink.png' });
});

test('Mobile: tap → reaction, no accidental palette', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await pet.click();
  await page.waitForTimeout(420);
  await expect(pet).toHaveAttribute('data-clawd-reaction', 'tap');
  const palette = page.locator('[data-companion-palette]');
  await expect(palette).not.toBeVisible();
  await page.screenshot({ path: 'artifacts/clawd-mobile-tap.png' });
});

test('Mobile: long press → held, no palette', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  const box = await pet.boundingBox();
  if (!box) throw new Error('Pet bounding box unavailable');
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.waitForTimeout(570);
  await expect(pet).toHaveAttribute('data-clawd-interaction', 'held');
  const palette = page.locator('[data-companion-palette]');
  await expect(palette).not.toBeVisible();
  await page.mouse.up();
});

test('Mobile: compact 3-column palette stays above dock without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  await page.getByRole('button', { name: '月潮陪伴寵物' }).click({ button: 'right' });
  const palette = page.locator('[data-companion-palette]');
  const box = await palette.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(11);
  expect(box!.x + box!.width).toBeLessThanOrEqual(379);
  expect(box!.y + box!.height).toBeLessThanOrEqual(756);
  const columns = await palette.evaluate((node) => getComputedStyle(node.querySelector('.companion-expression-grid')!).gridTemplateColumns.split(' ').length);
  expect(columns).toBe(3);
  await page.screenshot({ path: 'artifacts/clawd-quick-palette-mobile-390.png' });
});

test('single global host and quick palette runtime remain error-free', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    (window as Window & { __clawdUnhandled?: string[] }).__clawdUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as Window & { __clawdUnhandled: string[] }).__clawdUnhandled.push(String(event.reason));
    });
  });
  await ready(page);
  await expect(page.getByTestId('companion-pet-host')).toHaveCount(1);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await pet.click({ button: 'right' });
  await page.locator('[data-companion-palette]').getByRole('menuitemradio', { name: '開心，暫時預覽', exact: true }).click();
  await page.waitForTimeout(150);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(await page.evaluate(() => (window as Window & { __clawdUnhandled?: string[] }).__clawdUnhandled ?? [])).toEqual([]);
});
