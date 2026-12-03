import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const OUT = 'docs/reports/evidence/usage-mobile-nolimit';

async function openUsageTab(page: Page) {
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog', { name: '今日狀態' });
  await expect(dialog).toHaveAttribute('data-motion', 'open');
  await dialog.locator('.dt-dock-tab[aria-label="作息"]').click();
  await expect(dialog.locator('.usage-ctrl-content')).toBeVisible();
  return dialog;
}

async function readRing(page: Page) {
  return page.evaluate(() => {
    const ring = document.querySelector('.usage-ring')!;
    const label = ring.querySelector('.usage-ring-label')?.textContent ?? '';
    const value = ring.querySelector('.usage-ring-value')?.textContent ?? '';
    const caption = [...ring.querySelectorAll('.usage-ring-caption span')].map((s) => s.textContent).join(' | ');
    const aria = ring.getAttribute('aria-label') ?? '';
    const progress = ring.querySelector('.usage-ring-progress')!;
    const progDash = getComputedStyle(progress).strokeDasharray;
    const progAttr = progress.getAttribute('stroke-dasharray');
    const r = ring.getBoundingClientRect();
    return {
      label, value, caption, aria,
      w: Math.round(r.width), h: Math.round(r.height),
      hasUnbounded: ring.classList.contains('is-unbounded'),
      hasOver: ring.classList.contains('is-over'),
      progressAttr: progAttr,
    };
  });
}

async function enableDailyLimit120(page: Page) {
  const dialog = page.getByRole('dialog', { name: '今日狀態' });
  await dialog.locator('.boundary-rules-accordion .app-accordion__trigger').click();
  await expect(dialog.locator('.boundary-rules-accordion')).toHaveAttribute('data-open', 'true');
  const editBtn = dialog.getByRole('button', { name: '編輯規則' });
  await expect(editBtn).toBeVisible();
  await editBtn.scrollIntoViewIfNeeded();
  // The dialog re-anchors as the accordion grows; let it settle so the edit
  // button's hit-target is stable before the click (avoids a missed click that
  // would leave the editor unrendered, especially under WebKit).
  await page.waitForTimeout(150);
  await editBtn.click();
  const editor = page.locator('.boundary-editor');
  await expect(editor).toBeVisible();
  await editor.locator('.boundary-editor-group').nth(0).locator('.app-accordion__trigger').click();
  await expect(editor.locator('.boundary-editor-group').nth(0)).toHaveAttribute('data-open', 'true');
  await page.waitForTimeout(260);
  const dailySwitch = editor.getByRole('switch', { name: '每日上限' });
  if ((await dailySwitch.getAttribute('aria-checked')) !== 'true') await dailySwitch.click();
  const dailyInput = editor.getByRole('spinbutton', { name: '每日上限' });
  await dailyInput.fill('120');
  await editor.getByRole('button', { name: '儲存' }).click();
  await expect(editor.getByRole('status')).toContainText('生效');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
}

for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1024, 900]] as const) {
  test(`A — no-limit ring label/caption/aria at ${width}`, async ({ page }) => {
    await page.route('http://127.0.0.1:47832/events', (r) => r.fulfill({ status: 200, contentType: 'text/event-stream', body: ': x\n\n' }));
    await page.clock.install({ time: new Date(2026, 9, 16, 12, 0, 0) });
    await unlockWithDefaults(page);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await prepareInteractiveApp(page);
    const dialog = await openUsageTab(page);

    const ring = await readRing(page);
    console.log(`AFTER-NOLIMIT ${width} ${JSON.stringify(ring)}`);

    expect(ring.label).toBe('今日使用時間');
    expect(ring.caption).toBe('尚未設定上限');
    expect(ring.aria).toContain('尚未設定上限');
    expect(ring.caption).not.toMatch(/剩餘/);
    expect(ring.caption).not.toMatch(/^\/ \d/);
    expect(ring.hasUnbounded).toBe(true);
    expect(ring.hasOver).toBe(false);
    expect(ring.progressAttr).toBe('0 100');

    const episode = await dialog.locator('.boundary-episode').textContent();
    expect(episode).toContain('連續使用');
    expect(episode).toMatch(/0 分/);

    const sevenDaySummary = await dialog.locator('.usage-ctrl-accordion').nth(0).locator('.app-accordion__summary').textContent();
    expect(sevenDaySummary).toContain('今日 0 分');

    await page.screenshot({ path: `${OUT}/after-${width}-usage-nolimit.png`, fullPage: false });
  });
}

for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1024, 900]] as const) {
  test(`B — enabled ring (preserved semantics) at ${width}`, async ({ page }) => {
    await page.route('http://127.0.0.1:47832/events', (r) => r.fulfill({ status: 200, contentType: 'text/event-stream', body: ': x\n\n' }));
    await page.clock.install({ time: new Date(2026, 9, 16, 12, 0, 0) });
    await unlockWithDefaults(page);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await prepareInteractiveApp(page);
    await openUsageTab(page);
    await enableDailyLimit120(page);
    await openUsageTab(page);

    const ring = await readRing(page);
    console.log(`AFTER-ENABLED ${width} ${JSON.stringify(ring)}`);

    expect(ring.label).toBe('每日上限');
    expect(ring.caption).toContain('/');
    expect(ring.caption).toMatch(/剩餘/);
    expect(ring.aria).toContain('每日上限');
    expect(ring.hasUnbounded).toBe(false);
    expect(ring.hasOver).toBe(false);

    await page.screenshot({ path: `${OUT}/after-${width}-usage-enabled.png`, fullPage: false });
  });
}

for (const [width, height] of [[360, 800], [390, 844], [430, 932]] as const) {
  test(`C — mobile density at ${width} (ring / accordions / actions / overflow)`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.route('http://127.0.0.1:47832/events', (r) => r.fulfill({ status: 200, contentType: 'text/event-stream', body: ': x\n\n' }));
    await page.clock.install({ time: new Date(2026, 9, 16, 12, 0, 0) });
    await unlockWithDefaults(page);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await prepareInteractiveApp(page);
    const dialog = await openUsageTab(page);

    const ring = await readRing(page);
    expect(ring.w, `${width}: ring width`).toBeLessThanOrEqual(140);
    expect(ring.w, `${width}: ring width`).toBeGreaterThanOrEqual(120);
    expect(ring.h, `${width}: ring height`).toBe(ring.w);

    const disclosures = dialog.locator('.app-accordion');
    await expect(disclosures).toHaveCount(3);
    for (let i = 0; i < 3; i += 1) await expect(disclosures.nth(i)).toHaveAttribute('data-open', 'false');
    await disclosures.nth(1).locator('.app-accordion__trigger').click();
    await expect(disclosures.nth(1)).toHaveAttribute('data-open', 'true');
    await expect(disclosures.nth(0)).toHaveAttribute('data-open', 'false');
    await expect(disclosures.nth(2)).toHaveAttribute('data-open', 'false');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${width}: horizontal overflow`).toBeLessThanOrEqual(0);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await openUsageTab(page);
    await dialog.locator('.boundary-rules-accordion .app-accordion__trigger').click();
    const editBtnC = dialog.getByRole('button', { name: '編輯規則' });
    await expect(editBtnC).toBeVisible();
    await editBtnC.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    await editBtnC.click();
    const editor = page.locator('.boundary-editor');
    await expect(editor).toBeVisible();
    for (let i = 0; i < 2; i += 1) {
      await editor.locator('.boundary-editor-group').nth(i).locator('.app-accordion__trigger').click();
      await page.waitForTimeout(260);
    }
    const saveBtn = editor.getByRole('button', { name: '儲存' });
    const closeBtn = editor.getByRole('button', { name: '關閉' });
    await saveBtn.scrollIntoViewIfNeeded();
    await expect(saveBtn).toBeVisible();
    await closeBtn.scrollIntoViewIfNeeded();
    await expect(closeBtn).toBeVisible();
    const dialogBox = await dialog.boundingBox();
    expect(dialogBox!.y + dialogBox!.height, `${width}: dialog bottom within viewport`).toBeLessThanOrEqual(height + 1);

    await page.screenshot({ path: `${OUT}/after-${width}-editor-all-open.png`, fullPage: false });

    expect(errors, `${width}: runtime errors`).toEqual([]);
  });
}
