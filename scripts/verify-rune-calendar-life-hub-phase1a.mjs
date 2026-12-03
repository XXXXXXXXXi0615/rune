import { chromium, webkit } from 'playwright';
import { mkdir, rename } from 'node:fs/promises';
import path from 'node:path';

const url = 'http://127.0.0.1:5173/prototypes/rune-calendar-life-hub-phase1a/index.html';
const outputDir = path.resolve('artifacts/rune-calendar-life-hub-phase1a');
await mkdir(outputDir, { recursive: true });

const viewports = [
  { name: 'mobile-360', width: 360, height: 800 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'mobile-430', width: 430, height: 932 },
  { name: 'desktop', width: 1440, height: 900 },
];

const results = [];

for (const [engineName, browserType] of [['chromium', chromium], ['webkit', webkit]]) {
  const browser = await browserType.launch();
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(url, { waitUntil: 'networkidle' });

    const initial = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      layout: document.querySelector('#calendarShell')?.getAttribute('data-layout'),
      panelCount: document.querySelectorAll('#inspector:not(.hidden)').length,
    }));
    const expectedLayout = viewport.width >= 860 ? 'docked' : 'sheet';
    if (initial.overflow > 1) throw new Error(`${engineName}/${viewport.name}: horizontal overflow ${initial.overflow}`);
    if (initial.layout !== expectedLayout) throw new Error(`${engineName}/${viewport.name}: expected ${expectedLayout}, got ${initial.layout}`);

    await page.getByRole('button', { name: '紀念日' }).first().click();
    if (await page.locator('#inspector:not(.hidden)').count() !== 1) throw new Error(`${engineName}/${viewport.name}: expected one panel`);
    if (expectedLayout === 'sheet') {
      const semantics = await page.locator('#inspector').evaluate(node => ({ role: node.getAttribute('role'), modal: node.getAttribute('aria-modal') }));
      if (semantics.role !== 'dialog' || semantics.modal !== 'true') throw new Error(`${engineName}/${viewport.name}: sheet modal semantics missing`);
      await page.getByRole('button', { name: '關閉 Panel' }).focus();
      await page.keyboard.press('Shift+Tab');
      if (!await page.locator('#inspector').evaluate(node => node.contains(document.activeElement))) throw new Error(`${engineName}/${viewport.name}: reverse focus trap failed`);
      const lastFocused = await page.evaluate(() => document.activeElement?.classList.contains('close'));
      if (lastFocused) throw new Error(`${engineName}/${viewport.name}: reverse focus trap did not wrap to last control`);
      await page.keyboard.press('Tab');
      if (!await page.getByRole('button', { name: '關閉 Panel' }).evaluate(node => node === document.activeElement)) throw new Error(`${engineName}/${viewport.name}: forward focus trap failed`);
      const scrollContract = await page.locator('#inspector').evaluate(node => {
        const body = node.querySelector('.inspector-body');
        const rect = node.getBoundingClientRect();
        return { internal: body.scrollHeight > body.clientHeight, bottomReserve: innerHeight - rect.bottom };
      });
      if (!scrollContract.internal || scrollContract.bottomReserve < 56) throw new Error(`${engineName}/${viewport.name}: sheet scroll/dock reserve failed ${JSON.stringify(scrollContract)}`);
    } else {
      const semantics = await page.locator('#inspector').evaluate(node => ({ role: node.getAttribute('role'), modal: node.getAttribute('aria-modal') }));
      if (semantics.role || semantics.modal) throw new Error(`${engineName}/${viewport.name}: docked inspector incorrectly modal`);
    }
    await page.getByRole('button', { name: 'Rune 誕生的那一天' }).click();
    const metrics = await page.locator('.anniversary-metrics strong').allTextContents();
    if (metrics.join(',') !== '712,18') throw new Error(`${engineName}/${viewport.name}: independent anniversary metrics failed`);
    if (await page.locator('.anniversary-item[aria-current="true"] strong').textContent() !== 'Rune 誕生的那一天') throw new Error(`${engineName}/${viewport.name}: anniversary selection feedback missing`);

    const anniversaryToggle = page.locator(expectedLayout === 'sheet' ? '#mobileTabs [data-utility="anniversary"]' : '#utilityRail [data-utility="anniversary"]');
    await anniversaryToggle.click();
    await page.waitForTimeout(50);
    if (await page.locator('#inspector:not(.hidden)').count() !== 0) throw new Error(`${engineName}/${viewport.name}: repeated utility click did not close`);
    if (!await page.locator('#utilityRail [data-utility="anniversary"]').evaluate(node => node === document.activeElement)) throw new Error(`${engineName}/${viewport.name}: utility focus return failed`);
    await page.locator('#utilityRail [data-utility="anniversary"]').click();
    await page.locator(expectedLayout === 'sheet' ? '#mobileTabs [data-utility="checkin"]' : '#utilityRail [data-utility="checkin"]').click();
    await page.waitForTimeout(350);
    if (!await page.getByText('尚未報備', { exact: true }).isVisible()) throw new Error(`${engineName}/${viewport.name}: check-in summary missing`);
    if (await page.locator('[data-utility][aria-pressed="true"]').count() !== 1) throw new Error(`${engineName}/${viewport.name}: active utility state duplicated`);

    const presentation = await page.evaluate(() => {
      const visible = element => element.getClientRects().length > 0;
      const buttons = [...document.querySelectorAll('.topbar button,.calendar-controls button,.utility-rail button,#inspector button')].filter(visible);
      const minButtonHeight = Math.min(...buttons.map(button => button.getBoundingClientRect().height));
      const clippedText = [...document.querySelectorAll('h1,h2,h3,strong,time,.capsule-copy')].filter(visible).filter(node => node.scrollWidth > node.clientWidth + 1).length;
      const inspectorStyle = getComputedStyle(document.querySelector('#inspector'));
      const calendar = document.querySelector('.calendar-card').getBoundingClientRect();
      const inspector = document.querySelector('#inspector').getBoundingClientRect();
      const rail = document.querySelector('#utilityRail').getBoundingClientRect();
      return { minButtonHeight, clippedText, opacity: inspectorStyle.opacity, calendarWidth: calendar.width, inspectorWidth: inspector.width, railWidth: rail.width };
    });
    if (presentation.minButtonHeight < 43.5) throw new Error(`${engineName}/${viewport.name}: touch target ${presentation.minButtonHeight}`);
    if (presentation.clippedText) throw new Error(`${engineName}/${viewport.name}: clipped text count ${presentation.clippedText}`);
    if (presentation.opacity !== '1') throw new Error(`${engineName}/${viewport.name}: panel opacity ${presentation.opacity}`);
    if (expectedLayout === 'docked' && presentation.calendarWidth < presentation.inspectorWidth * 1.8) throw new Error(`${engineName}/${viewport.name}: inspector over-compresses calendar`);
    if (expectedLayout === 'docked' && presentation.railWidth > 72) throw new Error(`${engineName}/${viewport.name}: utility rail too dominant`);

    if (expectedLayout === 'sheet') {
      await page.locator('#sheetBackdrop').click({ position: { x: 2, y: 2 } });
      await page.waitForTimeout(50);
      if (await page.locator('#inspector:not(.hidden)').count() !== 0) throw new Error(`${engineName}/${viewport.name}: backdrop did not close sheet`);
      if (!await page.locator('#utilityRail [data-utility="anniversary"]').evaluate(node => node === document.activeElement)) throw new Error(`${engineName}/${viewport.name}: backdrop focus return failed`);
      await page.locator('#utilityRail [data-utility="checkin"]').click();
    }

    if (expectedLayout === 'sheet') {
      await page.getByRole('button', { name: '關閉 Panel' }).click();
      await page.waitForTimeout(50);
      if (!await page.locator('#utilityRail [data-utility="checkin"]').evaluate(node => node === document.activeElement)) throw new Error(`${engineName}/${viewport.name}: Close focus return failed`);
    }
    await page.getByRole('button', { name: '下一個期間' }).click();
    if (await page.locator('#monthLabel').textContent() !== '2026 · 十一月') throw new Error(`${engineName}/${viewport.name}: next month navigation failed`);
    await page.getByRole('button', { name: '上一個期間' }).click();
    await page.getByRole('button', { name: '週' }).click();
    if (await page.locator('.day').count() !== 7) throw new Error(`${engineName}/${viewport.name}: week view did not render 7 days`);
    await page.locator('.day').nth(2).focus();
    await page.keyboard.press('ArrowRight');
    const focusedIndex = await page.locator('.day').evaluateAll(nodes => nodes.indexOf(document.activeElement));
    if (focusedIndex !== 3) throw new Error(`${engineName}/${viewport.name}: arrow navigation failed`);

    if (expectedLayout === 'sheet') {
      await page.locator('#utilityRail [data-utility="anniversary"]').click();
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
      if (!await page.locator('#utilityRail [data-utility="anniversary"]').evaluate(node => node === document.activeElement)) throw new Error(`${engineName}/${viewport.name}: Escape focus return failed`);
    } else {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(50);
      if (!await page.locator('#utilityRail [data-utility="anniversary"]').evaluate(node => node === document.activeElement)) throw new Error(`${engineName}/${viewport.name}: Escape focus return failed`);
    }
    if (await page.locator('#inspector:not(.hidden)').count() !== 0) throw new Error(`${engineName}/${viewport.name}: Escape did not close panel`);
    if (errors.length) throw new Error(`${engineName}/${viewport.name}: runtime errors: ${errors.join(' | ')}`);
    const contractCount = expectedLayout === 'sheet' ? 12 : 9;
    results.push({ engine: engineName, viewport: viewport.name, tests: 9 + contractCount, passed: 9 + contractCount });
    await context.close();
  }

  const reducedContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const reducedPage = await reducedContext.newPage();
  await reducedPage.goto(url, { waitUntil: 'networkidle' });
  const duration = await reducedPage.locator('.calendar-card').evaluate(node => getComputedStyle(node).transitionDuration);
  await reducedPage.getByRole('button', { name: '紀念日' }).first().click();
  if (!['0s', '0.000001s', '1e-06s'].includes(duration)) throw new Error(`${engineName}/reduced-motion: transition still active (${duration})`);
  results.push({ engine: engineName, viewport: 'reduced-motion', tests: 1, passed: 1 });
  await reducedContext.close();

  const capsuleContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const capsulePage = await capsuleContext.newPage();
  await capsulePage.goto(url, { waitUntil: 'networkidle' });
  await capsulePage.getByRole('button', { name: '開啟 Home 狀態預覽' }).click();
  const capsuleExpectations = [
    ['A · 今日尚未報備', '今日尚未報備', '不模擬 Calendar 導航'],
    ['B · 今天是重要紀念日', '今天 · 相識紀念日', '/calendar?date=2026-10-15&view=anniversary'],
    ['C · 即將到來的紀念日', 'Rune 紀念日', '/calendar?date=2026-11-02&view=anniversary'],
    ['D · 今日已報備', '今日已報備', '不模擬 Calendar 導航'],
    ['E · 普通狀態', '月潮平穩', '不模擬 Calendar 導航'],
  ];
  for (const [buttonName, primary, destination] of capsuleExpectations) {
    await capsulePage.getByRole('button', { name: buttonName }).click();
    if (!await capsulePage.locator('#capsuleCopy').getByText(primary, { exact: false }).isVisible()) throw new Error(`${engineName}/capsule: wrong primary for ${buttonName}`);
    if (!String(await capsulePage.locator('#routeResult').textContent()).includes(destination)) throw new Error(`${engineName}/capsule: wrong destination for ${buttonName}`);
    if (await capsulePage.locator('#stateGrid button[aria-pressed="true"]').count() !== 1) throw new Error(`${engineName}/capsule: multiple primary states`);
  }
  results.push({ engine: engineName, viewport: 'home-capsule', tests: 5, passed: 5 });
  await capsuleContext.close();
  await browser.close();
}

const capture = async ({ name, width, height, theme, utility, mobile = false }) => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  if (theme === 'dark') await page.getByRole('button', { name: '切換明暗主題' }).click();
  if (utility) await page.getByRole('button', { name: utility }).first().click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(outputDir, `${name}.png`), fullPage: false });
  await context.close();
  await browser.close();
};

const captureCapsule = async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: '開啟 Home 狀態預覽' }).click();
  await page.getByRole('button', { name: 'C · 即將到來的紀念日' }).click();
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(outputDir, 'desktop-light-home-capsule-preview.png'), fullPage: true });
  await context.close();
  await browser.close();
};

await capture({ name: 'desktop-light-anniversary', width: 1440, height: 900, theme: 'light', utility: '紀念日' });
await capture({ name: 'desktop-dark-daily-status', width: 1440, height: 900, theme: 'dark', utility: '每日報備' });
await capture({ name: 'mobile-360-light-anniversary', width: 360, height: 800, theme: 'light', utility: '紀念日', mobile: true });
await capture({ name: 'mobile-360-dark-daily-status', width: 360, height: 800, theme: 'dark', utility: '每日報備', mobile: true });
await capture({ name: 'mobile-390-light-anniversary', width: 390, height: 844, theme: 'light', utility: '紀念日', mobile: true });
await capture({ name: 'mobile-390-dark-daily-status', width: 390, height: 844, theme: 'dark', utility: '每日報備', mobile: true });
await capture({ name: 'mobile-430-light-anniversary', width: 430, height: 932, theme: 'light', utility: '紀念日', mobile: true });
await capture({ name: 'mobile-430-dark-daily-status', width: 430, height: 932, theme: 'dark', utility: '每日報備', mobile: true });
await captureCapsule();

const record = async ({ name, width, height, mobile = false }) => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width, height }, recordVideo: { dir: outputDir, size: { width, height } } });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: '紀念日' }).first().click();
  await page.waitForTimeout(650);
  await page.getByRole('button', { name: 'Rune 誕生的那一天' }).click();
  await page.waitForTimeout(650);
  await page.locator(mobile ? '#mobileTabs [data-utility="checkin"]' : '#utilityRail [data-utility="checkin"]').click();
  await page.waitForTimeout(650);
  if (mobile) await page.getByRole('button', { name: '關閉 Panel' }).click();
  await page.getByRole('button', { name: '開啟 Home 狀態預覽' }).click();
  await page.getByRole('button', { name: 'B · 今天是重要紀念日' }).click();
  await page.waitForTimeout(700);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const video = page.video();
  await context.close();
  const source = await video.path();
  await rename(source, path.join(outputDir, `${name}.webm`));
  await browser.close();
};

await record({ name: 'desktop-interaction', width: 1440, height: 900 });
await record({ name: 'mobile-390-interaction', width: 390, height: 844, mobile: true });

console.log(JSON.stringify({ url, results, total: results.reduce((sum, item) => sum + item.tests, 0), passed: results.reduce((sum, item) => sum + item.passed, 0) }, null, 2));
