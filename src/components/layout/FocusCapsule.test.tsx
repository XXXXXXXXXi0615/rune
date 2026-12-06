import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FocusCapsule } from '@/components/layout/FocusCapsule';
import { FocusSettlementSheet } from '@/components/focus/FocusSettlementSheet';
import { useFocusSessionStore } from '@/store/useFocusSessionStore';
import { useFocusCareerStore } from '@/store/useFocusCareerStore';
import { useAppStore } from '@/store/useAppStore';
import { COUNTUP_MAX_SECONDS } from '@/features/focus/focusRuntimeConstants';

const T0 = new Date(2026, 10, 27, 9, 0, 0).getTime();
const sessionInitial = useFocusSessionStore.getState();
const careerInitial = useFocusCareerStore.getState();
let root: Root;
let container: HTMLDivElement;

function at(seconds: number) { vi.setSystemTime(T0 + seconds * 1000); }
function Where() { const l = useLocation(); return <output data-testid="where">{l.pathname}{l.search}</output>; }
async function render(withSheet = false) {
  await act(async () => root.render(
    <MemoryRouter initialEntries={['/quests']}>
      <header className="system-top-bar"><FocusCapsule /></header>
      {withSheet && <FocusSettlementSheet />}
      <Routes><Route path="*" element={<Where />} /></Routes>
    </MemoryRouter>,
  ));
}
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const panelButtons = () => [...document.querySelectorAll<HTMLButtonElement>('[data-testid="focus-capsule-panel"] button')];
async function open() { await act(async () => q('route-focus-status')!.click()); }
async function rerender() { await act(async () => {}); }
function startCountup() {
  useFocusSessionStore.getState().startSession({ durationMinutes: 0, restMinutes: 0, rounds: 1, task: '寫報告', category: 'focus', timerMode: 'countup' });
}

beforeEach(() => {
  vi.useFakeTimers(); at(0);
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({ matches: false, media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } }));
  localStorage.clear();
  useFocusSessionStore.setState(sessionInitial, true);
  useFocusCareerStore.setState(careerInitial, true);
  useAppStore.setState({ focusSessionLog: [], moonDewLedger: [], focusMinutes: 0 });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('FocusCapsule — countdown unchanged', () => {
  it('shows remaining MM:SS, round, 結束這一輪 and no count-up policy', async () => {
    useFocusSessionStore.getState().startSession({ durationMinutes: 25, restMinutes: 5, rounds: 2, task: '倒數任務' });
    at(65); useFocusSessionStore.getState().tick();
    await render();
    expect(q('route-focus-status')!.textContent).toBe('◷ 23:55');
    await open();
    expect(q('focus-capsule-time')!.textContent).toBe('23:55');
    expect(q('focus-capsule-panel')!.textContent).toContain('第 1/2 輪');
    expect(q('focus-capsule-panel')!.textContent).toContain('專注中');
    expect(q('focus-capsule-policy')).toBeNull();
    expect(q('focus-capsule-end')!.textContent).toBe('結束這一輪');
    expect(q('focus-capsule-toggle')!.textContent).toBe('暫停');
    expect(q('focus-capsule')!.dataset.timerMode).toBe('countdown');
  });
});

describe('FocusCapsule — 正計時', () => {
  it('shows elapsed time (MM:SS then HH:MM:SS), policy line and 結束並記錄', async () => {
    startCountup();
    at(125); useFocusSessionStore.getState().tick();
    await render();
    expect(q('route-focus-status')!.textContent).toBe('◷ 02:05');
    await open();
    expect(q('focus-capsule-time')!.textContent).toBe('02:05');
    expect(q('focus-capsule-panel')!.textContent).toContain('正計時中');
    expect(q('focus-capsule-policy')!.textContent).toBe('正計時 · 僅記錄，不計月露');
    expect(q('focus-capsule-panel')!.textContent).not.toContain('輪');
    expect(q('focus-capsule-end')!.textContent).toBe('結束並記錄');
    expect(q('focus-capsule-error')).toBeNull();
    at(3725); await act(async () => useFocusSessionStore.getState().tick());
    expect(q('focus-capsule-time')!.textContent).toBe('01:02:05');
    expect(q('focus-capsule')!.dataset.timerMode).toBe('countup');
  });

  it('capped at 4h: frozen at 04:00:00, cap text, no resume, only 結束並記錄', async () => {
    startCountup();
    at(COUNTUP_MAX_SECONDS + 600); useFocusSessionStore.getState().tick();
    expect(useFocusSessionStore.getState().status).toBe('paused');
    await render(); await open();
    expect(q('focus-capsule-time')!.textContent).toBe('04:00:00');
    expect(q('focus-capsule-panel')!.textContent).toContain('已達 4 小時');
    expect(q('focus-capsule-policy')!.textContent).toBe('已達 4 小時上限，已自動暫停');
    expect(q('focus-capsule-toggle')).toBeNull();
    expect(panelButtons().some((b) => b.textContent === '繼續')).toBe(false);
    expect(q('focus-capsule-end')!.textContent).toBe('結束並記錄');
  });

  it('pause then resume keeps elapsed time', async () => {
    startCountup();
    at(40); useFocusSessionStore.getState().tick();
    await render(); await open();
    await act(async () => q('focus-capsule-toggle')!.click());
    expect(useFocusSessionStore.getState().status).toBe('paused');
    expect(q('focus-capsule-toggle')!.textContent).toBe('繼續');
    at(500); await rerender();
    expect(q('focus-capsule-time')!.textContent).toBe('00:40');
    await act(async () => q('focus-capsule-toggle')!.click());
    at(510); await act(async () => useFocusSessionStore.getState().tick());
    expect(q('focus-capsule-time')!.textContent).toBe('00:50');
  });

  it('結束並記錄 writes one record, no Moon Dew, and the settlement card takes keyboard focus', async () => {
    startCountup();
    at(95); useFocusSessionStore.getState().tick();
    await render(true); await open();
    await act(async () => q('focus-capsule-end')!.click());
    expect(useAppStore.getState().focusSessionLog).toHaveLength(1);
    expect(useAppStore.getState().focusSessionLog[0].timerMode).toBe('countup');
    expect(useAppStore.getState().moonDewLedger).toHaveLength(0);
    const done = document.querySelector<HTMLButtonElement>('.focus-settlement-primary')!;
    expect(done.textContent).toBe('完成');
    expect(document.activeElement).toBe(done);
    expect(done.closest('[data-mobile-overlay-layer="focus-settlement"]')).not.toBeNull();
    await act(async () => done.click());
    expect(useFocusCareerStore.getState().pendingSettlement).toBeNull();
  });
});

describe('FocusCapsule — 正計時 restored from persisted storage (page reload)', () => {
  /** Keep what localStorage holds, wipe memory, then re-run both stores' persist merge, like a fresh page load. */
  async function reloadPage() {
    const keys = ['focus-session', 'lunartide-focus-career-v1'];
    const saved = keys.map((key) => [key, localStorage.getItem(key)] as const);
    useFocusSessionStore.setState(sessionInitial, true);
    useFocusCareerStore.setState(careerInitial, true);
    for (const [key, value] of saved) { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); }
    await useFocusSessionStore.persist.rehydrate();
    await useFocusCareerStore.persist.rehydrate();
  }

  it('a running 正計時 hydrated after a reload still opens the settlement card on 結束並記錄', async () => {
    startCountup();
    at(60); useFocusSessionStore.getState().tick();
    await reloadPage();
    at(3725);
    expect(useFocusSessionStore.getState().status).toBe('running');
    await render(true); await open();
    await act(async () => useFocusSessionStore.getState().tick());
    expect(q('focus-capsule-time')!.textContent).toBe('01:02:05');
    await act(async () => q('focus-capsule-end')!.click());
    expect(useAppStore.getState().focusSessionLog).toHaveLength(1);
    expect(useAppStore.getState().moonDewLedger).toHaveLength(0);
    const card = q('focus-settlement-sheet');
    expect(card).not.toBeNull();
    expect(q('focus-settlement-session-time')!.textContent).toMatch(/1/);
    expect(useFocusCareerStore.getState().pendingSettlement?.sessionFocusSeconds).toBe(3725);
    expect(document.activeElement).toBe(document.querySelector('.focus-settlement-primary'));
  });

  it('a paused 正計時 hydrated after a reload still opens the settlement card', async () => {
    startCountup();
    at(754); useFocusSessionStore.getState().tick();
    useFocusSessionStore.getState().pauseSession();
    await reloadPage();
    at(9000);
    expect(useFocusSessionStore.getState().status).toBe('paused');
    await render(true); await open();
    await act(async () => q('focus-capsule-end')!.click());
    expect(useAppStore.getState().focusSessionLog).toHaveLength(1);
    expect(useFocusCareerStore.getState().pendingSettlement?.sessionFocusSeconds).toBe(754);
    expect(q('focus-settlement-sheet')).not.toBeNull();
  });

  it('a hydrated 正計時 that reached the 4h cap while closed still opens the settlement card', async () => {
    startCountup();
    at(60); useFocusSessionStore.getState().tick();
    await reloadPage();
    at(COUNTUP_MAX_SECONDS + 900);
    await act(async () => useFocusSessionStore.getState().tick());
    expect(useFocusSessionStore.getState().status).toBe('paused');
    await render(true); await open();
    await act(async () => q('focus-capsule-end')!.click());
    expect(useFocusCareerStore.getState().pendingSettlement?.sessionFocusSeconds).toBe(COUNTUP_MAX_SECONDS);
    expect(q('focus-settlement-sheet')).not.toBeNull();
  });
});

describe('FocusCapsule — collapsing never hides a focused element', () => {
  const panel = () => q('focus-capsule-panel')!;
  it('open panel is interactive; closed panel is inert and carries no aria-hidden', async () => {
    startCountup(); at(40); useFocusSessionStore.getState().tick();
    await render();
    expect(panel().hasAttribute('inert')).toBe(true);
    expect(panel().hasAttribute('aria-hidden')).toBe(false);
    await open();
    expect(panel().hasAttribute('inert')).toBe(false);
    expect(panel().hasAttribute('aria-hidden')).toBe(false);
  });

  it('Escape returns keyboard focus to the pill in the same commit (before any hidden state)', async () => {
    startCountup(); at(40); useFocusSessionStore.getState().tick();
    await render(); await open();
    // Let the panel's focus-on-open requestAnimationFrame run. Advance exactly to the next fake frame:
    // a fixed advanceTimersByTime(20) is flaky because the fake clock is moved with setSystemTime()
    // to a date before the real install time, which makes the next-frame delay (16 - (now - start) % 16)
    // anywhere from 1 to 31 ms depending on the wall-clock millisecond the test started at.
    await act(async () => { await new Promise<void>((resolve) => { requestAnimationFrame(() => resolve()); vi.advanceTimersToNextFrame(); }); });
    q('focus-capsule-close')!.focus();
    expect(panel().contains(document.activeElement)).toBe(true);
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
    expect(panel().hasAttribute('inert')).toBe(true);
    expect(panel().contains(document.activeElement)).toBe(false);
    expect(document.activeElement).toBe(q('route-focus-status'));
  });

  it('the × button and the timeline link also hand focus back to the pill', async () => {
    startCountup(); at(40); useFocusSessionStore.getState().tick();
    await render(); await open();
    q('focus-capsule-close')!.focus();
    await act(async () => q('focus-capsule-close')!.click());
    expect(document.activeElement).toBe(q('route-focus-status'));
    await open();
    q('focus-capsule-history')!.focus();
    await act(async () => q('focus-capsule-history')!.click());
    expect(panel().contains(document.activeElement)).toBe(false);
    expect(document.activeElement).toBe(q('route-focus-status'));
  });

  it('no aria-hidden is ever set on a subtree that holds focus while collapsing', async () => {
    startCountup(); at(40); useFocusSessionStore.getState().tick();
    await render(); await open();
    q('focus-capsule-close')!.focus();
    const violations: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const r of records) {
        const el = r.target as HTMLElement;
        if (r.attributeName === 'aria-hidden' && el.getAttribute('aria-hidden') === 'true' && el.contains(document.activeElement)) violations.push(el.className);
      }
    });
    observer.observe(container, { attributes: true, subtree: true, attributeFilter: ['aria-hidden'] });
    await act(async () => q('focus-capsule-close')!.click());
    await act(async () => {});
    expect(violations).toEqual([]);
    observer.disconnect();
  });
});

describe('FocusCapsule — links', () => {
  it('replaces 專注統計 with 時間線紀錄 → /tidewatch?shelf=timeline&filter=focus; 完整設定 unchanged', async () => {
    startCountup();
    at(31); useFocusSessionStore.getState().tick();
    await render(); await open();
    expect(panelButtons().some((b) => b.textContent === '專注統計')).toBe(false);
    await act(async () => q('focus-capsule-history')!.click());
    expect(q('where')!.textContent).toBe('/tidewatch?shelf=timeline&filter=focus');
    expect(useFocusSessionStore.getState().status).toBe('running');
    await open();
    await act(async () => q('focus-capsule-settings')!.click());
    expect(q('where')!.textContent).toBe('/tidewatch?shelf=focus');
  });

  it('renders exactly one focus pill in the header', async () => {
    startCountup();
    await render();
    expect(document.querySelectorAll('[data-testid="route-focus-status"]')).toHaveLength(1);
  });
});
