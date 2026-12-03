import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function forceFinePointer(page: Page) {
  await page.evaluate(() => {
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSMediaRule && rule.conditionText === '(pointer: fine)') rule.media.mediaText = 'all';
      }
    }
  });
}

async function openApp(page: Page, path = '/?cursorProbe=1') {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const native = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      const result = native(query);
      const forced = query === '(pointer: fine)' ? true : query === '(hover: none)' ? false : undefined;
      if (forced === undefined) return result;
      return new Proxy(result, {
        get(target, key) {
          if (key === 'matches') return forced;
          const value = Reflect.get(target, key, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    };
    window.addEventListener('unhandledrejection', (event) => {
      (window as typeof window & { __cursorUnhandled?: string[] }).__cursorUnhandled ??= [];
      (window as typeof window & { __cursorUnhandled?: string[] }).__cursorUnhandled!.push(String(event.reason));
    });
  });
  await page.goto(path);
  await forceFinePointer(page);
  await prepareInteractiveApp(page);
}

test.describe('Rune Cursor Phase 1.2 rendered reality', () => {
  test('audits the actual Dock center hit targets and ancestor cursor chain', async ({ page }) => {
    const errors = collectErrors(page);
    await openApp(page);

    const audit = await page.evaluate(() => {
      const describe = (element: Element | null) => {
        if (!element) return null;
        const html = element as HTMLElement;
        const style = getComputedStyle(element);
        return {
          tag: element.tagName.toLowerCase(),
          id: element.id,
          className: typeof element.className === 'string' ? element.className : '',
          role: element.getAttribute('role'),
          dataTabId: element.getAttribute('data-tab-id'),
          pointerEvents: style.pointerEvents,
          cursor: style.cursor,
          before: getComputedStyle(element, '::before').cursor,
          after: getComputedStyle(element, '::after').cursor,
          shadowRoot: Boolean(element.shadowRoot),
        };
      };
      return ['home', 'music', 'chat', 'calendar', 'collapse'].map((id) => {
        const button = document.querySelector<HTMLElement>(`[data-tab-id='${id}']`)!;
        const rect = button.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        const chain = [];
        let node: Element | null = hit;
        while (node) {
          chain.push(describe(node));
          node = node.parentElement;
        }
        const actionable = hit?.closest('button, a[href], [role=button], [role=link]') ?? null;
        return { id, center: [rect.left + rect.width / 2, rect.top + rect.height / 2], hit: describe(hit), actionable: describe(actionable), chain };
      });
    });

    for (const item of audit) {
      expect(item.hit?.pointerEvents).toBe('auto');
      expect(item.hit?.cursor).toContain('rune-cursor-pointer');
      expect(item.hit?.shadowRoot).toBe(false);
      expect(item.actionable?.tag).toBe('button');
      expect(item.actionable?.dataTabId).toBe(item.id);
      expect(item.actionable?.cursor).toContain('rune-cursor-pointer');
      expect(item.chain.some((entry) => entry?.className.includes('mobile-tab-bar'))).toBe(true);
      expect(item.chain.at(-1)?.tag).toBe('html');
    }
    test.info().annotations.push({ type: 'dock-hit-audit', description: JSON.stringify(audit) });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('delivers and decodes every cursor URL and keeps variable/inline pointer equivalent', async ({ page, request }) => {
    const errors = collectErrors(page);
    await openApp(page);
    const values = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      return {
        defaultToken: root.getPropertyValue('--rune-cursor-default').trim(),
        pointerToken: root.getPropertyValue('--rune-cursor-pointer').trim(),
        waitToken: root.getPropertyValue('--rune-cursor-wait').trim(),
        defaultComputed: getComputedStyle(document.querySelector('[data-cursor-probe=default]')!).cursor,
        pointerComputed: getComputedStyle(document.querySelector('[data-cursor-probe=pointer]')!).cursor,
        waitComputed: getComputedStyle(document.querySelector('[data-cursor-probe=wait]')!).cursor,
      };
    });
    const urls = [...new Set(Object.values(values).flatMap((value) => [...value.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((match) => new URL(match[1], page.url()).href)))];
    expect(urls).toHaveLength(3);
    for (const url of urls) {
      const response = await request.get(url);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toMatch(/^image\/png(?:;|$)/);
      const bytes = await response.body();
      expect(bytes.subarray(1, 4).toString()).toBe('PNG');
      expect(bytes.length).toBeGreaterThan(100);
    }
    const decoded = await page.evaluate(async (assetUrls) => Promise.all(assetUrls.map(async (url) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      return { url, width: image.naturalWidth, height: image.naturalHeight, complete: image.complete };
    })), urls);
    expect(decoded.map(({ width, height, complete }) => ({ width, height, complete }))).toEqual(expect.arrayContaining([
      { width: 48, height: 48, complete: true },
      { width: 44, height: 44, complete: true },
    ]));
    const comparison = await page.evaluate(() => {
      const variableProbe = document.querySelector<HTMLElement>('[data-cursor-probe=pointer]')!;
      const inlineProbe = document.createElement('div');
      inlineProbe.dataset.runeCursor = 'native';
      inlineProbe.style.setProperty('cursor', "url('/src/assets/rune-cursor/rune-cursor-pointer.png') 17 2, crosshair", 'important');
      document.body.append(inlineProbe);
      const result = { variable: getComputedStyle(variableProbe).cursor, inline: getComputedStyle(inlineProbe).cursor };
      inlineProbe.remove();
      return result;
    });
    expect(comparison.variable.match(/rune-cursor-pointer[^"')]+/)?.[0]).toBe(comparison.inline.match(/rune-cursor-pointer[^"')]+/)?.[0]);
    expect(comparison.inline).toContain('crosshair');
    test.info().annotations.push({ type: 'cursor-delivery', description: JSON.stringify({ values, decoded, comparison }) });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('probe is development-only and does not affect geometry or pointer events', async ({ page }) => {
    const errors = collectErrors(page);
    await openApp(page);
    await expect(page.getByTestId('rune-cursor-probe')).toBeVisible();
    const result = await page.evaluate(() => ({
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      trailPointerEvents: getComputedStyle(document.querySelector('.rune-cursor-trail')!).pointerEvents,
      probePointerEvents: getComputedStyle(document.querySelector('.rune-cursor-probe')!).pointerEvents,
      unhandled: (window as typeof window & { __cursorUnhandled?: string[] }).__cursorUnhandled ?? [],
    }));
    expect(result.overflowX).toBeLessThanOrEqual(0);
    expect(result.trailPointerEvents).toBe('none');
    expect(result.probePointerEvents).toBe('auto');
    expect(result.unhandled).toEqual([]);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
});
