import { expect, test, type Locator, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

type Box = { x: number; y: number; width: number; height: number };
const intersectionArea = (a: Box, b: Box) => {
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return width * height;
};

async function prepare(page: Page, width: number, height: number) {
  const runtime = { consoleErrors: [] as string[], pageErrors: [] as string[] };
  page.on('console', (message) => { if (message.type() === 'error') runtime.consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => runtime.pageErrors.push(error.message));
  await page.addInitScript(() => {
    (window as typeof window & { __clawdUnhandled: string[] }).__clawdUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as typeof window & { __clawdUnhandled: string[] }).__clawdUnhandled.push(String(event.reason));
    });
  });
  await unlockWithDefaults(page);
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await prepareInteractiveApp(page);
  return runtime;
}

async function dragPetOnto(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await expect(target).toBeVisible();
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  const [petBox, targetBox] = await Promise.all([pet.boundingBox(), target.boundingBox()]);
  expect(petBox).not.toBeNull(); expect(targetBox).not.toBeNull();
  await page.mouse.move(petBox!.x + petBox!.width / 2, petBox!.y + petBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(targetBox!.x + targetBox!.width / 2, targetBox!.y + targetBox!.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => {
    const [nextPet, nextTarget] = await Promise.all([pet.boundingBox(), target.boundingBox()]);
    return nextPet && nextTarget ? intersectionArea(nextPet, nextTarget) : -1;
  }).toBe(0);
}

test('390px primary interactions own precise CLAWD safe regions', async ({ page }) => {
  const runtime = await prepare(page, 390, 844);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-breakpoint', 'mobile');
  await expect(pet).toBeVisible();

  const checkIn = page.getByRole('button', { name: '留下今日潮印', exact: true });
  await expect(checkIn).toHaveAttribute('data-pet-safe-region', 'interactive');
  await dragPetOnto(page, checkIn);
  await page.screenshot({ path: 'e2e/screenshots/clawd-mobile-safe-region-checkin.png', fullPage: true });

  const mainQuest = page.locator('[data-home-widget-id="home-today-task"]');
  await expect(mainQuest).toHaveAttribute('data-pet-safe-region', 'interactive');
  await dragPetOnto(page, mainQuest);

  await page.getByRole('button', { name: '編輯首頁' }).click();
  await page.getByRole('button', { name: '新增小組件' }).click();
  const gallery = page.getByRole('dialog', { name: '新增小組件' });
  const hydrationItem = gallery.locator('.hwg-gallery-item').filter({ hasText: '今日飲水' });
  await hydrationItem.getByRole('button', { name: '＋ 加入桌面' }).click();
  await gallery.getByRole('button', { name: '關閉' }).click();
  await page.getByRole('button', { name: '完成' }).click();

  const hydration = page.locator('[data-home-widget-id="home-hydration"]');
  await hydration.scrollIntoViewIfNeeded();
  const hydrationAction = hydration.locator('[data-pet-safe-region="interactive"]').first();
  await dragPetOnto(page, hydrationAction);

  const dock = page.locator('.mobile-tab-bar');
  await dragPetOnto(page, dock);

  await page.getByRole('button', { name: '編輯首頁' }).click();
  const editControls = page.locator('.hwg-toolbar-v3[data-pet-safe-region="interactive"]');
  await dragPetOnto(page, editControls);
  await page.getByRole('button', { name: '完成' }).click();

  await expect(pet).toBeVisible();
  const petBox = await pet.boundingBox();
  expect(petBox).not.toBeNull();
  expect(petBox!.x).toBeGreaterThanOrEqual(0);
  expect(petBox!.y).toBeGreaterThanOrEqual(0);
  await page.screenshot({ path: 'e2e/screenshots/clawd-mobile-safe-region-home.png', fullPage: true });

  expect(runtime.consoleErrors).toEqual([]);
  expect(runtime.pageErrors).toEqual([]);
  expect(await page.evaluate(() => (window as typeof window & { __clawdUnhandled: string[] }).__clawdUnhandled)).toEqual([]);
});

test('desktop keeps a legal movable CLAWD area without broad workspace exclusion', async ({ page }) => {
  const runtime = await prepare(page, 1440, 900);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await expect(pet).toBeVisible();
  await dragPetOnto(page, page.locator('[data-home-widget-id="home-today-task"]'));
  await expect(pet).toBeVisible();
  expect(runtime.consoleErrors).toEqual([]);
  expect(runtime.pageErrors).toEqual([]);
  expect(await page.evaluate(() => (window as typeof window & { __clawdUnhandled: string[] }).__clawdUnhandled)).toEqual([]);
});
