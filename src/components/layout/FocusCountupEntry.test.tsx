import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FocusIsland } from '@/components/layout/FocusIsland';
import { ClawdPactWindow } from '@/components/layout/ClawdPactWindow';
import { TerminalTimeline } from '@/components/tidewatch/TerminalTimeline';
import { useFocusSessionStore } from '@/store/useFocusSessionStore';
import { useFocusCareerStore } from '@/store/useFocusCareerStore';
import { useFocusIslandStore } from '@/store/useFocusIslandStore';
import { useTideboundDraftStore } from '@/store/useTideboundDraftStore';
import { useAppStore } from '@/store/useAppStore';
import { COUNTUP_MAX_SECONDS } from '@/features/focus/focusRuntimeConstants';

const T0 = new Date(2026, 10, 26, 9, 0, 0).getTime();
const sessionInitial = useFocusSessionStore.getState();
const careerInitial = useFocusCareerStore.getState();
let root: Root;
let container: HTMLDivElement;

function at(seconds: number) { vi.setSystemTime(T0 + seconds * 1000); }
async function render(node: React.ReactNode) {
  await act(async () => root.render(<MemoryRouter>{node}</MemoryRouter>));
}
function buttons() { return [...document.querySelectorAll('button')]; }
async function press(text: string) {
  const node = buttons().find((b) => b.textContent?.trim() === text);
  if (!node) throw new Error(`Missing button ${text}; have: ${buttons().map((b) => b.textContent?.trim()).join(' | ')}`);
  await act(async () => node.click());
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({ matches: false, media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } }));
  vi.useFakeTimers({ toFake: ['Date'] });
  at(0);
  localStorage.clear();
  useFocusSessionStore.setState(sessionInitial, true);
  useFocusCareerStore.setState(careerInitial, true);
  useAppStore.setState({ focusSessionLog: [], moonDewLedger: [] });
  useTideboundDraftStore.getState().resetDraft();
  container = document.createElement('div');
  container.id = 'app';
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('capsule quick dialog starts 正計時', () => {
  it('toggles to 正計時, starts a count-up and shows elapsed; end at ≥30s records without ledger', async () => {
    useFocusIslandStore.getState().showExpanded();
    await render(<FocusIsland />);
    await press('正計時');
    expect(document.querySelector('[data-testid="tidebound-countup-note"]')?.textContent).toContain('不計月露');
    await press('開始正計時');
    expect(useFocusSessionStore.getState()).toMatchObject({ status: 'running', timerMode: 'countup' });
    at(65);
    await act(async () => useFocusSessionStore.getState().tick());
    expect(document.querySelector('[data-testid="tidebound-quick-time"]')?.textContent).toBe('01:05');
    await press('暫停');
    expect(useFocusSessionStore.getState().status).toBe('paused');
    await press('恢復');
    await press('結束並記錄');
    expect(useAppStore.getState().focusSessionLog).toHaveLength(1);
    expect(useAppStore.getState().focusSessionLog[0].timerMode).toBe('countup');
    expect(useAppStore.getState().moonDewLedger).toHaveLength(0);
  });

  it('capped count-up hides resume and keeps only 結束並記錄', async () => {
    useFocusSessionStore.getState().startSession({ durationMinutes: 0, restMinutes: 0, rounds: 1, category: 'focus', timerMode: 'countup' });
    at(COUNTUP_MAX_SECONDS + 5);
    useFocusSessionStore.getState().tick();
    useFocusIslandStore.getState().showExpanded();
    await render(<FocusIsland />);
    expect(document.querySelector('[data-testid="tidebound-quick-time"]')?.textContent).toBe('04:00:00');
    expect(document.body.textContent).toContain('已達 4 小時上限，已自動暫停');
    expect(buttons().some((b) => b.textContent === '恢復')).toBe(false);
    // The header capsule's capped state is covered in FocusCapsule.test.tsx.
  });
});

describe('full terminal focus clock starts 正計時', () => {
  it('starts count-up from the setup panel and ends without the self-report penalty flow', async () => {
    await render(<ClawdPactWindow presentation="embedded" onClose={() => {}} />);
    await press('正計時');
    expect(document.querySelector('[data-testid="focus-room-countup-note"]')).not.toBeNull();
    await press('開始正計時');
    expect(useFocusSessionStore.getState()).toMatchObject({ status: 'running', timerMode: 'countup', sessionCategory: 'focus' });
    at(3725);
    await act(async () => useFocusSessionStore.getState().tick());
    expect(document.querySelector('[data-testid="focus-room-overlay-timer"]')?.textContent).toContain('01:02:05');
    await press('結束並記錄');
    expect(document.body.textContent).not.toContain('這一輪的結果？');
    expect(useAppStore.getState().focusSessionLog).toHaveLength(1);
    expect(useAppStore.getState().moonDewLedger).toHaveLength(0);
    expect(document.querySelector('[data-testid="countup-settlement-receipt"]')?.textContent).toContain('不計月露');
  });
});

describe('timeline shows 正計時 records', () => {
  it('labels count-up entries 正計時 with exact recorded duration', async () => {
    useAppStore.setState({ focusSessionLog: [{
      id: 'cu1', sessionId: 'cu1', date: '2026-11-26', startTime: T0, endTime: T0 + 95_000, actualFocusMinutes: 2,
      plannedFocusMinutes: 0, plannedRounds: 0, roundsCompleted: 0, interruptions: 0, status: 'completed',
      outcome: 'recorded', modeId: 'countup', timerMode: 'countup', actualFocusSeconds: 95,
    }] });
    await render(<TerminalTimeline activities={[]} dayStart={T0 - 3_600_000} filter="focus" onFilter={() => {}} copy={(k) => k} unavailable={false} />);
    const row = document.querySelector('[data-focus-session="cu1"]');
    expect(row?.textContent).toContain('正計時 · 已記錄');
    expect(row?.textContent).toContain('1 分 35 秒');
    expect(row?.textContent).not.toContain('專注 · 完成');
  });
});
