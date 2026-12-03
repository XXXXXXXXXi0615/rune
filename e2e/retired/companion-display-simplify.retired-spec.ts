import { clickCompanion, companionHitPoint } from './helpers/companion';
import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'e2e/screenshots';

async function boot(page: Page, route: string, width = 1440, height = 900) {
  await page.route('**/*', (r) => { const u = r.request().url(); if (u.includes('fonts.g')) return r.abort(); return r.continue(); });
  await unlockWithDefaults(page);
  await page.setViewportSize({ width, height });
  await page.goto(route, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await expect(page.getByTestId('companion-pet-host')).toBeVisible();
  await page.waitForTimeout(300);
}

const posX = (page: Page) => page.getByTestId('companion-pet-host').getAttribute('data-companion-position-x');
const posY = (page: Page) => page.getByTestId('companion-pet-host').getAttribute('data-companion-position-y');

test.describe('COMPANION Display Simplification', () => {
  test('Settings 恢復桌寵入口；detail route 使用 canonical store 並 suppress Host', async ({ page }) => {
    await unlockWithDefaults(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/settings', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    const row = page.getByRole('button', { name: /桌寵.*管理顯示、大小與位置/ });
    await expect(row).toBeVisible();
    await row.click();
    await expect(page).toHaveURL(/\/settings\/companion$/);
    await expect(page.getByTestId('companion-display-settings')).toBeVisible();
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);

    await page.getByRole('switch', { name: '顯示桌寵' }).click();
    await expect(page.getByRole('switch', { name: '顯示桌寵' })).toHaveAttribute('aria-checked', 'false');
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.getByRole('switch', { name: '顯示桌寵' })).toHaveAttribute('aria-checked', 'false');
    await page.getByRole('switch', { name: '顯示桌寵' }).click();
    await expect(page.getByRole('switch', { name: '顯示桌寵' })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('slider', { name: '桌寵大小' }).fill('1.15');
    await expect(page.getByTestId('companion-display-settings').locator('output')).toHaveText('115%');
    await page.getByRole('button', { name: '重設位置' }).click();
    await expect(page.locator('.companion-display-settings__status')).toHaveText('位置已重設');

    await page.goto('/settings/companion', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page).toHaveURL(/\/settings\/companion$/);
    await expect(page.getByTestId('companion-display-settings')).toBeVisible();
  });

  test('Host 顯示 canonical GIF 資產；無自主移動（無 pointer 輸入位置不變）', async ({ page }) => {
    await boot(page, '/');
    const asset = await page.getByTestId('companion-pet-host').getAttribute('data-companion-rendered-asset');
    expect(asset).toContain('clawd');
    const imgSrc = await page.locator('[data-testid="companion-pet-host"] img').first().getAttribute('src');
    expect(imgSrc).toContain('.gif');
    const renderedPet = page.locator('.companion-pet');
    const gifFrameA = await renderedPet.screenshot();
    await page.waitForTimeout(700);
    const gifFrameB = await renderedPet.screenshot();
    expect(gifFrameA.equals(gifFrameB), 'canonical GIF 應持續播放，而非被轉成靜態預覽').toBe(false);
    const [x1, y1] = [await posX(page), await posY(page)];
    await page.waitForTimeout(1600);
    expect(await posX(page)).toBe(x1);
    expect(await posY(page)).toBe(y1);
  });

  test('drag：位置路由隔離；reload 恢復；route B 不受污染', async ({ page }) => {
    await boot(page, '/');
    const host = page.locator('.companion-pet');
    const box = await host.boundingBox();
    const startX = box!.x + box!.width / 2;
    const startY = box!.y + box!.height / 2;
    // Dispatched pointer sequence: identical across engines (WebKit's mouse
    // pipeline does not reliably deliver captured pointermove here).
    await page.evaluate(({ x, y }) => {
      const pet = document.querySelector('.companion-pet')!;
      const fire = (type: string, cx: number, cy: number) => pet.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, button: 0, clientX: cx, clientY: cy, isPrimary: true }));
      fire('pointerdown', x, y);
      for (let step = 1; step <= 8; step++) {
        fire('pointermove', x + ((1150 - x) * step) / 8, y + ((620 - y) * step) / 8);
      }
      fire('pointerup', 1150, 620);
    }, { x: startX, y: startY });
    await page.waitForTimeout(400);
    const homeX = await posX(page);
    const homeY = await posY(page);
    expect(Number(homeX)).toBeGreaterThan(0);
    await boot(page, '/chat');
    const chatX = await posX(page);
    const chatY = await posY(page);
    expect(`${chatX},${chatY}`).not.toBe(`${homeX},${homeY}`);
    await page.goto('/');
    const homeHost = page.getByTestId('companion-pet-host');
    await expect(homeHost).toBeVisible();
    await expect(homeHost).toHaveAttribute('data-companion-position-x', homeX!);
    await expect(homeHost).toHaveAttribute('data-companion-position-y', homeY!);
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(homeHost).toHaveAttribute('data-companion-position-x', homeX!);
    await expect(homeHost).toHaveAttribute('data-companion-position-y', homeY!);
  });

  test('compact menu：大小/鎖定/隱藏此頁/重設；鎖定後 pointer-events none', async ({ page }) => {
    await boot(page, '/');
    await page.waitForTimeout(700);
    await clickCompanion(page);
    const menu = page.getByTestId('companion-menu');
    await expect(menu).toBeVisible();
    const menuBox = await menu.boundingBox();
    expect(menuBox!.width).toBeGreaterThanOrEqual(280);
    expect(menuBox!.width).toBeLessThanOrEqual(320);
    await expect(page.getByTestId('companion-asset-picker')).toHaveCount(0);
    const thumbnailBox = await menu.locator('.companion-menu__thumbnail').boundingBox();
    expect(thumbnailBox!.width).toBeLessThanOrEqual(48);
    expect(thumbnailBox!.height).toBeLessThanOrEqual(48);
    await expect(menu.getByText('隱藏此頁')).toBeVisible();
    await expect(menu.getByText('重設此頁位置')).toBeVisible();
    const slider = menu.getByRole('slider', { name: '此頁桌寵大小' });
    await slider.evaluate((node) => {
      const input = node as HTMLInputElement;
      input.value = '1.10';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect(menu.locator('output')).toHaveText('110%');
    await menu.getByRole('button', { name: '更換形象' }).click();
    const picker = page.getByTestId('companion-asset-picker');
    await expect(picker).toBeVisible();
    expect(await picker.locator('.companion-menu__visuals').evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(' ').length)).toBe(3);
    const previewBoxes = await picker.locator('.companion-menu__preview').evaluateAll((nodes) => nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return { width: rect.width, height: rect.height, overflow: getComputedStyle(node).overflow };
    }));
    expect(previewBoxes.length).toBeGreaterThan(0);
    expect(previewBoxes.every((box) => Math.abs(box.width - box.height) < 1 && box.overflow === 'hidden')).toBe(true);
    await menu.getByRole('button', { name: '返回顯示控制' }).click();
    await menu.getByRole('button', { name: '關閉' }).click();
    const handle = page.getByTestId('companion-resize-handle');
    const beforeResize = await page.locator('.companion-pet').boundingBox();
    const handleBox = await handle.boundingBox();
    await handle.evaluate((node, point) => {
      const pointerId = 44;
      node.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId, button: 0, clientX: point.x, clientY: point.y }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId, button: 0, clientX: point.x + 28, clientY: point.y + 28 }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId, button: 0, clientX: point.x + 28, clientY: point.y + 28 }));
    }, { x: handleBox!.x + handleBox!.width / 2, y: handleBox!.y + handleBox!.height / 2 });
    const afterResize = await page.locator('.companion-pet').boundingBox();
    expect(afterResize!.width).toBeGreaterThan(beforeResize!.width);
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.getByTestId('companion-pet-host')).toBeVisible();
    const afterReload = await page.locator('.companion-pet').boundingBox();
    expect(Math.abs(afterReload!.width - afterResize!.width)).toBeLessThan(1);
    await clickCompanion(page);
    await expect(menu).toBeVisible();
    await menu.getByTestId('companion-lock-toggle').click();
    await page.waitForTimeout(400);
    if (process.env.CS_DEBUG) console.log('LOCK-DUMP:', await page.evaluate(() => ({ locked: document.querySelector('[data-testid="companion-pet-host"]')?.getAttribute('data-companion-locked'), menuOpen: Boolean(document.querySelector('[data-testid="companion-menu"]')), toggleText: document.querySelector('[data-testid="companion-lock-toggle"]')?.textContent })));
    const pet = page.locator('.companion-pet');
    await expect(pet).toHaveClass(/is-locked/);
    expect(await pet.evaluate((node) => getComputedStyle(node).pointerEvents)).toBe('none');
    await expect(page.getByTestId('companion-resize-handle')).toHaveCount(0);
    await menu.getByRole('button', { name: '關閉' }).click();
    const lockedBox = await pet.boundingBox();
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('.companion-pet') === null, { x: lockedBox!.x + lockedBox!.width / 2, y: lockedBox!.y + lockedBox!.height / 2 })).toBe(true);
    await expect(page.locator('.companion-pet__grip')).toHaveCount(0);
    // Locked stays decorative. Settings is the reliable recovery path.
    await page.goto('/settings/companion', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
    const lockSwitch = page.getByRole('switch', { name: '鎖定位置' });
    await expect(lockSwitch).toHaveAttribute('aria-checked', 'true');
    await lockSwitch.click();
    await expect(lockSwitch).toHaveAttribute('aria-checked', 'false');
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(pet).not.toHaveClass(/is-locked/);
    await expect(page.getByTestId('companion-resize-handle')).toBeVisible();
    await clickCompanion(page);
    await expect(menu).toBeVisible();
    // Hide the current route from the recovered compact menu.
    await menu.getByTestId('companion-hide-route').click();
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
    await boot(page, '/chat');
    await expect(page.getByTestId('companion-pet-host')).toBeVisible();
  });

  test('Settings/modal/dialog/sheet suppress；Home 恢復；Chat landing 不覆蓋 actions', async ({ page }) => {
    await boot(page, '/');
    const host = page.getByTestId('companion-pet-host');
    await expect(host).toBeVisible();

    for (const surface of ['dialog', 'sheet', 'modal'] as const) {
      await page.evaluate((kind) => {
        const probe = document.createElement('section');
        probe.id = 'companion-suppression-probe';
        if (kind === 'dialog') {
          probe.setAttribute('role', 'dialog');
          probe.setAttribute('aria-modal', 'true');
        } else if (kind === 'sheet') {
          probe.dataset.mobileOverlayLayer = 'sheet';
        } else {
          probe.className = 'modal-overlay active';
        }
        Object.assign(probe.style, { position: 'fixed', inset: '20px', display: 'block' });
        document.body.append(probe);
      }, surface);
      await expect(host).toHaveCount(0);
      await page.locator('#companion-suppression-probe').evaluate((node) => node.remove());
      await expect(host).toBeVisible();
    }

    await page.goto('/settings', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(host).toHaveCount(0);

    await page.goto('/chat', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(host).toBeVisible();
    const petBox = await page.locator('.companion-pet').boundingBox();
    const actionBoxes = await page.locator('button:visible').evaluateAll((buttons) => buttons
      .filter((button) => /選擇現有夥伴|建立新夥伴|新增專案|未分類|聊天/.test(button.textContent || ''))
      .map((button) => {
        const rect = button.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      }));
    const overlaps = actionBoxes.some((box) => petBox!.x < box.right && petBox!.x + petBox!.width > box.left && petBox!.y < box.bottom && petBox!.y + petBox!.height > box.top);
    expect(overlaps).toBe(false);
  });

  test('logos spritesheet：header 與 picker preview 均被固定裁切，不得污染 controls', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error' && !/ERR_(FAILED|CONNECTION_CLOSED|RESET|REFUSED)/.test(message.text())) errors.push(message.text()); });
    await boot(page, '/');
    await clickCompanion(page);
    const menu = page.getByTestId('companion-menu');
    await menu.getByRole('button', { name: '更換形象' }).click();
    await menu.getByRole('radio', { name: 'logos', exact: true }).click();
    const preview = menu.getByRole('radio', { name: '向右移動', exact: true }).locator('.companion-menu__preview');
    await expect(preview.locator('.companion-sprite')).toHaveCSS('overflow', 'hidden');
    const previewBox = await preview.boundingBox();
    expect(Math.abs(previewBox!.width - previewBox!.height)).toBeLessThan(1);
    await menu.getByRole('radio', { name: '向右移動', exact: true }).click();
    await clickCompanion(page);
    const thumbnail = menu.locator('.companion-menu__thumbnail');
    const sprite = thumbnail.locator('.companion-sprite');
    await expect(sprite).toHaveCSS('overflow', 'hidden');
    await expect(sprite).toHaveCSS('position', 'relative');
    const [thumbnailBox, spriteBox, controlBox] = await Promise.all([
      thumbnail.boundingBox(),
      sprite.boundingBox(),
      menu.locator('.companion-menu__controls').boundingBox(),
    ]);
    expect(thumbnailBox!.width).toBeLessThanOrEqual(48);
    expect(spriteBox!.width).toBeLessThanOrEqual(40);
    expect(spriteBox!.height).toBeLessThanOrEqual(40);
    expect(spriteBox!.y + spriteBox!.height).toBeLessThanOrEqual(controlBox!.y);
    await page.screenshot({ path: `${EVIDENCE}/companion-logos-sprite-closure.png`, fullPage: false });
    expect(errors).toEqual([]);
  });

  test('responsive 390/430/1440 light/dark：無溢出、無 runtime 錯誤', async ({ page }) => {
    const errors: string[] = [];
    await page.addInitScript(() => {
      (window as Window & { __companionUnhandled?: string[] }).__companionUnhandled = [];
      window.addEventListener('unhandledrejection', (event) => {
        (window as Window & { __companionUnhandled?: string[] }).__companionUnhandled?.push(String(event.reason));
      });
    });
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error' && !/ERR_(FAILED|CONNECTION_CLOSED|RESET|REFUSED)/.test(message.text())) errors.push(message.text()); });
    for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 900 }, { width: 1440, height: 900 }]) {
      await boot(page, '/', viewport.width, viewport.height);
      const pet = page.locator('.companion-pet');
      if (viewport.width < 768) {
        // Long-press on the painted character (the region that owns pointer input).
        const hit = await companionHitPoint(page);
        await pet.dispatchEvent('pointerdown', { pointerId: 31, button: 0, clientX: hit.x, clientY: hit.y });
        await page.waitForTimeout(600);
        await pet.dispatchEvent('pointerup', { pointerId: 31, button: 0, clientX: hit.x, clientY: hit.y });
      } else {
        await clickCompanion(page);
      }
      const menu = page.getByTestId('companion-menu');
      await expect(menu).toBeVisible();
      const quickBox = await menu.boundingBox();
      if (viewport.width < 768) expect(quickBox!.height).toBeLessThanOrEqual(viewport.height * .46 + 1);
      else expect(quickBox!.width).toBeLessThanOrEqual(320);
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
        await page.screenshot({ path: `${EVIDENCE}/companion-controls-${viewport.width}-${theme}.png`, fullPage: false });
      }
      await menu.getByRole('button', { name: '更換形象' }).click();
      const columns = await menu.locator('.companion-menu__visuals').evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(' ').length);
      expect(columns, `${viewport.width} asset columns`).toBe(viewport.width < 768 ? 2 : 3);
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${viewport.width} ${theme}`).toBe(0);
        await page.screenshot({ path: `${EVIDENCE}/companion-picker-${viewport.width}-${theme}.png`, fullPage: false });
      }
      await menu.getByRole('button', { name: '關閉' }).click();
    }
    expect(await page.evaluate(() => (window as Window & { __companionUnhandled?: string[] }).__companionUnhandled)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
