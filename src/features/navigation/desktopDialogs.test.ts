import { describe, expect, it } from 'vitest';
import {
  DESKTOP_DIALOG_BACKDROP_SELECTOR,
  DESKTOP_SHEET_DIALOGS,
  DESKTOP_SHELL_OVERLAY_VARIANTS,
} from '@/features/navigation/desktopDialogs';
import dialogsCss from '@/styles/desktop-dialogs.css?raw';
import shellCss from '@/styles/desktop-shell.css?raw';

const sources = import.meta.glob('/src/**/*.{tsx,css}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const sourceText = Object.entries(sources)
  .filter(([path]) => !path.endsWith('desktop-dialogs.css'))
  .map(([, text]) => text)
  .join('\n');

describe('desktop dialog registry', () => {
  it('has unique backdrop/sheet pairs', () => {
    const keys = DESKTOP_SHEET_DIALOGS.map((d) => `${d.backdrop}>${d.sheet}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('every registered class exists in the app sources (renamed sheets fail loudly)', () => {
    for (const { backdrop, sheet } of DESKTOP_SHEET_DIALOGS) {
      expect(sourceText, `.${backdrop}`).toContain(backdrop);
      expect(sourceText, `.${sheet}`).toContain(sheet);
    }
  });

  it('desktop-dialogs.css covers every registered backdrop and sheet', () => {
    for (const { backdrop, sheet } of DESKTOP_SHEET_DIALOGS) {
      const backdropSelector = backdrop === 'drawer-backdrop' ? '.drawer-backdrop.active' : `.${backdrop}`;
      expect(dialogsCss, backdropSelector).toContain(backdropSelector);
      expect(dialogsCss, `.${sheet}`).toContain(`.${sheet}`);
    }
  });

  it('puts compact and wide sheets on their own width variables', () => {
    const compact = dialogsCss.match(/:is\(([^)]*)\) \{ --dd-width: 420px; \}/)?.[1] ?? '';
    const wide = dialogsCss.match(/:is\(([^)]*)\) \{ --dd-width: 720px; \}/)?.[1] ?? '';
    for (const { sheet, size } of DESKTOP_SHEET_DIALOGS) {
      if (size === 'compact') expect(compact, `${sheet} compact`).toContain(`.${sheet}`);
      if (size === 'wide') expect(wide).toContain(`.${sheet}`);
      if (size === 'default') expect(wide.includes(`.${sheet}`) || compact.includes(`.${sheet}`), `${sheet} default`).toBe(false);
    }
  });

  it('is scoped to the desktop tier only', () => {
    const rules = dialogsCss.replace(/\/\*[\s\S]*?\*\//g, '').split('}');
    for (const rule of rules) {
      const selector = rule.split('{')[0]?.trim();
      if (!selector || selector.startsWith('@') || selector.startsWith('from') || selector.startsWith('to') || selector.startsWith(':root')) continue;
      for (const part of selector.split(/,\s*(?=html\[)/)) {
        if (part.trim()) expect(part.trim().startsWith("html[data-layout='desktop']"), part.trim().slice(0, 80)).toBe(true);
      }
    }
  });

  it('honours reduced motion and hides drag handles', () => {
    expect(dialogsCss).toContain('prefers-reduced-motion: reduce');
    expect(dialogsCss).toContain('.modal-handle');
    expect(dialogsCss).toContain('.rune-sheet__handle');
  });

  it('shell overlay variants centre in the content area right of the rail', () => {
    expect(DESKTOP_SHELL_OVERLAY_VARIANTS).toEqual(['mobile-shell-overlay--sheet', 'mobile-shell-overlay--dialog']);
    expect(shellCss).toContain('padding: 0 0 0 var(--desktop-rail-width) !important');
    expect(DESKTOP_DIALOG_BACKDROP_SELECTOR).toContain('.mobile-shell-overlay.mobile-shell-overlay--dialog');
  });
});
