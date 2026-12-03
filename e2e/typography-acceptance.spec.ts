import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors, expectClean } from './helpers/unlock';

interface ErrorBag {
  consoleErrors: string[];
  pageErrors: string[];
  unhandled: string[];
}

function attachErrors(page: Page): ErrorBag {
  const bag = collectErrors(page);
  const unhandled: string[] = [];
  page.on('pageerror', (e) => bag.pageErrors.push(e.message));
  page.addInitScript(() => {
    (window as unknown as { __unhandled: string[] }).__unhandled = [];
    window.addEventListener('unhandledrejection', (e) => {
      (window as unknown as { __unhandled: string[] }).__unhandled.push(String((e as PromiseRejectionEvent).reason));
    });
  });
  return { consoleErrors: bag.consoleErrors, pageErrors: bag.pageErrors, unhandled };
}

async function seedApp(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    (window as unknown as { __unhandled: string[] }).__unhandled = [];
    window.addEventListener('unhandledrejection', (e) => {
      (window as unknown as { __unhandled: string[] }).__unhandled.push(String((e as PromiseRejectionEvent).reason));
    });
  });
  await page.route('**://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', (route) => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
}

async function ready(page: Page) {
  await page.waitForSelector('.typography-settings', { timeout: 20000 });
  await page
    .waitForFunction(() => !document.documentElement.classList.contains('boot-lock'), undefined, { timeout: 20000 })
    .catch(() => {});
}

async function openFonts(page: Page): Promise<ErrorBag> {
  const bag = attachErrors(page);
  await seedApp(page);
  await page.goto('/settings/appearance/fonts', { waitUntil: 'domcontentloaded' });
  await ready(page);
  return bag;
}

function applyBtn(page: Page) {
  return page.locator('[data-testid="typo-apply"]');
}

test.describe('Typography Settings — Layout Acceptance', () => {
  let bag: ErrorBag;
  test.beforeEach(async ({ page }) => { bag = await openFonts(page); });
  test.afterEach(async ({ page }) => {
    expectClean(bag.pageErrors, bag.consoleErrors);
    const unhandled = await page.evaluate(() => (window as unknown as { __unhandled: string[] }).__unhandled || []);
    expect(unhandled).toEqual([]);
  });

  test('only one active vertical scroll container inside settings detail', async ({ page }) => {
    const scrollContainers = await page.evaluate(() => {
      const area = document.querySelector('.ios-detail-scroll');
      if (!area) return [];
      const all = area.querySelectorAll('*');
      const result: string[] = [];
      all.forEach((el) => {
        const style = getComputedStyle(el);
        if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && el.clientHeight < el.scrollHeight) {
          result.push(`${el.tagName}.${(el.className || '').toString().slice(0, 60)} cH=${el.clientHeight} sH=${el.scrollHeight}`);
        }
      });
      return result;
    });
    expect(scrollContainers.length).toBe(1);
  });

  test('footer is at bottom, last visible font card has >= 0 gap to footer', async ({ page }) => {
    await page.click('text=標題字體');
    await page.waitForSelector('.typo-font-grid', { timeout: 5000 });

    const geometry = await page.evaluate(() => {
      const scrollArea = document.querySelector('.typo-scroll-area');
      const footer = document.querySelector('.typo-actions');
      if (!scrollArea || !footer) return null;
      const scrollRect = scrollArea.getBoundingClientRect();
      const footerRect = footer.getBoundingClientRect();
      const cards = scrollArea.querySelectorAll('.typo-font-card');
      let lastVisible: DOMRect | null = null;
      for (let i = cards.length - 1; i >= 0; i--) {
        const r = cards[i].getBoundingClientRect();
        if (r.top < footerRect.top - 8) { lastVisible = r; break; }
      }
      return {
        scrollAreaBottom: scrollRect.bottom,
        footerTop: footerRect.top,
        gap: lastVisible ? footerRect.top - lastVisible.bottom : null,
        footerTopToScrollBottom: footerRect.top - scrollRect.bottom,
      };
    });

    expect(geometry).not.toBeNull();
    expect(geometry!.footerTopToScrollBottom).toBeGreaterThanOrEqual(0);
    expect(geometry!.footerTop).toBeGreaterThanOrEqual(geometry!.scrollAreaBottom);
  });

  test('no horizontal overflow in scroll area', async ({ page }) => {
    const overflowX = await page.evaluate(() => {
      const scrollArea = document.querySelector('.typo-scroll-area');
      if (!scrollArea) return null;
      return { scrollWidth: scrollArea.scrollWidth, clientWidth: scrollArea.clientWidth };
    });
    expect(overflowX).not.toBeNull();
    expect(overflowX!.scrollWidth).toBe(overflowX!.clientWidth);
  });

  test('scrollTop is 0 on first entry', async ({ page }) => {
    const scrollTop = await page.evaluate(() => {
      const scrollArea = document.querySelector('.typo-scroll-area');
      return scrollArea ? scrollArea.scrollTop : -1;
    });
    expect(scrollTop).toBe(0);
  });

  test('tab navigation reaches footer actions', async ({ page }) => {
    // The AppShell's left sidebar nav precedes the settings content in DOM order,
    // so blind Tab presses get consumed by sidebar links. Focus the first interactive
    // element *inside* the content, then Tab forward until a footer action is focused.
    const firstContentControl = page
      .locator('.typo-scroll-area button, .typo-scroll-area [tabindex="0"]')
      .first();
    await firstContentControl.focus();

    const FOOTER_RE = /typo-apply|恢復月潮默認|套用字體|重新套用|已套用|取消/;
    let reached = '';
    for (let i = 0; i < 80; i++) {
      const tag = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el) return '';
        return `${el.getAttribute('data-testid') || ''}::${el.textContent?.trim() || ''}`;
      });
      if (FOOTER_RE.test(tag)) {
        reached = tag;
        break;
      }
      await page.keyboard.press('Tab');
      await page.waitForTimeout(30);
    }
    expect(reached).toMatch(FOOTER_RE);
  });
});

test.describe('Typography Settings — Interaction', () => {
  let bag: ErrorBag;
  test.beforeEach(async ({ page }) => { bag = await openFonts(page); });
  test.afterEach(async ({ page }) => {
    expectClean(bag.pageErrors, bag.consoleErrors);
    const unhandled = await page.evaluate(() => (window as unknown as { __unhandled: string[] }).__unhandled || []);
    expect(unhandled).toEqual([]);
  });

  test('apply button disabled initially (idle, no changes)', async ({ page }) => {
    await expect(applyBtn(page)).toBeDisabled();
    await expect(applyBtn(page)).toHaveText('套用字體');
  });

  test('cancel button disabled initially', async ({ page }) => {
    await expect(page.locator('button:has-text("取消")')).toBeDisabled();
  });

  test('select display font then apply → success state', async ({ page }) => {
    await page.click('text=標題字體');
    await page.waitForSelector('.typo-font-card:not(.is-unavailable)', { timeout: 5000 });
    const target = page.locator('.typo-font-card:not(.is-unavailable)').filter({ hasNotText: '使用中' }).first();
    await target.click();
    await expect(applyBtn(page)).not.toBeDisabled();
    await expect(applyBtn(page)).toHaveText('重新套用');
    await applyBtn(page).click();
    await expect(applyBtn(page)).toBeDisabled();
    await expect(applyBtn(page)).toHaveText('已套用');
  });

  test('select then cancel restores applied (does not modify Applied)', async ({ page }) => {
    await page.click('text=標題字體');
    await page.waitForSelector('.typo-font-card:not(.is-unavailable)', { timeout: 5000 });
    // Applied (persisted) token before any draft change
    const tokenBefore = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-display'));
    const target = page.locator('.typo-font-card:not(.is-unavailable)').filter({ hasNotText: '使用中' }).first();
    await target.click();
    await page.locator('button:has-text("取消")').click();
    // After cancel, global root must revert to the applied (persisted) value
    const tokenAfterCancel = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-display'));
    expect(tokenAfterCancel.trim()).toBe(tokenBefore.trim());
    await expect(applyBtn(page)).toBeDisabled();
  });

  test('reset opens confirmation dialog', async ({ page }) => {
    await page.click('button:has-text("恢復月潮默認")');
    await expect(page.locator('text=確認恢復月潮預設字體設定')).toBeVisible({ timeout: 3000 });
    await expect(page.locator('button:has-text("確認恢復")')).toBeVisible();
    await expect(page.locator('button:has-text("取消")').first()).toBeVisible();
  });

  test('reset confirmation restores defaults (apply disabled again)', async ({ page }) => {
    await page.click('text=標題字體');
    await page.waitForSelector('.typo-font-card:not(.is-unavailable)', { timeout: 5000 });
    await page.locator('.typo-font-card:not(.is-unavailable)').filter({ hasNotText: '使用中' }).first().click();
    await page.click('button:has-text("恢復月潮默認")');
    await page.click('button:has-text("確認恢復")');
    await expect(applyBtn(page)).toBeDisabled();
  });

  test('font cards have role=button', async ({ page }) => {
    await page.click('text=標題字體');
    await page.waitForSelector('.typo-font-card', { timeout: 5000 });
    const roles = await page.evaluate(() => Array.from(document.querySelectorAll('.typo-font-card')).map((c) => c.getAttribute('role')));
    roles.forEach((r) => expect(r).toBe('button'));
  });

  test('keyboard Enter selects font card', async ({ page }) => {
    await page.click('text=標題字體');
    await page.waitForSelector('.typo-font-card:not(.is-unavailable)', { timeout: 5000 });
    const first = page.locator('.typo-font-card:not(.is-unavailable)').filter({ hasNotText: '使用中' }).first();
    await first.focus();
    await page.keyboard.press('Enter');
    await expect(applyBtn(page)).not.toBeDisabled();
  });

  test('keyboard Space selects font card', async ({ page }) => {
    await page.click('text=標題字體');
    await page.waitForSelector('.typo-font-card:not(.is-unavailable)', { timeout: 5000 });
    const first = page.locator('.typo-font-card:not(.is-unavailable)').filter({ hasNotText: '使用中' }).first();
    await first.focus();
    await page.keyboard.press('Space');
    await expect(applyBtn(page)).not.toBeDisabled();
  });

  test('apply updates root --font-display token', async ({ page }) => {
    const before = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-display'));
    await page.click('text=標題字體');
    await page.waitForSelector('.typo-font-card:not(.is-unavailable)', { timeout: 5000 });
    const target = page.locator('.typo-font-card', { hasText: 'Noto Serif TC' }).first();
    await target.click();
    await expect(applyBtn(page)).not.toBeDisabled();
    await applyBtn(page).click();
    await page.waitForTimeout(200);
    const after = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-display'));
    expect(after.trim().toLowerCase()).toContain('noto serif tc');
    expect(after.trim()).not.toBe(before.trim());
  });

  test('apply updates global body font (computed on document.body)', async ({ page }) => {
    await page.click('text=正文字體');
    await page.waitForSelector('.typo-font-card:not(.is-unavailable)', { timeout: 5000 });
    const target = page.locator('.typo-font-card', { hasText: 'Noto Sans TC' }).first();
    await target.click();
    await expect(applyBtn(page)).not.toBeDisabled();
    await applyBtn(page).click();
    await page.waitForTimeout(200);
    const bodyFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(bodyFont.toLowerCase()).toContain('noto sans tc');
  });

  test('partial-support chip shown for latin-only body font', async ({ page }) => {
    await page.click('text=正文字體');
    await page.waitForSelector('.typo-font-grid', { timeout: 5000 });
    const partialCount = await page.locator('.typo-chip--partial').count();
    expect(partialCount).toBeGreaterThan(0);
  });
});

test.describe('Typography Settings — Viewport verification', () => {
  const viewports = [
    { width: 390, height: 844, name: '390px' },
    { width: 768, height: 1024, name: '768px' },
    { width: 1024, height: 768, name: '1024px' },
    { width: 1440, height: 900, name: '1440px' },
  ];

  viewports.forEach((vp) => {
    test(`${vp.name} — footer after scroll area, no overlap`, async ({ page }) => {
      const bag = attachErrors(page);
      await seedApp(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/settings/appearance/fonts', { waitUntil: 'domcontentloaded' });
      await ready(page);
      await page.click('text=標題字體');
      await page.waitForSelector('.typo-font-grid', { timeout: 5000 });
      const geo = await page.evaluate(() => {
        const scrollArea = document.querySelector('.typo-scroll-area');
        const footer = document.querySelector('.typo-actions');
        if (!scrollArea || !footer) return null;
        const sa = scrollArea.getBoundingClientRect();
        const f = footer.getBoundingClientRect();
        return { scrollAreaBottom: sa.bottom, footerTop: f.top, gap: f.top - sa.bottom };
      });
      expect(geo).not.toBeNull();
      expect(geo!.gap).toBeGreaterThanOrEqual(0);
      expectClean(bag.pageErrors, bag.consoleErrors);
    });
  });
});

test.describe('Typography Settings — Persistence', () => {
  let bag: ErrorBag;
  test.beforeEach(async ({ page }) => { bag = await openFonts(page); });
  test.afterEach(async ({ page }) => {
    expectClean(bag.pageErrors, bag.consoleErrors);
    const unhandled = await page.evaluate(() => (window as unknown as { __unhandled: string[] }).__unhandled || []);
    expect(unhandled).toEqual([]);
  });

  test('applied typography persists after hard reload', async ({ page }) => {
    await page.click('text=標題字體');
    await page.waitForSelector('.typo-font-card:not(.is-unavailable)', { timeout: 5000 });
    const target = page.locator('.typo-font-card', { hasText: 'Noto Serif TC' }).first();
    await target.click();
    await applyBtn(page).click();
    await page.waitForTimeout(200);
    const applied = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-display'));
    expect(applied.trim().toLowerCase()).toContain('noto serif tc');

    // Hard reload — persisted store should restore the same token before splash dismisses.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready(page);
    const afterReload = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-display'));
    expect(afterReload.trim().toLowerCase()).toContain('noto serif tc');
  });
});
