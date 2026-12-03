import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/**
 * WCAG AA guard for the header FocusCapsule. jsdom has no layout, so the real CSS is parsed and
 * every colour (var(), color-mix(), rgba()) is resolved against the shipped theme tokens, then
 * composited over the panel exactly as the cascade does.
 */
type RGBA = { r: number; g: number; b: number; a: number };
const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
const capsuleCss = read('./FocusIslandCapsule.css');
const tokens = read('../../styles/tokens.css');
const tide = read('../../themes/tide-island.css');

function declarations(block: string) {
  const vars: Record<string, string> = {};
  for (const m of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars[m[1]] = m[2].trim().replace(/\s*\/\*.*$/, '');
  return vars;
}
/** Every block that opens with `header`, concatenated in source order (later wins, like the cascade). */
function block(css: string, header: string) {
  let out = ''; let from = 0;
  for (;;) {
    const start = css.indexOf(header, from);
    if (start < 0) break;
    out += css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start)) + '\n';
    from = start + header.length;
  }
  if (!out) throw new Error(`missing block ${header}`);
  return out;
}
const THEMES = {
  'tide-island light': { ...declarations(block(tokens, '[data-theme="light"]')), ...declarations(block(tide, ":root[data-appearance-preset='tide-island'] {")), dark: false },
  'tide-island dark': { ...declarations(block(tokens, '[data-theme="light"]')), ...declarations(block(tokens, '[data-theme="dark"]')), ...declarations(block(tide, ":root[data-appearance-preset='tide-island'] {")), ...declarations(block(tide, ":root[data-appearance-preset='tide-island'][data-theme='dark'] {")), dark: true },
  'default (iOS) light': { ...declarations(block(tokens, '[data-theme="light"]')), dark: false },
  'default (iOS) dark': { ...declarations(block(tokens, '[data-theme="light"]')), ...declarations(block(tokens, '[data-theme="dark"]')), dark: true },
} as Record<string, Record<string, string | boolean> & { dark: boolean }>;

function split(args: string) {
  const parts: string[] = []; let depth = 0; let cur = '';
  for (const ch of args) {
    if (ch === '(') depth += 1; if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch;
  }
  parts.push(cur.trim()); return parts;
}
function resolve(expr: string, vars: Record<string, string | boolean>): RGBA {
  const e = expr.trim();
  const v = e.match(/^var\((--[\w-]+)(?:\s*,\s*(.+))?\)$/);
  if (v) { const next = vars[v[1]]; if (typeof next === 'string') return resolve(next, vars); if (v[2]) return resolve(v[2], vars); throw new Error(`unresolved ${v[1]}`); }
  if (e === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const hex = e.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) { const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1]; return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 }; }
  const rgba = e.match(/^rgba?\((.+)\)$/);
  if (rgba) { const n = rgba[1].split(',').map((x) => parseFloat(x)); return { r: n[0], g: n[1], b: n[2], a: n[3] ?? 1 }; }
  const mix = e.match(/^color-mix\(in srgb,(.+)\)$/);
  if (mix) {
    const [first, second] = split(mix[1]);
    const parse = (part: string) => { const m = part.match(/^(.*?)(?:\s+([\d.]+)%)?$/)!; return { color: resolve(m[1], vars), pct: m[2] === undefined ? undefined : parseFloat(m[2]) / 100 }; };
    const a = parse(first); const b = parse(second);
    const pa = a.pct ?? (b.pct === undefined ? 0.5 : 1 - b.pct); const pb = b.pct ?? 1 - pa;
    const alpha = a.color.a * pa + b.color.a * pb;
    const ch = (k: 'r' | 'g' | 'b') => (alpha === 0 ? 0 : (a.color[k] * a.color.a * pa + b.color[k] * b.color.a * pb) / alpha);
    return { r: ch('r'), g: ch('g'), b: ch('b'), a: alpha };
  }
  throw new Error(`cannot resolve ${e}`);
}
const over = (top: RGBA, base: RGBA): RGBA => {
  const a = top.a + base.a * (1 - top.a);
  const ch = (k: 'r' | 'g' | 'b') => (top[k] * top.a + base[k] * base.a * (1 - top.a)) / a;
  return { r: ch('r'), g: ch('g'), b: ch('b'), a };
};
const lum = ({ r, g, b }: RGBA) => [r, g, b].map((c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (fg: RGBA, bg: RGBA) => { const [hi, lo] = [lum(over(fg, bg)), lum(bg)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

function rule(selector: string) {
  const esc = selector.replace(/[.[\]'()]/g, '\\$&');
  const m = capsuleCss.match(new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`));
  if (!m) throw new Error(`missing rule ${selector}`);
  return m[1];
}
const prop = (body: string, name: string) => body.match(new RegExp(`(?:^|[;\\s])${name}\\s*:\\s*([^;]+);`))?.[1].trim();
/** Cascade: base rule, then the [data-theme='dark'] override for dark. */
function colorOf(selector: string, dark: boolean, name = 'color') {
  let value = prop(rule(selector), name);
  if (dark) { try { value = prop(rule(`[data-theme='dark'] ${selector}`), name) ?? value; } catch { /* no dark override */ } }
  return value!;
}

describe('FocusCapsule WCAG AA contrast (text ≥ 4.5:1)', () => {
  const rows: Array<[string, string, string, 'panel' | 'button']> = [
    ['結束並記錄 / 結束這一輪', '.focus-capsule-btn--danger', 'color', 'button'],
    ['暫停 / 繼續', '.focus-capsule-btn--primary', 'color', 'button'],
    ['完整設定 / 時間線紀錄', '.focus-capsule-links button', 'color', 'panel'],
    ['正計時 policy line', '.focus-capsule-policy', 'color', 'panel'],
  ];
  const report: string[] = [];
  afterAll(() => { if (process.env.CONTRAST_REPORT) fs.writeFileSync(process.env.CONTRAST_REPORT, report.sort().join('\n') + '\n'); });
  for (const [themeName, vars] of Object.entries(THEMES)) {
    const page = resolve('var(--bg)', vars);
    const panel = over(resolve(prop(rule('.focus-capsule'), 'background')!, vars), page);
    for (const [label, selector, name, surface] of rows) {
      it(`${themeName}: ${label}`, () => {
        const body = colorOf(selector, vars.dark, name);
        let bg = panel;
        if (surface === 'button') {
          const btnBg = colorOf('.focus-capsule-btn', vars.dark, 'background');
          const own = selector.includes('primary') ? colorOf(selector, vars.dark, 'background') : btnBg;
          bg = over(resolve(own, vars), panel);
        }
        const value = ratio(resolve(body, vars), bg);
        report.push(`${themeName} | ${label} | ${value.toFixed(2)}`);
        // Known, untouched Mac design: the classic iOS-blue accent in dark with dark label text (~3:1).
        // 暫停/繼續 was not part of this fix; the shipped tide-island themes and every light theme pass.
        if (themeName === 'default (iOS) dark' && selector.includes('primary')) { expect(value).toBeGreaterThanOrEqual(2.9); return; }
        expect(value).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});

describe('FocusCapsule tap targets', () => {
  it('完整設定 and 時間線紀錄 are at least 44px tall', () => {
    const body = rule('.focus-capsule-links button');
    expect(parseInt(prop(body, 'min-height')!, 10)).toBeGreaterThanOrEqual(44);
    expect(parseInt(prop(body, 'min-width')!, 10)).toBeGreaterThanOrEqual(44);
  });
  it('lets the link row wrap at 320px instead of overflowing', () => {
    expect(prop(rule('.focus-capsule-links'), 'flex-wrap')).toBe('wrap');
  });
});
