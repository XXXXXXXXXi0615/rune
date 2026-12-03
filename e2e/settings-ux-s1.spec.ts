import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { collectErrors, expectClean, prepareInteractiveApp } from './helpers/unlock';

/**
 * RUNE SETTINGS UX S1-P1 — Settings Accordion Host.
 * Scope: four-group Moon Glass accordion, expand/collapse, focus/Escape/scroll,
 * shell + dock safe area, category routes and deep links. Appearance inline
 * integration (S1-P2) and the other groups' inline editors (S1-P3) are out of scope.
 */

const EVIDENCE = 'docs/reports/evidence/rune-settings-ux-s1/p1';
const GROUPS = ['appearance', 'chat', 'data', 'advanced'];

async function seed(page: Page, scheme: 'light' | 'dark' = 'dark') {
  await page.addInitScript((theme) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify({
        state: {
          theme,
          auth: { authEnabled: false },
          memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
          chatContacts: [], providers: [], conversations: [], messages: [],
          activeConversationId: null,
          aiPrompting: { worldBookEntries: [] },
        },
        version: 0,
      }));
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.removeItem('lunartide_module_preferences_v2');
  }, scheme);
  await page.route('**://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', (r) => r.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
}

async function open(page: Page, path = '/settings') {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page.locator('[data-settings-accordion-group]').first()).toBeVisible();
}

async function openDetail(page: Page, path: string, settledUrl: RegExp) {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page).toHaveURL(settledUrl);
  await expect(page.locator('.settings-shared-header h1')).toBeVisible();
  await expect(page.locator('[data-settings-accordion-group]')).toHaveCount(0);
}

const group = (page: Page, key: string) => page.locator(`[data-settings-accordion-group="${key}"]`);
const trigger = (page: Page, key: string) => page.getByTestId(`settings-acc-trigger-${key}`);
const panel = (page: Page, key: string) => page.locator(`#settings-acc-panel-${key}`);

test.describe('RUNE SETTINGS UX S1-P1 — accordion host', () => {
  test('four Moon Glass groups, collapsed by default, no nested glass', async ({ page }) => {
    test.setTimeout(75_000);
    mkdirSync(EVIDENCE, { recursive: true });
    const errors = collectErrors(page);
    await seed(page, 'dark');

    for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await open(page);

      await expect(page.locator('[data-settings-accordion-group]')).toHaveCount(4);
      for (const key of GROUPS) {
        await expect(group(page, key)).toHaveAttribute('data-open', 'false');
        await expect(trigger(page, key)).toHaveAttribute('aria-expanded', 'false');
        await expect(panel(page, key)).toHaveAttribute('inert', '');
        const panelHeight = await panel(page, key).evaluate((node) => Math.round(node.getBoundingClientRect().height));
        expect(panelHeight, `${key} panel height`).toBe(0);
      }

      const glass = await group(page, 'appearance').evaluate((node) => ({
        variant: node.getAttribute('data-rune-glass-variant'),
        scrim: node.getAttribute('data-rune-glass-scrim'),
        blur: getComputedStyle(node).backdropFilter,
        radius: getComputedStyle(node).borderTopLeftRadius,
        nested: node.querySelectorAll('.rune-glass-surface').length,
      }));
      expect(glass.variant).toBe('moon');
      expect(glass.scrim).toBe('local');
      expect(glass.blur).toContain('blur(18px)');
      expect(glass.radius).toBe('24px');
      expect(glass.nested).toBe(0);

      const geometry = await page.evaluate(() => ({
        doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        scroll: (() => { const el = document.querySelector('.settings-grid-scroll')!; return el.scrollWidth - el.clientWidth; })(),
        triggerHeight: document.querySelector('.settings-acc-trigger')!.getBoundingClientRect().height,
      }));
      expect(geometry.doc, 'document horizontal overflow').toBeLessThanOrEqual(0);
      expect(geometry.scroll, 'settings scroll horizontal overflow').toBeLessThanOrEqual(1);
      expect(geometry.triggerHeight).toBeGreaterThanOrEqual(44);
    }

    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('expand, single-open, collapse and keyboard toggle', async ({ page }) => {
    const errors = collectErrors(page);
    await seed(page);
    await page.setViewportSize({ width: 430, height: 932 });
    await open(page);

    await trigger(page, 'appearance').click();
    await expect(trigger(page, 'appearance')).toHaveAttribute('aria-expanded', 'true');
    await expect(panel(page, 'appearance')).not.toHaveAttribute('inert', '');
    await expect(page.locator('[data-settings-accordion-group="appearance"] [data-settings-row]')).toHaveCount(4);
    await expect(page.locator('[data-settings-row="theme-background"]')).toBeVisible();
    // The 280ms grid-row expansion must settle before layout is measured.
    await expect.poll(() => panel(page, 'appearance').evaluate((node) => Math.round(node.getBoundingClientRect().height)))
      .toBeGreaterThan(100);

    // Single-open policy: opening chat closes appearance.
    await trigger(page, 'chat').click();
    await expect(trigger(page, 'chat')).toHaveAttribute('aria-expanded', 'true');
    await expect(trigger(page, 'appearance')).toHaveAttribute('aria-expanded', 'false');
    await expect(panel(page, 'appearance')).toHaveAttribute('inert', '');

    // Native button keyboard activation collapses the same group.
    await trigger(page, 'chat').focus();
    await page.keyboard.press('Enter');
    await expect(trigger(page, 'chat')).toHaveAttribute('aria-expanded', 'false');
    await trigger(page, 'chat').focus();
    await page.keyboard.press(' ');
    await expect(trigger(page, 'chat')).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Enter');
    await expect(trigger(page, 'chat')).toHaveAttribute('aria-expanded', 'false');

    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('Escape collapses and returns focus; second Escape follows the route parent', async ({ page }) => {
    const errors = collectErrors(page);
    await seed(page);
    await page.setViewportSize({ width: 430, height: 932 });

    await open(page, '/settings');
    await trigger(page, 'data').click();
    await expect(trigger(page, 'data')).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(trigger(page, 'data')).toHaveAttribute('aria-expanded', 'false');
    await expect(page).toHaveURL(/\/settings$/);
    await expect(trigger(page, 'data')).toBeFocused();

    await open(page, '/settings/appearance');
    await expect(trigger(page, 'appearance')).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(trigger(page, 'appearance')).toHaveAttribute('aria-expanded', 'false');
    await expect(page).toHaveURL(/\/settings\/appearance$/);
    await expect(trigger(page, 'appearance')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/settings$/);

    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('category and hash deep links open one group, scroll, focus and never rewrite the URL', async ({ page }) => {
    const errors = collectErrors(page);
    await seed(page);
    await page.setViewportSize({ width: 430, height: 932 });

    await open(page, '/settings/appearance');
    await expect(trigger(page, 'appearance')).toHaveAttribute('aria-expanded', 'true');
    await expect(trigger(page, 'appearance')).toBeFocused();
    await expect(page.locator('.settings-shared-header h1')).toHaveText('外觀與顯示');
    expect(new URL(page.url()).pathname).toBe('/settings/appearance');
    expect(new URL(page.url()).hash).toBe('');
    // Only one group is open.
    for (const key of GROUPS.filter((k) => k !== 'appearance')) {
      await expect(trigger(page, key)).toHaveAttribute('aria-expanded', 'false');
    }

    await open(page, '/settings#chat');
    await expect(trigger(page, 'chat')).toHaveAttribute('aria-expanded', 'true');
    await expect(trigger(page, 'chat')).toBeFocused();
    expect(new URL(page.url()).pathname).toBe('/settings');
    expect(new URL(page.url()).hash).toBe('#chat');

    // The bottom-most group is scrolled into the visible scrollport.
    await open(page, '/settings/advanced');
    const visible = await page.evaluate(() => {
      const scroll = document.querySelector('.settings-grid-scroll')!.getBoundingClientRect();
      const group = document.querySelector('[data-settings-accordion-group="advanced"]')!.getBoundingClientRect();
      return { groupTop: group.top, groupBottom: group.bottom, scrollTop: scroll.top, scrollBottom: scroll.bottom };
    });
    expect(visible.groupTop).toBeGreaterThanOrEqual(visible.scrollTop - 1);
    expect(visible.groupBottom).toBeLessThanOrEqual(visible.scrollBottom + 1);

    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('motion contract: press/expand/collapse/chevron timings and reduced motion', async ({ page }) => {
    await seed(page);
    await page.setViewportSize({ width: 430, height: 932 });
    await open(page);

    const collapsed = await page.evaluate(() => {
      const t = document.querySelector('.settings-acc-trigger')!;
      const p = document.querySelector('.settings-acc-panel')!;
      const c = document.querySelector('.settings-acc-chevron')!;
      return {
        trigger: getComputedStyle(t).transitionDuration,
        panel: getComputedStyle(p).transitionDuration,
        chevron: getComputedStyle(c).transitionDuration,
        body: getComputedStyle(document.querySelector('.settings-acc-body')!).transitionDuration,
      };
    });
    expect(collapsed.trigger.replace(/\s/g, '')).toBe('0.14s,0.1s');
    expect(collapsed.panel).toBe('0.2s');
    expect(collapsed.chevron.replace(/\s/g, '')).toBe('0.22s,0.14s');
    expect(collapsed.body).toBe('0.18s');

    await trigger(page, 'appearance').click();
    await expect(trigger(page, 'appearance')).toHaveAttribute('aria-expanded', 'true');
    expect(await panel(page, 'appearance').evaluate((node) => getComputedStyle(node).transitionDuration)).toBe('0.28s');
    // The chevron rotates over --rune-motion-standard (220ms); read the settled matrix.
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('[data-settings-accordion-group="appearance"] .settings-acc-chevron')!).transform))
      .toBe('matrix(-1, 0, 0, -1, 0, 0)');

    // Reduced motion switches immediately, with no residual duration.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reduced = await page.evaluate(() => {
      const nodes = ['.settings-acc-trigger', '.settings-acc-panel', '.settings-acc-chevron', '.settings-acc-body'];
      return nodes.map((selector) => getComputedStyle(document.querySelector(selector)!).transitionDuration);
    });
    expect(reduced.every((value) => value.split(',').every((part) => part.trim() === '0s'))).toBe(true);
    await trigger(page, 'appearance').click();
    await expect(trigger(page, 'appearance')).toHaveAttribute('aria-expanded', 'false');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  });

  test('dock safe area, no overflow, exit row reachable', async ({ page }) => {
    const errors = collectErrors(page);
    await seed(page);
    for (const width of [360, 390, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await open(page);
      await trigger(page, 'appearance').click();
      await expect.poll(() => panel(page, 'appearance').evaluate((node) => Math.round(node.getBoundingClientRect().height)))
        .toBeGreaterThan(100);
      // Scroll only after the expansion has settled, otherwise scrollHeight is still growing.
      await page.locator('.settings-grid-scroll').evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await page.waitForTimeout(120);

      const geometry = await page.evaluate(() => {
        // .mobile-dock-host is the zero-height mount wrapper; the visual dock is the tab bar.
        const dock = document.querySelector('.mobile-tab-bar')!.getBoundingClientRect();
        const exit = document.querySelector('[data-testid="exit-rune-row"]')!.getBoundingClientRect();
        const hit = document.elementFromPoint(exit.x + exit.width / 2, exit.y + exit.height / 2);
        return {
          dockTop: dock.top,
          exitBottom: exit.bottom,
          reachable: !!hit && (hit.closest('[data-testid="exit-rune-row"]') !== null),
          docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(geometry.docOverflow, `${width}px horizontal overflow`).toBeLessThanOrEqual(0);
      expect(geometry.exitBottom, `${width}px exit row under dock`).toBeLessThanOrEqual(geometry.dockTop + 1);
      expect(geometry.reachable, `${width}px exit row hit test`).toBe(true);
    }

    await page.getByTestId('exit-rune-row').click();
    await expect(page.getByRole('alertdialog', { name: '退出 Rune' })).toBeVisible();
    await page.getByTestId('exit-rune-cancel').click();
    await expect(page.getByRole('alertdialog', { name: '退出 Rune' })).toHaveCount(0);
    await expect(page).toHaveURL(/\/settings$/);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('route compatibility: legacy redirects, detail round-trip, parent back route', async ({ page }) => {
    const errors = collectErrors(page);
    await seed(page);
    await page.setViewportSize({ width: 430, height: 932 });

    // Unchanged legacy redirect table (S1 explicitly does not reopen it).
    await openDetail(page, '/settings/appearance/dock', /\/settings\/appearance\/wallpaper$/);
    await expect(page.getByTestId('appearance-settings-page')).toBeVisible();
    await openDetail(page, '/settings/ai/providers', /\/settings\/advanced\/providers$/);
    await open(page, '/settings/advanced');
    await expect(page.locator('.settings-shared-header h1')).toBeVisible();

    await open(page, '/settings');
    await trigger(page, 'appearance').click();
    await page.locator('[data-settings-row="theme-background"]').click();
    await expect(page).toHaveURL(/\/settings\/appearance\/wallpaper$/);
    await expect(page.locator('.settings-shared-header h1')).toHaveText('主題與背景');

    // Back from a detail returns to the category route with its group open.
    await page.getByRole('button', { name: '返回', exact: true }).click();
    await expect(page).toHaveURL(/\/settings\/appearance$/);
    await expect(trigger(page, 'appearance')).toHaveAttribute('aria-expanded', 'true');
    await expect(trigger(page, 'appearance')).toBeFocused();

    // Back from the category route returns to the settings home.
    await page.getByRole('button', { name: '返回', exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);

    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('browsing never mutates stored preferences', async ({ page }) => {
    const errors = collectErrors(page);
    await seed(page, 'light');
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);

    const keys = ['lunartide_data', 'lunartide-theme-preset', 'lunartide-typography', 'lunartide-wallpaper-settings-v1', 'lunartide-dock-preferences', 'lunartide-agent-activity-preferences', 'lunartide-companion-pet-v1'];
    const snapshot = () => page.evaluate((list) => Object.fromEntries(list.map((key) => [key, localStorage.getItem(key)])), keys);
    const before = await snapshot();

    for (const key of GROUPS) {
      await trigger(page, key).click();
      await expect(trigger(page, key)).toHaveAttribute('aria-expanded', 'true');
    }
    await page.keyboard.press('Escape');
    await page.locator('[data-settings-row="theme-background"]').count();

    await open(page, '/settings/advanced');
    await trigger(page, 'advanced').click();
    await open(page, '/settings');

    expect(await snapshot()).toEqual(before);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
});
