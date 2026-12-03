import { act } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FocusSettlementSheet } from '@/components/focus/FocusSettlementSheet';
import { MobileShellOverlay } from '@/components/layout/MobileShellOverlay';
import { FOCUS_ACHIEVEMENTS, useFocusCareerStore, type FocusCareerSettlement } from '@/store/useFocusCareerStore';
import { useAppStore } from '@/store/useAppStore';

const careerInitial = useFocusCareerStore.getState();
const css = readFileSync(resolve(import.meta.dirname, 'FocusSettlementSheet.css'), 'utf8');
let root: Root;
let container: HTMLDivElement;

function settle(overrides: Partial<FocusCareerSettlement> = {}) {
  const pendingSettlement: FocusCareerSettlement = {
    sessionId: 's1', outcome: 'completed', sessionFocusSeconds: 1515, todayFocusSeconds: 4200,
    totalFocusSeconds: 36_000, focusSessionCount: 12, achievementIds: [], settledAt: new Date(2026, 10, 26).toISOString(),
    ...overrides,
  };
  useFocusCareerStore.setState({ pendingSettlement });
}
function sheet() { return document.querySelector<HTMLElement>('[data-testid="focus-settlement-sheet"]'); }
function toggle() { return document.querySelector<HTMLButtonElement>('.focus-settlement-toggle')!; }
async function render() { await act(async () => root.render(<MemoryRouter><FocusSettlementSheet /></MemoryRouter>)); }

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  useFocusCareerStore.setState(careerInitial, true);
  useAppStore.setState({ focusSessionLog: [] });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

describe('FocusSettlementSheet summary card', () => {
  it('collapsed: single-line title, one key-metric row, slim progress and one row of actions; details hidden', async () => {
    settle();
    await render();
    const card = sheet()!;
    expect(card.getAttribute('role')).toBe('dialog');
    expect(card.querySelector('h2')?.textContent).toBe('這次航程已靠岸');
    expect(card.querySelector('[data-testid="focus-settlement-session-time"]')?.textContent).toBe('25分15秒');
    expect(card.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).not.toBeNull();
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    const details = document.getElementById(toggle().getAttribute('aria-controls')!)!;
    expect(details.hidden).toBe(true);
    expect(card.querySelectorAll('.focus-settlement-actions button')).toHaveLength(2);
    expect(card.querySelector('p')).toBeNull();
  });

  it('never renders bare header/footer elements, so global `header { padding: 44px … }` cannot leak in', async () => {
    settle();
    await render();
    expect(sheet()!.querySelector('header, footer')).toBeNull();
  });

  it('expands to today/career/session count/unlocks and collapses again', async () => {
    settle({ achievementIds: [FOCUS_ACHIEVEMENTS[0].id] });
    await render();
    await act(async () => toggle().click());
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    const details = document.getElementById(toggle().getAttribute('aria-controls')!)!;
    expect(details.hidden).toBe(false);
    expect(details.textContent).toContain('今日專注');
    expect(details.textContent).toContain('生涯專注');
    expect(details.textContent).toContain('航程總數');
    expect(details.textContent).toContain('12');
    expect(details.textContent).toContain(FOCUS_ACHIEVEMENTS[0].title);
    expect(sheet()!.dataset.expanded).toBe('true');
    await act(async () => toggle().click());
    expect(details.hidden).toBe(true);
  });

  it('完成 dismisses the career settlement', async () => {
    settle();
    await render();
    const done = [...document.querySelectorAll('button')].find((b) => b.textContent === '完成')!;
    await act(async () => done.click());
    expect(useFocusCareerStore.getState().pendingSettlement).toBeNull();
    expect(sheet()).toBeNull();
  });

  it('count-up settlement reads as a record, never a reward', async () => {
    settle({ sessionId: 'cu1', sessionFocusSeconds: 90 });
    useAppStore.setState({ focusSessionLog: [{ id: 'cu1', sessionId: 'cu1', date: '2026-11-26', startTime: 0, endTime: 95_000, actualFocusMinutes: 2,
      plannedFocusMinutes: 0, plannedRounds: 0, roundsCompleted: 0, interruptions: 0, status: 'completed', outcome: 'recorded', timerMode: 'countup', actualFocusSeconds: 95 }] });
    await render();
    expect(sheet()!.dataset.timerMode).toBe('countup');
    expect(sheet()!.querySelector('h2')?.textContent).toBe('正計時已記錄');
    expect(sheet()!.querySelector('[data-testid="focus-settlement-session-time"]')?.textContent).toBe('1分35秒');
    const policy = sheet()!.querySelector('[data-testid="focus-settlement-policy"]');
    expect(policy?.textContent).toBe('正計時 · 僅記錄，不計月露');
    expect(policy?.parentElement).not.toBe(document.querySelector('[data-testid="focus-settlement-details"]'));
    expect(sheet()!.textContent).not.toMatch(/\+\d|獎勵/);
  });

  it('CSS contract: 360px card, viewport-capped scroll, 44px actions, slim bar, reduced transparency', () => {
    expect(css).toContain('width: min(360px, calc(100vw - 24px))');
    expect(css).toMatch(/max-height: min\(560px, calc\(100dvh - 24px\)\)/);
    expect(css).toMatch(/overflow-y: auto/);
    expect(css).toMatch(/\.focus-settlement-head h2 \{[^}]*white-space: nowrap/);
    expect(css).toMatch(/\.focus-settlement-actions button \{[^}]*height: 44px/);
    expect(css).toMatch(/\.focus-settlement-toggle \{[^}]*min-height: 44px/);
    expect(css).toMatch(/\.focus-settlement-progress \{[^}]*height: 4px/);
    expect(css).toContain('prefers-reduced-transparency: reduce');
    expect(css).not.toMatch(/(^|[\s,}])header\s*[{,]/);
    // Duration values must stay fully visible at 320px — no ellipsis clipping.
    expect(css).not.toMatch(/\.focus-settlement-key strong \{[^}]*text-overflow:\s*ellipsis/);
    expect(css).not.toMatch(/\.focus-settlement-metrics dd \{[^}]*text-overflow:\s*ellipsis/);
    expect(css).toMatch(/\.focus-settlement-policy \{[^}]*white-space: nowrap/);
  });

  it('collapsed values and expanded tiles use compact units that fit a 320px card', async () => {
    settle({ todayFocusSeconds: 4_215, totalFocusSeconds: 37_830 });
    await render();
    expect(sheet()!.querySelector('[data-testid="focus-settlement-session-time"]')?.textContent).toBe('25分15秒');
    expect([...sheet()!.querySelectorAll('.focus-settlement-key strong')].map((n) => n.textContent)).toEqual(['25分15秒', '1時10分']);
    await act(async () => toggle().click());
    const tiles = [...sheet()!.querySelectorAll('.focus-settlement-metrics dd')].map((n) => n.textContent);
    expect(tiles).toEqual(['1時10分', '10時30分', '12']);
    expect(tiles.join('')).not.toContain('…');
    expect(tiles.join('')).not.toContain('小時');
  });

  it('keyboard: 完成 is a native button that receives focus on open and keeps it while the capsule overlay (manageFocus) is still open', async () => {
    const closeCapsule = vi.fn();
    const app = (overlay: boolean) => (
      <MemoryRouter>
        <div id="app">
          <div className="app-workspace"><button type="button">背景</button></div>
          {overlay && (
            <MobileShellOverlay onClose={closeCapsule} variant="dialog" manageFocus dismissBackdropOn="click">
              <section role="dialog"><button type="button" aria-label="關閉 TIDEBOUND 快捷面板" onClick={closeCapsule}>X</button></section>
            </MobileShellOverlay>
          )}
        </div>
        <FocusSettlementSheet />
      </MemoryRouter>
    );
    await act(async () => root.render(app(false)));
    await act(async () => root.render(app(true)));
    // The capsule stays expanded after 結束並記錄, then the career settlement appears.
    settle();
    await act(async () => {});
    const done = [...document.querySelectorAll('button')].find((b) => b.textContent === '完成')!;
    expect(done.tagName).toBe('BUTTON');
    expect(done.type).toBe('button');
    expect(done.disabled).toBe(false);
    expect(document.activeElement).toBe(done);
    // The capsule's focus containment must not steal focus back to its close button.
    done.blur();
    done.focus();
    expect(document.activeElement).toBe(done);
    // Enter/Space keydown is not swallowed, so the browser's native button activation (click) runs.
    for (const key of ['Enter', ' ']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      done.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(closeCapsule).not.toHaveBeenCalled();
    await act(async () => done.click()); // native activation result of Enter/Space
    expect(useFocusCareerStore.getState().pendingSettlement).toBeNull();
    expect(sheet()).toBeNull();
  });
});
