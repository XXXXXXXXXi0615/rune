import type { Page } from '@playwright/test';

export async function momentsControlGeometry(page: Page) {
  return page.evaluate(() => {
    const controls = Array.from(document.querySelectorAll<HTMLElement>('.cover-actions button, .cover-memo button, .memo-history button'));
    const sheets = Array.from(document.styleSheets);
    const matches = (node: HTMLElement) => {
      const found: unknown[] = [];
      const walk = (rules: CSSRuleList, sheet: number, conditions: string[] = []) => {
        for (const rule of Array.from(rules)) {
          if ('selectorText' in rule) {
            const style = rule as CSSStyleRule;
            if (node.matches(style.selectorText) && /height|appearance|font|all:|padding|box-sizing/.test(style.style.cssText)) found.push({ sheet, selector: style.selectorText, css: style.style.cssText, conditions });
          } else if ('cssRules' in rule) {
            const group = rule as CSSGroupingRule & { conditionText?: string };
            walk(group.cssRules, sheet, [...conditions, group.conditionText ?? rule.constructor.name]);
          }
        }
      };
      sheets.forEach((sheet, index) => { try { walk(sheet.cssRules, index); } catch (error) { found.push({ sheet: index, inaccessible: String(error) }); } });
      return found;
    };
    return {
      viewport: { width: innerWidth, height: innerHeight }, theme: document.documentElement.dataset.theme,
      overflow: document.documentElement.scrollWidth - innerWidth,
      styleNodes: Array.from(document.querySelectorAll<HTMLStyleElement>('style[data-vite-dev-id]')).map(node => ({ id: node.dataset.viteDevId, connected: node.isConnected, hasSheet: Boolean(node.sheet), bytes: node.textContent?.length })),
      stylesheets: sheets.map((sheet, index) => ({ index, href: sheet.href, disabled: sheet.disabled, id: (sheet.ownerNode as HTMLElement)?.dataset.viteDevId })),
      modules: performance.getEntriesByType('resource').map(e => e.name).filter(n => /moments\/.*\.(tsx?|css)/.test(n)),
      controls: controls.map(node => {
        const style = getComputedStyle(node); const rect = node.getBoundingClientRect();
        return { name: node.getAttribute('aria-label') ?? node.textContent?.slice(0, 50), className: node.className,
          rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          computed: { height: style.height, minHeight: style.minHeight, minWidth: style.minWidth, padding: style.padding, font: style.font, appearance: style.appearance, boxSizing: style.boxSizing, display: style.display, transform: style.transform },
          inline: node.getAttribute('style'), rules: matches(node) };
      }),
    };
  });
}
