import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useNavigate, useLocation } from 'react-router-dom';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { ClawdPactWindow } from './ClawdPactWindow';
import { TerminalFocusSection } from '@/components/tidewatch/TerminalFocusSection';
import { TopIslandHost } from './TopIslandHost';
import { FocusSurfaceRouteDismiss } from './FocusSurfaceRouteDismiss';
import { useFocusWindowStore } from '@/store/useFocusWindowStore';
import { useFocusIslandStore } from '@/store/useFocusIslandStore';
import { useFocusSessionStore } from '@/store/useFocusSessionStore';
import { useAppStore } from '@/store/useAppStore';

vi.mock('@/components/music/MusicIsland', () => ({ MusicIsland: () => null }));

// The header pill moved into the inline FocusCapsule (launcher-only RouteStatusIsland). The legacy quick dialog
// is still opened by showExpanded()/`tidebound:open-quick`; this opener stands in for those entry points.
function Harness() {
  const navigate = useNavigate();
  const location = useLocation();
  const island = useFocusIslandStore(s => s.state);
  return <><FocusSurfaceRouteDismiss /><TopIslandHost /><button type="button" data-testid="quick-dialog-opener" onClick={() => useFocusIslandStore.getState().showExpanded()}>開啟 TIDEBOUND</button>
    <output data-testid="qa-history-route">{location.pathname}{location.search}</output>
    <button onClick={() => navigate('/other')}>other route</button>
    <button onClick={() => navigate(-1)}>back route</button>
    <button onClick={() => { useFocusWindowStore.getState().openWindow(); useFocusIslandStore.getState().showWindow(); }}>reopen window</button>
    {island === 'window' && <ClawdPactWindow />}
    {location.pathname === '/tidewatch' && new URLSearchParams(location.search).get('shelf') !== 'timeline' && <TerminalFocusSection onClose={() => navigate('/')}>{null}</TerminalFocusSection>}
  </>;
}
let container: HTMLDivElement;
let root: Root;
function button(selector: string) {
  const element = document.querySelector(selector);
  if (!(element instanceof HTMLButtonElement)) throw new Error(`Missing button ${selector}`);
  return element;
}
async function click(selector: string) { await act(async () => button(selector).click()); }
async function advance(ms: number) { await act(async () => { vi.advanceTimersByTime(ms); }); }
function identity() {
  const s = useFocusSessionStore.getState();
  return { id: s.sessionId, task: s.task, start: s.startedAt, deadline: s.endAt, round: s.currentRound, rounds: s.rounds, linked: s.linkedQuestId };
}
function effects() {
  const a = useAppStore.getState();
  return JSON.stringify({ log: a.focusSessionLog, ledger: a.moonDewLedger });
}
async function mount(status: 'running' | 'paused' = 'running') {
  useFocusSessionStore.getState().startSession({ durationMinutes: 25, restMinutes: 5, rounds: 2, task: 'Synthetic dismiss QA' });
  if (status === 'paused') useFocusSessionStore.getState().pauseSession();
  useFocusWindowStore.getState().openWindow();
  useFocusIslandStore.getState().showWindow();
  await act(async () => root.render(<MemoryRouter><div id="app"><div className="app-workspace" /></div><Harness /></MemoryRouter>));
}

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-25T01:00:00+08:00'));
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false, media: query, onchange: null,
    addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
  }));
  Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
  localStorage.clear();
  useFocusSessionStore.getState().resetSession();
  useFocusWindowStore.getState().closeWindow();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.useRealTimers(); });

describe('focus dismissal preserves the single real session', () => {
  it('running X closes only UI, global tick continues, reopening keeps deadline and identity', async () => {
    await mount(); await advance(2000);
    const before = identity(); const sideEffects = effects();
    const elapsed = useFocusSessionStore.getState().elapsedFocusSeconds;
    await click('[data-testid="focus-window-close"]');
    expect(document.querySelector('.tidebound-window')).toBeNull();
    expect(useFocusSessionStore.getState().status).toBe('running');
    expect(identity()).toEqual(before); expect(effects()).toBe(sideEffects);
    await advance(5000);
    expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(elapsed + 5);
    await click('[data-testid="quick-dialog-opener"]');
    expect(document.querySelector('.tidebound-quick-time')?.textContent).toBe('24:53');
    const full = [...document.querySelectorAll('button')].find(b => b.textContent === '完整設定');
    if (!full) throw new Error('missing full settings');
    await act(async () => full.click());
    expect(document.querySelector('[data-testid="tidebound-quick-panel"]')).toBeNull();
    expect(document.querySelector('[data-testid="terminal-focus-workspace"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="focus-floating-window"]')).toBeNull();
    expect(identity()).toEqual(before);
    expect(useFocusSessionStore.getState().remainingSeconds).toBe(1493);
  });
  it('red traffic control dismisses without confirmation or settlement', async () => {
    await mount(); const before = identity(); const sideEffects = effects();
    await click('.tb-traffic-btn--close');
    expect(document.querySelector('.tidebound-window')).toBeNull();
    expect(useFocusSessionStore.getState().status).toBe('running');
    expect(identity()).toEqual(before); expect(effects()).toBe(sideEffects);
  });
  it('paused X and reopening preserve remaining time without resuming', async () => {
    await mount('paused'); const before = identity(); const remaining = useFocusSessionStore.getState().remainingSeconds;
    await click('[data-testid="focus-window-close"]'); await advance(5000);
    await act(async () => { useFocusWindowStore.getState().openWindow(); useFocusIslandStore.getState().showWindow(); });
    expect(useFocusSessionStore.getState().status).toBe('paused');
    expect(useFocusSessionStore.getState().remainingSeconds).toBe(remaining);
    expect(identity()).toEqual(before);
  });
  it('navigation dismisses window but retains running identity and global clock', async () => {
    await mount(); const before = identity(); const sideEffects = effects();
    const other = [...document.querySelectorAll('button')].find(b => b.textContent === 'other route');
    if (!other) throw new Error('missing navigation');
    await act(async () => other.click());
    expect(document.querySelector('.tidebound-window')).toBeNull();
    await advance(3000);
    expect(identity()).toEqual(before); expect(effects()).toBe(sideEffects);
    expect(useFocusSessionStore.getState().elapsedFocusSeconds).toBe(3);
    const back = [...document.querySelectorAll('button')].find(b => b.textContent === 'back route');
    if (!back) throw new Error('missing back navigation');
    await act(async () => back.click());
    expect(document.querySelector('.tidebound-window')).toBeNull();
    await click('[data-testid="quick-dialog-opener"]');
    expect(identity()).toEqual(before);
    expect(document.querySelector('.tidebound-quick-time')?.textContent).toBe('24:57');
    expect(effects()).toBe(sideEffects);
  });
  it('navigation also dismisses expanded capsule without ending the session', async () => {
    await mount();
    await act(async () => useFocusIslandStore.getState().showExpanded());
    expect(document.querySelector('[data-testid="tidebound-quick-panel"]')).not.toBeNull();
    const before = identity();
    const other = [...document.querySelectorAll('button')].find(b => b.textContent === 'other route');
    if (!other) throw new Error('missing navigation');
    await act(async () => other.click());
    expect(document.querySelector('[data-testid="tidebound-quick-panel"]')).toBeNull();
    expect(identity()).toEqual(before); expect(useFocusSessionStore.getState().status).toBe('running');
  });
  it('paused navigation and reopening never resume or change the round', async () => {
    await mount('paused'); const before = identity();
    const remaining = useFocusSessionStore.getState().remainingSeconds;
    const other = [...document.querySelectorAll('button')].find(b => b.textContent === 'other route');
    if (!other) throw new Error('missing navigation');
    await act(async () => other.click()); await advance(5000);
    await click('[data-testid="quick-dialog-opener"]');
    expect(useFocusSessionStore.getState().status).toBe('paused');
    expect(useFocusSessionStore.getState().remainingSeconds).toBe(remaining);
    expect(identity()).toEqual(before);
  });
  it('a narrow viewport still has an explicit X during the break phase', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    await mount();
    await act(async () => useFocusSessionStore.getState().transitionPhase());
    const before = identity(); const sideEffects = effects();
    const close = button('[data-testid="focus-window-close"]');
    expect(close.getAttribute('aria-label')).toBe('關閉專注視窗');
    await act(async () => close.click());
    expect(document.querySelector('.tidebound-window')).toBeNull();
    expect(useFocusSessionStore.getState().phase).toBe('break');
    expect(useFocusSessionStore.getState().status).toBe('running');
    expect(identity()).toEqual(before); expect(effects()).toBe(sideEffects);
  });
  it('completed settlement, history navigation and reopened X do not reset or award again', async () => {
    await mount(); await advance(65000);
    await act(async () => useFocusSessionStore.getState().completeSession());
    const result = useFocusSessionStore.getState().lastSettlement;
    expect(result?.outcome).toBe('completed');
    const sideEffects = effects();
    await click('[data-testid="focus-window-close"]');
    await act(async () => { useFocusWindowStore.getState().openWindow(); useFocusIslandStore.getState().showWindow(); });
    expect(useFocusSessionStore.getState().lastSettlement).toEqual(result);
    const history = [...document.querySelectorAll('button')].find(b => b.textContent === '查看紀錄');
    if (!history) throw new Error('missing history entry');
    await act(async () => history.click());
    expect(document.querySelector('.tb-stats-body')).toBeNull();
    expect(document.querySelector('[data-testid="qa-history-route"]')?.textContent).toBe('/tidewatch?shelf=timeline&filter=focus');
    expect(document.querySelector('[data-testid="focus-floating-window"]')).toBeNull();
    expect(effects()).toBe(sideEffects);
    await act(async () => { useFocusWindowStore.getState().openWindow(); useFocusIslandStore.getState().showWindow(); });
    await click('[data-testid="focus-window-close"]');
    expect(document.querySelector('.tidebound-window')).toBeNull();
    expect(useFocusSessionStore.getState().lastSettlement).toEqual(result);
    expect(effects()).toBe(sideEffects);
  });
  it('explicit End still uses the existing self-report / end flow', async () => {
    await mount(); await advance(65000);
    const end = [...document.querySelectorAll('button')].find(b => b.textContent === '結束');
    if (!end) throw new Error('missing explicit End');
    await act(async () => end.click());
    expect(document.querySelector('.tb-report-options')).not.toBeNull();
    const skip = [...document.querySelectorAll('button')].find(b => b.textContent?.includes('跳過'));
    if (!skip) throw new Error('missing skip self report');
    await act(async () => skip.click());
    expect(useFocusSessionStore.getState().status).toBe('idle');
    expect(useFocusSessionStore.getState().lastSettlement).not.toBeNull();
    const sideEffects = effects(); const result = useFocusSessionStore.getState().lastSettlement;
    await click('[data-testid="focus-window-close"]');
    await act(async () => { useFocusWindowStore.getState().openWindow(); useFocusIslandStore.getState().showWindow(); });
    expect(useFocusSessionStore.getState().lastSettlement).toEqual(result);
    expect(effects()).toBe(sideEffects);
  });
  it('keeps the 44px close control inside a 320px viewport after shrinking from a stored desktop frame', async () => {
    await mount();
    const before = identity();
    const sideEffects = effects();
    const stored = { width: useFocusWindowStore.getState().width, x: useFocusWindowStore.getState().x };
    expect(stored.width).toBeGreaterThan(320);
    Object.defineProperty(window, 'innerWidth', { value: 320, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
    await act(async () => { window.dispatchEvent(new Event('resize')); });
    const node = document.querySelector('.tidebound-window');
    if (!(node instanceof HTMLElement)) throw new Error('missing window');
    const left = Number.parseFloat(node.style.left);
    const width = Number.parseFloat(node.style.width);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(left + width).toBeLessThanOrEqual(320);
    expect(width).toBeLessThanOrEqual(320 - 28);
    const close = button('[data-testid="focus-window-close"]');
    expect(getComputedStyle(close).width).toBe('44px');
    expect(getComputedStyle(close).height).toBe('44px');
    expect(useFocusWindowStore.getState().width).toBe(stored.width);
    expect(useFocusWindowStore.getState().x).toBe(stored.x);
    expect(identity()).toEqual(before);
    expect(effects()).toBe(sideEffects);
    await click('[data-testid="focus-window-close"]');
    expect(document.querySelector('.tidebound-window')).toBeNull();
    expect(useFocusSessionStore.getState().status).toBe('running');
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    await act(async () => {
      window.dispatchEvent(new Event('resize'));
      useFocusWindowStore.getState().openWindow();
      useFocusIslandStore.getState().showWindow();
    });
    const restored = document.querySelector('.tidebound-window');
    if (!(restored instanceof HTMLElement)) throw new Error('missing restored window');
    expect(Number.parseFloat(restored.style.width)).toBe(stored.width);
    expect(identity()).toEqual(before);
  });
});
