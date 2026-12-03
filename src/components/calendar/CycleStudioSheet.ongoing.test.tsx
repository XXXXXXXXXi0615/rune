import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useRef, useState } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { CycleStudioSheet } from '@/components/calendar/CycleStudioSheet';
import { PeriodRecordSheet } from '@/components/period/PeriodRecordSheet';
import { CycleStudioHost } from '@/components/calendar/CycleStudioHost';
import { closeCycleStudio, openCycleStudio } from '@/features/calendar/cycleStudioSession';
import { isOngoingPeriod, loadPeriodRecords, type PeriodRecord } from '@/utils/periodStorage';
import { localDateKey } from '@/utils/date';

const NOTE = 'SYNTHETIC_TEST_FIXTURE_ONLY';
const KEY = 'lunartide_period_records_v1';

function fixture(id: string, startDate: string, endDate: string | null): PeriodRecord {
  return { id, startDate, endDate, flowLevel: '中', createdAt: 1, symptoms: [], notes: NOTE };
}

function seed(records: PeriodRecord[]) {
  localStorage.setItem(KEY, JSON.stringify(records));
}

function stored(): PeriodRecord[] {
  return loadPeriodRecords();
}

function Harness({ records, date }: { records: PeriodRecord[]; date?: string }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [showPredictions, setShowPredictions] = useState(true);
  const today = localDateKey();
  return (
    <div>
      <div id="app">
        <button type="button" ref={anchor} data-testid="calendar-cycle-entry" onClick={() => setOpen(true)}>生理週期</button>
      </div>
      <CycleStudioSheet
        open={open}
        onClose={() => setOpen(false)}
        date={date ?? today}
        today={today}
        showPredictions={showPredictions}
        onTogglePredictions={setShowPredictions}
        anchorRef={anchor}
        fallbackAnchorRef={anchor}
      />
    </div>
  );
}

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="route-path">{location.pathname}{location.search}</span>;
}

function ShortcutHarness() {
  return (
    <MemoryRouter initialEntries={['/home']}>
      <Routes>
        <Route path="/home" element={
          <div>
            <button type="button" data-testid="route-status-island">快捷導航</button>
            <button type="button" data-testid="open-cycle-shortcut" onClick={() => openCycleStudio()}>生理週期</button>
            <CycleStudioHost />
            <LocationProbe />
          </div>
        } />
        <Route path="/period" element={<div data-testid="period-page">standalone period page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  localStorage.clear();
  closeCycleStudio();
  class TestResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Object.defineProperty(window, 'ResizeObserver', {
    configurable: true,
    writable: true,
    value: TestResizeObserver,
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  container.remove();
  localStorage.clear();
  closeCycleStudio();
});

async function renderSheet(records: PeriodRecord[] = []) {
  seed(records);
  // SeleneView now carries a route link, so the harness needs a router.
  await act(async () => { root.render(<MemoryRouter><Harness records={records} /></MemoryRouter>); });
}

async function openSheet() {
  await act(async () => {
    container.querySelector<HTMLButtonElement>('[data-testid="calendar-cycle-entry"]')?.click();
  });
}

function dialog() {
  return container.ownerDocument.querySelector('[role="dialog"][aria-label="Selene"]');
}

function editor() {
  return container.ownerDocument.querySelector('[data-testid="period-record-sheet"]');
}

function button(label: string) {
  return [...container.ownerDocument.querySelectorAll<HTMLButtonElement>('button')].find((item) => item.textContent === label);
}

describe('CycleStudioSheet ongoing record flow', () => {
  it('records a start-only period, reloads it as ongoing, then finishes it', async () => {
    const today = localDateKey();
    const closed = fixture('fixture-flow-closed', '2026-08-01', '2026-08-05');
    await renderSheet([closed]);
    await openSheet();
    await act(async () => { container.ownerDocument.querySelector<HTMLButtonElement>('[data-testid="cycle-studio-add"]')?.click(); });
    expect(editor()?.textContent).toContain('還在這次裡的話，結束日不用填。');
    expect(editor()?.querySelector('input[type="checkbox"]')).toBeTruthy();
    expect(button('記錄開始')).toBeTruthy();
    expect(button('儲存')).toBeUndefined();

    await act(async () => { button('記錄開始')?.click(); });
    const afterStart = stored();
    const ongoing = afterStart.find((record) => isOngoingPeriod(record));
    expect(ongoing?.startDate).toBe(today);
    expect(ongoing?.endDate).toBeNull();
    expect(dialog()?.textContent).toContain('記錄中');
    expect(dialog()?.textContent).toContain('本次開始');
    expect(stored().find((record) => record.id === 'fixture-flow-closed')?.endDate).toBe('2026-08-05');

    await act(async () => {
      container.ownerDocument.querySelector<HTMLButtonElement>('[data-testid="cycle-studio-add"]')?.click();
    });
    expect(editor()?.querySelector('h2')?.textContent).toBe('Selene · 結束這次');
    expect(button('確認結束')).toBeTruthy();

    await act(async () => { button('取消')?.click(); });
    expect(stored().find((record) => record.id === ongoing!.id)?.endDate).toBeNull();
    expect(dialog()).toBeTruthy();

    await act(async () => {
      container.ownerDocument.querySelector<HTMLButtonElement>('[data-testid="cycle-studio-add"]')?.click();
    });
    await act(async () => { button('確認結束')?.click(); });
    const finished = stored().find((record) => record.id === ongoing!.id);
    expect(finished?.endDate).toBe(today);
    expect(isOngoingPeriod(finished!)).toBe(false);
  });

  it('ends the ongoing record from the primary action and still conflict-guards a second start', async () => {
    const today = localDateKey();
    const existing = { ...fixture('fixture-active', '2026-11-01', null) };
    await renderSheet([existing]);
    await openSheet();
    expect(dialog()?.textContent).not.toContain('發現多筆進行中的紀錄');
    expect(button('結束這次')).toBeTruthy();
    expect(button('補充狀態')).toBeTruthy();
    await act(async () => { container.ownerDocument.querySelector<HTMLButtonElement>('[data-testid="cycle-studio-add"]')?.click(); });
    expect(editor()?.querySelector('h2')?.textContent).toBe('Selene · 結束這次');
    await act(async () => { button('取消')?.click(); });
    expect(editor()).toBeNull();
    expect(dialog()).toBeTruthy();
    expect(stored().filter(isOngoingPeriod)).toHaveLength(1);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <PeriodRecordSheet open date={today} record={null} onClose={() => {}} onChanged={() => {}} />
        </MemoryRouter>,
      );
    });
    await act(async () => { button('記錄開始')?.click(); });
    expect(editor()?.textContent).toContain('已有進行中的經期紀錄');
    expect(stored().filter(isOngoingPeriod)).toHaveLength(1);
    await act(async () => { root.render(<MemoryRouter><Harness records={loadPeriodRecords()} /></MemoryRouter>); });

    seed([fixture('fixture-closed-only', '2026-08-01', '2026-08-05')]);
    await act(async () => { root.render(<MemoryRouter><Harness records={loadPeriodRecords()} /></MemoryRouter>); });
    await openSheet();
    await act(async () => { container.ownerDocument.querySelector<HTMLButtonElement>('[data-testid="cycle-studio-add"]')?.click(); });
    await act(async () => {
      container.ownerDocument.querySelector<HTMLInputElement>('[data-testid="period-ended-toggle"]')?.click();
    });
    expect(button('儲存')).toBeTruthy();
    await act(async () => { button('儲存')?.click(); });
    const completed = stored().find((record) => record.startDate === today);
    expect(completed?.endDate).toBe(today);
  });

  it('shows recovery copy for multiple imported ongoing records without deleting them', async () => {
    const records = [
      fixture('fixture-multi-a', '2026-11-01', null),
      fixture('fixture-multi-b', '2026-11-05', null),
    ];
    await renderSheet(records);
    await openSheet();
    expect(container.ownerDocument.querySelector('[data-testid="cycle-studio-multiple-ongoing"]')?.textContent).toContain('不會自動刪除');
    expect(stored().map((record) => record.id)).toEqual(['fixture-multi-a', 'fixture-multi-b']);
  });
});

describe('cycle studio shortcut session', () => {
  it('opens the same sheet on the current route and restores focus on keyboard close', async () => {
    seed([fixture('fixture-shortcut-closed', '2026-08-01', '2026-08-05')]);
    await act(async () => { root.render(<ShortcutHarness />); });
    const opener = container.querySelector<HTMLButtonElement>('[data-testid="open-cycle-shortcut"]');
    opener?.focus();
    await act(async () => { opener?.click(); });
    expect(dialog()).toBeTruthy();
    expect(container.querySelector('[data-testid="route-path"]')?.textContent).toBe('/home');
    expect(container.querySelector('[data-testid="period-page"]')).toBeNull();

    await act(async () => {
      dialog()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(dialog()).toBeNull();
    expect(container.querySelector('[data-testid="route-path"]')?.textContent).toBe('/home');
    const island = container.querySelector('[data-testid="route-status-island"]');
    expect(container.ownerDocument.activeElement === island || container.ownerDocument.activeElement === opener).toBe(true);
  });
});
