import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BrowserRouter, Routes, Route, useNavigate } from 'react-router-dom';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { TidewatchPage } from '@/pages/TidewatchPage';
import { TopIslandHost } from '@/components/layout/TopIslandHost';
import { FocusSurfaceRouteDismiss } from '@/components/layout/FocusSurfaceRouteDismiss';
import { ClawdPactWindow } from '@/components/layout/ClawdPactWindow';
import { useFocusSessionStore } from '@/store/useFocusSessionStore';
import { useFocusWindowStore } from '@/store/useFocusWindowStore';
import { useFocusIslandStore } from '@/store/useFocusIslandStore';
import { useTideboundDraftStore } from '@/store/useTideboundDraftStore';
import { useAppStore } from '@/store/useAppStore';

// Unrelated telemetry / IndexedDB reads are bounded; focus stores, actions and ticker are real.
vi.mock('@/components/music/MusicIsland', () => ({ MusicIsland: () => null }));
vi.mock('@/features/tidewatch/repository', async importOriginal => ({
  ...await importOriginal<typeof import('@/features/tidewatch/repository')>(),
  loadActivityTraceSnapshot: async () => ({ events: [], aggregates: [], legacyCount: 0 }),
  loadReviewPreferences: async () => undefined, loadConsequencePreferences: async () => undefined,
  loadAllReviewRecords: async () => [], loadAllConsequences: async () => [],
}));
vi.mock('@/features/tidewatch/liveTelemetry', async importOriginal => ({ ...await importOriginal<typeof import('@/features/tidewatch/liveTelemetry')>(), connectLiveTelemetry: () => () => {} }));
vi.mock('@/features/tidewatch/terminalEvents', async importOriginal => ({
  ...await importOriginal<typeof import('@/features/tidewatch/terminalEvents')>(),
  readTerminalEvents: async () => [], readTerminalWallpaper: async () => undefined,
  onTerminalEventsChanged: () => () => {},
}));

function Destination() {
  useLayoutEffect(() => { document.querySelector<HTMLElement>('[data-testid="destination-heading"]')?.focus(); }, []);
  return <h1 tabIndex={-1} data-testid="destination-heading">Other page</h1>;
}
// The header pill moved into the inline FocusCapsule (launcher-only RouteStatusIsland). The legacy quick dialog
// is still opened by showExpanded()/`tidebound:open-quick`; this opener stands in for those entry points.
function Harness() {
  const navigate = useNavigate();
  const island = useFocusIslandStore(state => state.state);
  return <><FocusSurfaceRouteDismiss /><TopIslandHost /><div id="app"><div className="app-workspace">
    <button type="button" data-testid="quick-dialog-opener" onClick={() => useFocusIslandStore.getState().showExpanded()}>開啟 TIDEBOUND</button>
    <button onClick={() => navigate('/other')}>QA leave route</button>
    <button onClick={() => navigate('/tidewatch?shelf=focus')}>QA terminal focus</button>
    <Routes><Route path="/tidewatch" element={<TidewatchPage />} /><Route path="/other" element={<><p>Other page</p><button type="button" data-testid="background-tab-btn" onClick={() => { (window as unknown as { __bgClicks?: number }).__bgClicks = ((window as unknown as { __bgClicks?: number }).__bgClicks ?? 0) + 1; }}>背景頁籤</button></>} /><Route path="/route-change" element={<Destination />} /></Routes>
  </div></div>{island === 'window' && <ClawdPactWindow />}</>;
}
let root: Root;
let container: HTMLDivElement;
function identity() {
  const s = useFocusSessionStore.getState();
  return { id: s.sessionId, task: s.task, started: s.startedAt, end: s.endAt, round: s.currentRound, rounds: s.rounds };
}
function effects() {
  const a = useAppStore.getState(); return JSON.stringify({ log: a.focusSessionLog, ledger: a.moonDewLedger });
}
async function press(text: string, selector = 'button') {
  const node = [...document.querySelectorAll(selector)].find(n => n.textContent?.trim() === text);
  if (!(node instanceof HTMLElement)) throw new Error(`Missing ${selector}: ${text}`);
  await act(async () => node.click());
}
async function mount(url = '/other') {
  window.history.replaceState(null, '', url);
  await act(async () => root.render(<BrowserRouter><Harness /></BrowserRouter>));
}
async function advance(ms: number) { await act(async () => { vi.advanceTimersByTime(ms); }); }
function start() {
  useFocusSessionStore.getState().startSession({ task: 'Synthetic same-session terminal', durationMinutes: 25, restMinutes: 5, rounds: 2 });
}
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-25T04:00:00+08:00'));
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({ matches: false, media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } }));
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  localStorage.clear(); useFocusSessionStore.getState().resetSession(); useFocusWindowStore.getState().closeWindow();
  useAppStore.setState({ language: 'zh-TW', focusSessionLog: [], moonDewLedger: [] });
  useTideboundDraftStore.getState().setDraft({ task: 'Synthetic terminal start', durationMinutes: 25, rounds: 2, selectedRoom: 'computer' });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });


async function openCapsule() {
  const opener = document.querySelector('[data-testid="quick-dialog-opener"]');
  if (!(opener instanceof HTMLElement)) throw new Error('missing capsule');
  await act(async () => { opener.focus(); opener.click(); });
  return opener;
}
function closeButton() {
  const button = document.querySelector('[aria-label="關閉 TIDEBOUND 快捷面板"]');
  if (!(button instanceof HTMLButtonElement)) throw new Error('missing close button');
  return button;
}
function dialog() { return document.querySelector('[data-testid="tidebound-quick-panel"]'); }

describe('focus capsule glass dialog: real browser routing, overlay and stores', () => {
  it('focus moves before aria-hidden, X dismisses only and returns focus to opener', async () => {
    start(); await mount(); const before = identity(); const beforeEffects = effects();
    const workspace = document.querySelector('.app-workspace');
    if (!(workspace instanceof HTMLElement)) throw new Error('workspace missing');
    const originalSet = workspace.setAttribute.bind(workspace);
    const hiding = vi.spyOn(workspace, 'setAttribute').mockImplementation((name, value) => {
      if (name === 'aria-hidden' && value === 'true') expect(document.activeElement).toBe(closeButton());
      originalSet(name, value);
    });
    const opener = await openCapsule();
    expect(dialog()?.getAttribute('role')).toBe('dialog');
    expect(dialog()?.getAttribute('aria-modal')).toBe('true');
    const title = dialog()?.getAttribute('aria-labelledby');
    expect(title && document.getElementById(title)?.textContent).toContain('專注中');
    expect(document.activeElement).toBe(closeButton());
    expect(getComputedStyle(closeButton()).width).toBe('44px');
    expect(getComputedStyle(closeButton()).height).toBe('44px');
    expect(workspace.hasAttribute('inert')).toBe(true);
    await advance(3000);
    await act(async () => closeButton().click());
    expect(dialog()).toBeNull(); expect(document.activeElement).toBe(opener);
    expect(workspace.hasAttribute('inert')).toBe(false);
    expect(workspace.hasAttribute('aria-hidden')).toBe(false);
    await advance(2000);
    expect(identity()).toEqual(before); expect(effects()).toBe(beforeEffects);
    expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(5);
    hiding.mockRestore();
  });
  it.each(['running', 'paused'])('%s: Escape and backdrop dismiss only; inside pointer does not', async mode => {
    start(); if (mode === 'paused') useFocusSessionStore.getState().pauseSession();
    await mount(); const before = identity(); const remaining = useFocusSessionStore.getState().remainingSeconds;
    const beforeEffects = effects(); const opener = await openCapsule();
    await act(async () => dialog()?.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(dialog()).not.toBeNull();
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(dialog()).toBeNull(); expect(document.activeElement).toBe(opener);
    await openCapsule();
    (window as unknown as { __bgClicks?: number }).__bgClicks = 0;
    const backgroundTab = document.querySelector('[data-testid="background-tab-btn"]');
    if (!(backgroundTab instanceof HTMLButtonElement)) throw new Error('background tab missing');
    const backdrop = document.querySelector('.tidebound-quick-overlay');
    if (!(backdrop instanceof HTMLElement)) throw new Error('backdrop missing');
    // Dragging out from inside the dialog onto the backdrop must not dismiss.
    await act(async () => {
      dialog()?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      backdrop.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
      backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    });
    expect(dialog()).not.toBeNull();
    // Real tap/click sequence on backdrop: pointerdown must keep overlay mounted & workspace inert until click completes.
    await act(async () => {
      backdrop.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    });
    expect(dialog()).not.toBeNull();
    expect(document.querySelector('.app-workspace')?.hasAttribute('inert')).toBe(true);
    await act(async () => {
      backdrop.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
      // If pointerdown had unmounted early, a browser hit-test on click would land on the background button; here overlay still captures it.
      expect(document.querySelector('.tidebound-quick-overlay')).toBe(backdrop);
      backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect((window as unknown as { __bgClicks?: number }).__bgClicks).toBe(0);
    await advance(4000); await openCapsule();
    expect(identity()).toEqual(before); expect(effects()).toBe(beforeEffects);
    expect(useFocusSessionStore.getState().status).toBe(mode);
    expect(useFocusSessionStore.getState().remainingSeconds).toBe(remaining - (mode === 'running' ? 4 : 0));
  });
  it('Tab/Shift+Tab stay inside the dialog, including attempted background focus', async () => {
    start(); await mount(); await openCapsule(); const first = closeButton();
    const buttons = dialog()?.querySelectorAll('button'); const last = buttons?.item((buttons?.length ?? 1) - 1);
    if (!(last instanceof HTMLButtonElement)) throw new Error('last button missing');
    await act(async () => { first.focus(); first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })); });
    expect(document.activeElement).toBe(last);
    await act(async () => last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })));
    expect(document.activeElement).toBe(first);
    const background = document.querySelector('[data-testid="quick-dialog-opener"]');
    if (!(background instanceof HTMLElement)) throw new Error('background missing');
    await act(async () => background.focus()); expect(document.activeElement).toBe(first);
  });
  it('route change dismisses without restoring focus over the destination or interrupting ticking', async () => {
    start(); await mount(); const before = identity(); await openCapsule();
    await act(async () => {
      window.history.pushState(null, '', '/route-change');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(document.querySelector('[data-testid="destination-heading"]'));
    await advance(2000);
    expect(document.activeElement).toBe(document.querySelector('[data-testid="destination-heading"]'));
    expect(identity()).toEqual(before); expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(2);
  });
  it.each(['完整設定', '時間線紀錄'])('capsule %s navigates to the existing terminal session and releases modal inert', async entry => {
    start(); await mount(); const before = identity(); await openCapsule();
    await press(entry, '[data-testid="tidebound-quick-panel"] button');
    expect(window.location.pathname).toBe('/tidewatch');
    expect(new URLSearchParams(window.location.search).get('shelf')).toBe(entry === '時間線紀錄' ? 'timeline' : 'focus');
    expect(new URLSearchParams(window.location.search).get('focusView')).toBeNull();
    expect(new URLSearchParams(window.location.search).get('filter')).toBe(entry === '時間線紀錄' ? 'focus' : null);
    expect(document.querySelectorAll('[data-testid="terminal-focus-workspace"]')).toHaveLength(entry === '時間線紀錄' ? 0 : 1);
    expect(!!document.querySelector('[data-testid="terminal-timeline"]')).toBe(entry === '時間線紀錄');
    expect(dialog()).toBeNull(); expect(document.querySelector('.app-workspace')?.hasAttribute('inert')).toBe(false);
    expect(document.querySelector('[data-testid="focus-floating-window"]')).toBeNull();
    await advance(3000); expect(identity()).toEqual(before);
    expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(3);
  });
  it('idle controls start once; modal close and reopen keep that session', async () => {
    await mount(); await act(async () => { window.dispatchEvent(new CustomEvent('tidebound:open-quick')); });
    expect(document.querySelector('[data-testid="tidebound-idle-controls"]')).not.toBeNull();
    expect(useFocusSessionStore.getState().status).toBe('idle');
    expect(dialog()?.querySelectorAll('input')).toHaveLength(1);
    expect(dialog()?.querySelectorAll('.tidebound-quick-presets button')).toHaveLength(4);
    await press('開始這一輪', '[data-testid="tidebound-quick-panel"] button');
    const before = identity(); expect(before.id).not.toBeNull();
    await act(async () => closeButton().click()); await advance(2000); await openCapsule();
    expect(identity()).toEqual(before); expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(2);
  });
  it('intentional pause/resume and explicit quick end keep their existing semantics', async () => {
    start(); await mount(); await openCapsule(); const originalId = identity().id;
    await advance(2000); await press('暫停', '[data-testid="tidebound-quick-panel"] button');
    const paused = identity(); await advance(5000);
    expect(identity()).toEqual(paused); expect(useFocusSessionStore.getState().status).toBe('paused');
    await press('恢復', '[data-testid="tidebound-quick-panel"] button');
    expect(identity().id).toBe(originalId); expect(useFocusSessionStore.getState().status).toBe('running');
    await advance(63000); await press('結束這一輪', '[data-testid="tidebound-quick-panel"] button');
    expect(useFocusSessionStore.getState().status).toBe('idle');
    expect(useFocusSessionStore.getState().lastSettlement?.outcome).toBe('abandoned');
    expect(useAppStore.getState().focusSessionLog).toHaveLength(1);
    const beforeEffects = effects(); await act(async () => closeButton().click());
    expect(effects()).toBe(beforeEffects);
  });
});
