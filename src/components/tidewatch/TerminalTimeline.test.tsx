import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from '@/store/useAppStore';
import type { FocusSessionEntry } from '@/types';
import { TerminalTimeline } from './TerminalTimeline';
import type { FocusTimelineFilter, ActivityTimelineRow } from '@/features/focus/focusHistory';

const midnight = new Date(2026, 10, 25).getTime();
const activities: ActivityTimelineRow[] = [{ id: 'navigation', ts: midnight + 60000, actor: 'user', label: 'generic navigation' },
  { id: 'tool', ts: midnight + 120000, actor: 'agent', label: 'generic tool' }];
function prior(id: string, status: FocusSessionEntry['status'] = 'completed'): FocusSessionEntry {
  return { id, date: '2026-10-02', startTime: new Date(2026, 9, 1, 23, 50).getTime(), endTime: new Date(2026, 9, 2, 0, 30).getTime(),
    actualFocusMinutes: status === 'completed' ? 12 : 0.5, plannedFocusMinutes: 25, plannedRounds: 1,
    roundsCompleted: status === 'completed' ? 1 : 0, interruptions: 0, status, task: `Synthetic ${id}` };
}
function Harness({ initial = 'all' }: { initial?: FocusTimelineFilter }) {
  const [filter, setFilter] = useState<FocusTimelineFilter>(initial);
  return <TerminalTimeline activities={activities} dayStart={midnight} filter={filter} onFilter={setFilter}
    copy={key => key} unavailable={false} />;
}
let root: Root; let container: HTMLDivElement;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  useAppStore.setState({ focusSessionLog: [], moonDewLedger: [] });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });
async function press(text: string) {
  const button = [...container.querySelectorAll('button')].find(node => node.textContent === text);
  if (!button) throw new Error(`Missing button ${text}`);
  await act(async () => button.click());
}

describe('unified terminal timeline with the real canonical app store', () => {
  it('renders completed/interrupted history once, exact active minutes and both dates; viewing/filtering never writes', async () => {
    const completed = prior('old'); const interrupted = prior('interrupted', 'interrupted');
    useAppStore.setState({ focusSessionLog: [completed, interrupted, completed] });
    const before = JSON.stringify(useAppStore.getState().focusSessionLog);
    const writes = vi.spyOn(useAppStore.getState(), 'addFocusSessionEntry');
    const subscribe = vi.fn(); const stop = useAppStore.subscribe(subscribe);
    await act(async () => root.render(<Harness />));
    expect(container.querySelectorAll('[data-focus-session]')).toHaveLength(2);
    expect(container.textContent).toContain('2026-10-01 23:50'); expect(container.textContent).toContain('2026-10-02 00:30');
    expect(container.textContent).toContain('專注 · 完成'); expect(container.textContent).toContain('專注 · 中斷');
    expect(container.textContent).toContain('實際專注 12 分鐘'); expect(container.textContent).toContain('實際專注 0.5 分鐘');
    expect(container.textContent).toContain('generic navigation'); expect(container.textContent).toContain('generic tool');
    await press('專注'); expect(container.textContent).not.toContain('generic navigation'); expect(container.textContent).not.toContain('generic tool');
    await press('agent'); expect(container.querySelectorAll('[data-focus-session]')).toHaveLength(0); expect(container.textContent).toContain('generic tool');
    await press('user'); expect(container.querySelectorAll('[data-focus-session]')).toHaveLength(2); expect(container.textContent).toContain('generic navigation');
    expect(writes).not.toHaveBeenCalled(); expect(subscribe).not.toHaveBeenCalled(); expect(JSON.stringify(useAppStore.getState().focusSessionLog)).toBe(before); stop();
  });
  it('paginates without dropping older history and updates when the real store receives a new record', async () => {
    useAppStore.setState({ focusSessionLog: Array.from({ length: 35 }, (_, i) => prior(`old-${i}`)) });
    await act(async () => root.render(<Harness initial="focus" />));
    expect(container.querySelectorAll('[data-focus-session]')).toHaveLength(30);
    await press('顯示更多紀錄'); expect(container.querySelectorAll('[data-focus-session]')).toHaveLength(35);
    await act(async () => useAppStore.getState().addFocusSessionEntry(prior('new', 'interrupted')));
    expect(container.querySelectorAll('[data-focus-session]')).toHaveLength(36);
  });
  it('shows an honest empty state and missing legacy end time, not guessed elapsed duration', async () => {
    await act(async () => root.render(<Harness initial="focus" />));
    expect(container.textContent).toContain('還沒有專注紀錄');
    await act(async () => useAppStore.setState({ focusSessionLog: [{ ...prior('legacy'), endTime: 0 }] }));
    expect(container.textContent).toContain('結束：未記錄'); expect(container.textContent).toContain('實際專注 12 分鐘');
  });
  it('keeps the title and filter chips together in a chrome group above the records', async () => {
    await act(async () => root.render(<Harness />));
    const chrome = container.querySelector('.terminal-timeline-chrome');
    const header = chrome?.querySelector('header');
    const filters = chrome?.querySelector('.terminal-filter');
    expect(header?.textContent).toContain('timeline');
    expect([...filters?.querySelectorAll('button') ?? []].map(node => node.textContent)).toEqual(['all', 'user', 'agent', '專注']);
    expect(container.querySelector('.terminal-note')?.parentElement).toBe(container.querySelector('.terminal-timeline'));
  });
});
