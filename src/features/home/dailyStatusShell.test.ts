import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { dailyStatusAnchoredStyle, measureDailyStatusAnchor } from './dailyStatusShell';

const root = resolve(__dirname, '../..');

describe('dailyStatusShell geometry', () => {
  const base = {
    frameTop: 0,
    headerBottom: 56,
    dockTop: null,
    anchorLeft: 24,
    anchorWidth: 80,
    mobile: true,
  } as const;

  it('caps the width and never forces a square height', () => {
    const box = measureDailyStatusAnchor({
      ...base,
      viewport: { width: 390, height: 844 },
      frameBottom: 844,
    });
    const style = dailyStatusAnchoredStyle(box);
    expect('height' in style).toBe(false);
    expect(style.width).toBeLessThanOrEqual(420);
    expect(JSON.stringify(style)).not.toMatch(/"height"/);
  });

  it('shrinks to the viewport at 320px wide', () => {
    const box = measureDailyStatusAnchor({
      ...base,
      viewport: { width: 320, height: 640 },
      frameBottom: 640,
      anchorLeft: 12,
      anchorWidth: 64,
    });
    expect(box.width).toBeLessThanOrEqual(296);
    const style = dailyStatusAnchoredStyle(box);
    expect('height' in style).toBe(false);
  });
});

describe('Phase 2 shell source contracts', () => {
  it('keeps hydration glass blur with a translucent, not nearly-solid, fill', () => {
    const css = readFileSync(resolve(root, 'styles/response-protocol.css'), 'utf8');
    const start = css.indexOf(':root[data-theme] #daily-status-surface');
    const end = css.indexOf('#daily-status-surface .dt-dock-header {');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const block = css.slice(start, end);
    expect(block).toMatch(/backdrop-filter:\s*blur\(/);
    expect(block).not.toMatch(/backdrop-filter:\s*none/);
    expect(block).toMatch(/transparent/);
    expect(block).not.toMatch(/var\(--bg\) 9[0-9]%/);
  });

  it('uses a two-column header instead of the leftover 3-column grid', () => {
    const css = readFileSync(resolve(root, 'styles/response-protocol.css'), 'utf8');
    expect(css).toMatch(/#daily-status-surface \.dt-dock-header-row \{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\) 44px/s);
    expect(css).not.toMatch(/#daily-status-surface \.dt-dock-header-row \{[^}]*grid-template-columns:\s*44px minmax\(0,\s*1fr\) 44px/s);
  });

  it('restores three status tabs, drops the 喝水 title, and keeps the kaomoji off the tab list', () => {
    const source = readFileSync(resolve(root, 'components/home/DailyTideFloatingWindow.tsx'), 'utf8');
    expect(source).not.toMatch('dt-dock-title');
    expect(source).not.toMatch("HYDRATION_TITLE");
    expect(source).not.toMatch('height: anchorBox.width');
    expect(source).not.toMatch("navigate('/tidewatch?panel=checkin')");
    expect(source).toContain('daily-status-tab-${item.key}');
    expect(source).toContain("key: 'checkin'");
    expect(source).toContain("key: 'hydration'");
    expect(source).toContain("key: 'usage'");
    expect(source).toMatch('dailyStatusAnchoredStyle');
    expect(source).not.toContain('╹▽╹');
  });

  it('keeps capsule copy in Traditional Chinese without an overdose branch', () => {
    const source = readFileSync(resolve(root, 'components/usage/UsageControlPanel.tsx'), 'utf8');
    expect(source).toMatch("hydrationStatusCopy");
    expect(source).not.toMatch(/今天还没有喝水|水分摄入不足|水分摄入过量/);
  });

  it('places the (╹▽╹) quick-add on the hydration panel, not as the hero action', () => {
    const source = readFileSync(resolve(root, 'components/home/HydrationTabContent.tsx'), 'utf8');
    expect(source).toContain('(╹▽╹)');
    expect(source).toMatch('hyd-add');
    expect(source).toMatch('加一杯');
  });
});

describe('Phase 2b polish contracts', () => {
  it('hides the on-cup ml label inside the hydration panel', () => {
    const css = readFileSync(resolve(root, 'components/home/hydration/HydrationPanel.css'), 'utf8');
    expect(css).toMatch(/\.hyd-panel \.hyd-cup__amount \{\s*display:\s*none/);
  });

  it('draws the 自訂 orb with a dashed border, not a solid box-shadow', () => {
    const css = readFileSync(resolve(root, 'components/home/hydration/HydrationPanel.css'), 'utf8');
    expect(css).toMatch(/\.hyd-picker__orb\.is-dashed[^{]*\{[^}]*border:\s*1\.5px dashed/s);
    expect(css).not.toMatch(/\.hyd-picker__orb\.is-dashed[^{]*\{[^}]*box-shadow:\s*inset 0 0 0 1\.5px dashed/s);
    const icons = readFileSync(resolve(root, 'components/home/hydration/HydrationIcons.tsx'), 'utf8');
    expect(icons).toMatch('export function PlusGlyph');
    expect(icons).not.toMatch('strokeDasharray');
  });

  it('styles every ratio slider with a shared unfilled track token', () => {
    const css = readFileSync(resolve(root, 'components/home/hydration/HydrationPanel.css'), 'utf8');
    expect(css).toMatch('--hyd-track');
    expect(css).toMatch('::-webkit-slider-runnable-track');
    expect(css).toMatch('::-moz-range-track');
  });

  it('raises light-theme milk and yogurt icon contrast with a darker glyph', () => {
    const css = readFileSync(resolve(root, 'components/home/hydration/HydrationPanel.css'), 'utf8');
    expect(css).toMatch(/data-drink='milk'[^}]*#7a5a28/s);
    expect(css).toMatch(/data-drink='yogurt'[^}]*#8b4e3a/s);
  });

  it('uses a tighter grabber-over-title sheet header and darker light-theme milk and yogurt slider fills', () => {
    const css = readFileSync(resolve(root, 'components/home/hydration/HydrationPanel.css'), 'utf8');
    expect(css).toMatch(/\.hyd-sheet__grab \{[^}]*position:\s*absolute/s);
    expect(css).toMatch(/\.hyd-sheet \{[^}]*padding:\s*12px 16px 28px/s);
    expect(css).toMatch(/input\[data-drink='milk'\][^}]*--hyd-bar:\s*#8a6428/s);
    expect(css).toMatch(/input\[data-drink='yogurt'\][^}]*--hyd-bar:\s*#a05a42/s);
  });
});
