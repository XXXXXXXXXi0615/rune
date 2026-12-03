import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { TidewatchPage } from '@/pages/TidewatchPage';
import { TopIslandHost } from '@/components/layout/TopIslandHost';
import { FocusCapsule } from '@/components/layout/FocusCapsule';
import { RouteStatusIsland } from '@/components/layout/RouteStatusIsland';
import { FocusSurfaceRouteDismiss } from '@/components/layout/FocusSurfaceRouteDismiss';
import { ClawdPactWindow } from '@/components/layout/ClawdPactWindow';
import { useFocusSessionStore } from '@/store/useFocusSessionStore';
import { useFocusWindowStore } from '@/store/useFocusWindowStore';
import { useFocusIslandStore } from '@/store/useFocusIslandStore';
import { useTideboundDraftStore } from '@/store/useTideboundDraftStore';
import { readFileSync } from 'node:fs';
import path from 'node:path';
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

function Harness() {
  const navigate = useNavigate();
  const location = useLocation();
  const island = useFocusIslandStore(state => state.state);
  return <><FocusSurfaceRouteDismiss /><TopIslandHost /><div id="app"><div className="app-workspace">
    <RouteStatusIsland showLauncher={false} />
    <output data-testid="qa-location">{location.search}</output>
    <FocusCapsule />
    <button onClick={() => navigate('/other')}>QA leave route</button>
    <button onClick={() => navigate('/tidewatch?shelf=focus')}>QA terminal focus</button>
    <Routes><Route path="/tidewatch" element={<TidewatchPage />} /><Route path="/other" element={<p>Other page</p>} /></Routes>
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
async function mount(url = '/tidewatch?shelf=focus') {
  await act(async () => root.render(<MemoryRouter initialEntries={[url]}><Harness /></MemoryRouter>));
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
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('terminal embedded focus workspace', () => {
  it('fifth shelf embeds real controls and retains the collapsed engineering / roadmap / agent content', async () => {
    await mount('/tidewatch');
    const shelves = [...document.querySelectorAll('.terminal-shelf-items button')];
    expect(shelves).toHaveLength(5); expect(shelves[4]?.textContent).toBe('專注鐘');
    await press('專注鐘', '.terminal-shelf-items button');
    expect(document.querySelector('[data-testid="terminal-focus-workspace"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="focus-floating-window"]')).toBeNull();
    const details = document.querySelector('[data-testid="terminal-engineering-info"]');
    if (!(details instanceof HTMLDetailsElement)) throw new Error('engineering content lost');
    expect(details.open).toBe(false);
    await press('工程資訊', '[data-testid="terminal-engineering-info"] > summary');
    expect(details.open).toBe(true);
    expect(details.textContent).toContain('資料說明');
    expect(details.querySelector('[data-testid="development-roadmap"]')).not.toBeNull();
    const agent = document.getElementById('tidewatch-agent-tab');
    if (!agent) throw new Error('missing actor tab');
    await act(async () => agent.click());
    expect(document.querySelector('[data-testid="terminal-engineering-info"] .tw-agent-panel')).not.toBeNull();
    expect(useFocusSessionStore.getState().status).toBe('idle');
  });
  it('starts from inline setup, preserves paused state across shelves, resumes and explicitly ends once', async () => {
    await mount(); await press('開始這一輪');
    expect(useFocusSessionStore.getState().task).toBe('Synthetic terminal start');
    expect(useFocusSessionStore.getState().status).toBe('running');
    await advance(65000); await press('暫停', '.terminal-focus-shell button');
    const before = identity(); const remaining = useFocusSessionStore.getState().remainingSeconds;
    await press('今天', '.terminal-shelf-items button'); await advance(5000);
    await press('專注鐘', '.terminal-shelf-items button');
    expect(identity()).toEqual(before); expect(useFocusSessionStore.getState().status).toBe('paused');
    expect(useFocusSessionStore.getState().remainingSeconds).toBe(remaining);
    await press('繼續', '.terminal-focus-shell button');
    expect(useFocusSessionStore.getState().status).toBe('running');
    await press('結束', '.terminal-focus-shell button');
    expect(document.querySelector('.tb-report-options')).not.toBeNull();
    await press('跳過', '.terminal-focus-shell button');
    expect(useFocusSessionStore.getState().status).toBe('idle');
    expect(useFocusSessionStore.getState().lastSettlement).not.toBeNull();
    const closedEffects = effects(); const result = useFocusSessionStore.getState().lastSettlement;
    await press('今天', '.terminal-shelf-items button'); await press('專注鐘', '.terminal-shelf-items button');
    expect(effects()).toBe(closedEffects); expect(useFocusSessionStore.getState().lastSettlement).toEqual(result);
  });
  it('route changes and capsule full-settings keep one ticking session and no floating duplicate', async () => {
    start(); const before = identity(); const beforeEffects = effects();
    const intervals = vi.spyOn(window, 'setInterval');
    await mount(); await advance(3000);
    expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(3);
    await press('QA leave route'); await advance(2000); await press('QA terminal focus');
    expect(identity()).toEqual(before); expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(5);
    const capsule = document.querySelector('[data-testid="route-focus-status"]');
    if (!(capsule instanceof HTMLElement)) throw new Error('missing capsule');
    await act(async () => capsule.click()); await press('完整設定');
    expect(document.querySelectorAll('[data-testid="terminal-focus-workspace"]')).toHaveLength(1);
    expect(document.querySelector('[data-testid="focus-floating-window"]')).toBeNull();
    expect(document.querySelector('[data-testid="tidebound-quick-panel"]')).toBeNull();
    expect(identity()).toEqual(before); expect(effects()).toBe(beforeEffects);
    expect(intervals.mock.calls.filter(call => call[1] === 1000)).toHaveLength(1);
    intervals.mockRestore();
  });
  it('capsule history navigation updates an already mounted idle workspace without starting a timer', async () => {
    await mount(); const beforeEffects = effects();
    await act(async () => { window.dispatchEvent(new CustomEvent('tidebound:open-quick')); });
    await press('時間線紀錄', '[data-testid="tidebound-quick-panel"] button');
    expect(document.querySelector('[data-testid="terminal-timeline"]')).not.toBeNull();
    expect(document.querySelectorAll('[data-testid="terminal-focus-workspace"]')).toHaveLength(0);
    expect(document.querySelector('[data-testid="focus-floating-window"]')).toBeNull();
    expect(useFocusSessionStore.getState().status).toBe('idle'); expect(effects()).toBe(beforeEffects);
  });
  it('existing terminal commands can leave the focus deep link and the capsule can reopen it', async () => {
    start(); await mount(); const before = identity();
    const input = document.querySelector('.terminal-command input');
    if (!(input instanceof HTMLInputElement)) throw new Error('missing terminal command');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '/today');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => input.form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(document.querySelector('[data-testid="terminal-focus-workspace"]')).toBeNull();
    await act(async () => { window.dispatchEvent(new CustomEvent('tidebound:open-quick')); });
    await press('完整設定');
    expect(document.querySelector('[data-testid="terminal-focus-workspace"]')).not.toBeNull();
    expect(identity()).toEqual(before);
  });
  it('already-mounted running session switches to timeline history from capsule without stopping timer, and returns cleanly', async () => {
    start();
    const before = identity();
    const beforeEffects = effects();
    await mount();
    await advance(3000);
    expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(3);

    const capsule = document.querySelector('[data-testid="route-focus-status"]');
    if (!(capsule instanceof HTMLElement)) throw new Error('missing capsule');
    await act(async () => capsule.click());
    await press('時間線紀錄', '[data-testid="focus-capsule-panel"] button');

    expect(document.querySelector('[data-testid="terminal-timeline"]')).not.toBeNull();
    expect(document.querySelector('.terminal-timeline h2')?.textContent).toBe('時間線');
    expect(document.querySelector('[data-testid="focus-floating-window"]')).toBeNull();
    expect(document.querySelector('[data-testid="tidebound-quick-panel"]')).toBeNull();
    expect(identity()).toEqual(before);
    expect(useFocusSessionStore.getState().status).toBe('running');
    expect(effects()).toBe(beforeEffects);

    await advance(2000);
    expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(5);

    await press('專注鐘', '.terminal-shelf button');
    expect(document.querySelector('[data-testid="terminal-timeline"]')).toBeNull();
    expect(document.querySelector('[data-testid="terminal-focus-workspace"]')).not.toBeNull();
    expect(useFocusSessionStore.getState().status).toBe('running');
    expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(5);

    const capsuleAgain = document.querySelector('[data-testid="route-focus-status"]');
    if (!(capsuleAgain instanceof HTMLElement)) throw new Error('missing capsule');
    await act(async () => capsuleAgain.click());
    await press('時間線紀錄', '[data-testid="focus-capsule-panel"] button');
    expect(document.querySelector('[data-testid="terminal-timeline"]')).not.toBeNull();

    const capsuleBack = document.querySelector('[data-testid="route-focus-status"]');
    if (!(capsuleBack instanceof HTMLElement)) throw new Error('missing capsule');
    await act(async () => capsuleBack.click());
    await press('完整設定', '[data-testid="focus-capsule-panel"] button');
    expect(document.querySelector('[data-testid="terminal-timeline"]')).toBeNull();
    expect(identity()).toEqual(before);
    expect(useFocusSessionStore.getState().status).toBe('running');
    expect(effects()).toBe(beforeEffects);
  });
  it('off-route capsule history opens timeline for running, paused, and settled sessions without altering state', async () => {
    start();
    const before = identity();
    const beforeEffects = effects();
    await mount('/other');
    await advance(4000);

    const capsuleRunning = document.querySelector('[data-testid="route-focus-status"]');
    if (!(capsuleRunning instanceof HTMLElement)) throw new Error('missing capsule');
    await act(async () => capsuleRunning.click());
    await press('時間線紀錄', '[data-testid="focus-capsule-panel"] button');
    expect(document.querySelector('[data-testid="terminal-timeline"]')).not.toBeNull();
    expect(identity()).toEqual(before);
    expect(useFocusSessionStore.getState().status).toBe('running');
    await advance(2000);
    expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(6);

    await act(async () => useFocusSessionStore.getState().pauseSession());
    await press('QA leave route');
    await advance(3000);
    const capsulePaused = document.querySelector('[data-testid="route-focus-status"]');
    if (!(capsulePaused instanceof HTMLElement)) throw new Error('missing capsule');
    await act(async () => capsulePaused.click());
    await press('時間線紀錄', '[data-testid="focus-capsule-panel"] button');
    expect(document.querySelector('[data-testid="terminal-timeline"]')).not.toBeNull();
    expect(useFocusSessionStore.getState().status).toBe('paused');
    expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(6);
    await press('專注鐘', '.terminal-shelf button');
    expect(document.querySelector('[data-testid="terminal-timeline"]')).toBeNull();
    expect(useFocusSessionStore.getState().status).toBe('paused');

    await act(async () => useFocusSessionStore.getState().resumeSession());
    await advance(60000);
    await act(async () => useFocusSessionStore.getState().completeSession());
    const settled = useFocusSessionStore.getState().lastSettlement;
    expect(settled).not.toBeNull();
    const settledEffects = effects();
    await press('QA leave route');
    await act(async () => { window.dispatchEvent(new CustomEvent('tidebound:open-quick')); });
    await press('時間線紀錄', '[data-testid="tidebound-quick-panel"] button');
    expect(document.querySelector('[data-testid="terminal-timeline"]')).not.toBeNull();
    expect(useFocusSessionStore.getState().lastSettlement).toEqual(settled);
    expect(effects()).toBe(settledEffects);
    await press('專注鐘', '.terminal-shelf button');
    expect(document.querySelector('[data-testid="terminal-timeline"]')).toBeNull();
    expect(effects()).toBe(settledEffects);
    expect(beforeEffects).not.toBeNull();
  });
  it('compatibility open commands cannot layer the old floater over the terminal workspace', async () => {
    start(); await mount(); const before = identity(); const beforeEffects = effects();
    await act(async () => { useFocusWindowStore.getState().openWindow(); useFocusIslandStore.getState().showWindow(); });
    expect(document.querySelector('[data-testid="focus-floating-window"]')).toBeNull();
    expect(document.querySelectorAll('[data-testid="terminal-focus-workspace"]')).toHaveLength(1);
    expect(identity()).toEqual(before); expect(effects()).toBe(beforeEffects);
  });
  it('completed settlement, history and leaving the embedded view do not re-award', async () => {
    start(); await mount(); await advance(65000);
    await act(async () => useFocusSessionStore.getState().completeSession());
    const result = useFocusSessionStore.getState().lastSettlement; const beforeEffects = effects();
    await press('查看紀錄', '.terminal-focus-shell button');
    expect(document.querySelector('[data-testid="terminal-timeline"]')).not.toBeNull();
    await press('QA leave route'); await press('QA terminal focus');
    expect(useFocusSessionStore.getState().lastSettlement).toEqual(result); expect(effects()).toBe(beforeEffects);
    await press('關閉', '.terminal-focus-shell .tidebound-footer button');
    expect(document.querySelector('[data-testid="terminal-focus-section"]')).toBeNull();
    expect(effects()).toBe(beforeEffects);
  });
  it.each(['focus', 'more'])('legacy %s statistics links resolve to all-date timeline history without writes or a second clock', async shelf => {
    start(); await act(async () => useFocusSessionStore.getState().pauseSession());
    const before = identity(); const beforeEffects = effects();
    await mount(`/tidewatch?shelf=${shelf}&focusView=statistics`);
    expect(document.querySelector('[data-testid="terminal-timeline"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="terminal-focus-workspace"]')).toBeNull();
    expect(document.querySelector('.tb-stats-body')).toBeNull();
    expect(document.querySelector('[data-testid="qa-location"]')?.textContent).toContain('shelf=timeline');
    expect(document.querySelector('[data-testid="qa-location"]')?.textContent).toContain('filter=focus');
    expect(document.querySelector('[data-testid="qa-location"]')?.textContent).not.toContain('focusView');
    expect(identity()).toEqual(before); expect(effects()).toBe(beforeEffects);
    expect(useFocusSessionStore.getState().status).toBe('paused');
    await press('專注鐘', '.terminal-shelf button');
    expect(document.querySelector('[data-testid="terminal-focus-workspace"]')).not.toBeNull();
    expect(identity()).toEqual(before); expect(useFocusSessionStore.getState().status).toBe('paused');
  });
  it('legacy statistics event navigates to history instead of mounting analytics', async () => {
    start(); await mount(); const before = identity(); const beforeEffects = effects();
    await act(async () => { window.dispatchEvent(new CustomEvent('tidebound:open-statistics')); });
    expect(document.querySelector('[data-testid="terminal-timeline"]')).not.toBeNull();
    expect(document.querySelector('.tb-stats-body')).toBeNull();
    expect(identity()).toEqual(before); expect(effects()).toBe(beforeEffects);
  });
  it('terminal header history entry opens the unified timeline and retains collapsed engineering info on return', async () => {
    await mount();
    expect(document.querySelector('[data-testid="terminal-engineering-info"]')?.hasAttribute('open')).toBe(false);
    await press('時間線', '.terminal-focus-shell button');
    expect(document.querySelector('[data-testid="terminal-timeline"]')).not.toBeNull();
    expect(document.querySelector('.terminal-filter button[aria-pressed="true"]')?.textContent).toBe('專注');
    await press('專注鐘', '.terminal-shelf button');
    expect(document.querySelector('[data-testid="terminal-engineering-info"]')?.hasAttribute('open')).toBe(false);
  });
  it('legacy more deep link remains compatible, while unknown shelf input creates no session', async () => {
    await mount('/tidewatch?shelf=more');
    expect(document.querySelector('[data-testid="terminal-focus-workspace"]')).not.toBeNull();
    expect(useFocusSessionStore.getState().status).toBe('idle');
  });
  it('unknown shelf query does not activate focus or create a session', async () => {
    await mount('/tidewatch?shelf=unknown');
    expect(document.querySelector('[data-testid="terminal-focus-workspace"]')).toBeNull();
    expect(useFocusSessionStore.getState().status).toBe('idle');
  });
  it('keeps focus and timeline titles below an opaque stuck shelf instead of leaking through it', async () => {
    const css = readFileSync(path.join(process.cwd(), 'src/pages/TidewatchTerminal.css'), 'utf8');
    expect(css).toMatch(/scroll-padding-top:\s*72px/);
    expect(css).not.toMatch(/\.terminal-shelf\[data-stuck='true'\]\s*\{\s*background:\s*transparent/);
    expect(css).toMatch(/\.terminal-shelf\[data-stuck='true'\]\s*\{\s*background:\s*var\(--bg\)/);
    expect(css).toMatch(/\.terminal-page \.terminal-shelf\[data-stuck='true'\]\s*\{\s*background:\s*var\(--bg\)/);
    expect(css).toMatch(/\.terminal-focus-heading,[\s\S]*\.terminal-timeline-chrome,[\s\S]*position:\s*sticky;[\s\S]*top:\s*var\(--terminal-shelf-height, 72px\)/);
    await mount();
    const heading = document.querySelector('.terminal-focus-heading');
    expect(heading).not.toBeNull();
    expect(getComputedStyle(heading!).display).toBe('block');
    await press('時間線', '.terminal-shelf-items button');
    const chrome = document.querySelector('.terminal-timeline-chrome');
    expect(chrome?.querySelector('header')).not.toBeNull();
    expect(chrome?.querySelector('.terminal-filter')).not.toBeNull();
  });
});
