import { test } from '@playwright/test';

test('diagnose layout persist', async ({ page }) => {
  await page.goto('http://127.0.0.1:5173/');
  await page.waitForTimeout(4000);

  const data = await page.evaluate(() => {
    const raw = localStorage.getItem('lunartide-home-widget-layout-v1');
    if (!raw) return { found: false };
    const parsed = JSON.parse(raw);
    // Strip potentially private data - just show structure
    return {
      found: true,
      version: parsed.state?.version ?? parsed.version,
      updatedAt: parsed.state?.updatedAt ?? parsed.updatedAt,
      desktop: (parsed.state?.desktop ?? parsed.desktop ?? []).map((p: any) => ({
        widgetId: p.widgetId,
        size: p.size,
        order: p.order,
        hidden: p.hidden,
      })),
      tablet: (parsed.state?.tablet ?? parsed.tablet ?? []).map((p: any) => ({
        widgetId: p.widgetId,
        size: p.size,
        order: p.order,
        hidden: p.hidden,
      })),
      mobile: (parsed.state?.mobile ?? parsed.mobile ?? []).map((p: any) => ({
        widgetId: p.widgetId,
        size: p.size,
        order: p.order,
        hidden: p.hidden,
      })),
      rawKeys: Object.keys(parsed),
    };
  });

  console.log('=== PERSIST DATA ===');
  console.log(JSON.stringify(data, null, 2));

  // Also dump DOM geometry
  const geo = await page.evaluate(() => {
    const cells = document.querySelectorAll('.hwg-cell');
    const results: any[] = [];
    cells.forEach((c) => {
      const el = c as HTMLElement;
      const widget = el.querySelector('[data-home-widget-id]');
      const wid = widget?.getAttribute('data-home-widget-id') ?? '';
      const cs = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      results.push({
        widgetId: wid,
        inlineGridCol: el.style.gridColumn,
        inlineGridRow: el.style.gridRow,
        computedGridColStart: cs.gridColumnStart,
        computedGridColEnd: cs.gridColumnEnd,
        computedGridRowStart: cs.gridRowStart,
        computedGridRowEnd: cs.gridRowEnd,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        x: Math.round(rect.x),
        y: Math.round(rect.y),
      });
    });
    return results;
  });

  console.log('=== DOM GEOMETRY ===');
  geo.forEach((g: any) => console.log(JSON.stringify(g)));
});
