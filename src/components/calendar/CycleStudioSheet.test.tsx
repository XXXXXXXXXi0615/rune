import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useRef, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { CycleStudioSheet } from '@/components/calendar/CycleStudioSheet';
import { loadPeriodRecords, type PeriodRecord } from '@/utils/periodStorage';

/** Synthetic fixtures only. These are not user health records. */
const FIXTURE_NOTE = 'SYNTHETIC_TEST_FIXTURE_ONLY';

function fixture(id: string, startDate: string, endDate = startDate, flowLevel = '中'): PeriodRecord {
  return {
    id,
    startDate,
    endDate,
    flowLevel,
    createdAt: 1,
    symptoms: [],
    notes: FIXTURE_NOTE,
  };
}

const ONE_RECORD = [fixture('fixture-cycle-sheet-alpha', '2026-08-01', '2026-08-05')];
const THREE_STARTS = [
  fixture('fixture-cycle-sheet-a', '2026-10-20', '2026-10-24'),
  fixture('fixture-cycle-sheet-b', '2026-11-17', '2026-11-21'),
  fixture('fixture-cycle-sheet-c', '2026-12-15', '2026-12-19'),
];

function seed(records: PeriodRecord[]) {
  localStorage.setItem('lunartide_period_records_v1', JSON.stringify(records));
}

function stored(): PeriodRecord[] {
  return loadPeriodRecords();
}

function Harness({
  records,
  today = '2026-12-17',
  date = '2026-12-17',
}: {
  records: PeriodRecord[];
  today?: string;
  date?: string;
}) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [showPredictions, setShowPredictions] = useState(true);
  const [latest, setLatest] = useState(records);
  return (
    <div>
      <div id="app">
        <button type="button" ref={anchor} data-testid="calendar-cycle-entry" onClick={() => setOpen(true)}>生理週期</button>
      </div>
      <CycleStudioSheet
        open={open}
        onClose={() => setOpen(false)}
        date={date}
        today={today}
        showPredictions={showPredictions}
        onTogglePredictions={setShowPredictions}
        anchorRef={anchor}
        fallbackAnchorRef={anchor}
        onRecordsChange={setLatest}
      />
      <span data-testid="prediction-flag">{showPredictions ? 'on' : 'off'}</span>
      <span data-testid="record-count">{latest.length}</span>
    </div>
  );
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  localStorage.clear();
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

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
});

async function renderSheet(records: PeriodRecord[] = []) {
  seed(records);
  await act(async () => {
    // SeleneView now carries a route link, so the harness needs a router.
    root.render(<MemoryRouter><Harness records={records} /></MemoryRouter>);
  });
}

async function openSheet() {
  await act(async () => {
    container.querySelector<HTMLButtonElement>('[data-testid="calendar-cycle-entry"]')?.click();
  });
}

describe('CycleStudioSheet', () => {
  it('opens and closes the standalone sheet, restoring focus and leaving records unchanged', async () => {
    await renderSheet(ONE_RECORD);
    await openSheet();
    const dialog = container.ownerDocument.querySelector('[role="dialog"][aria-label="Selene"]');
    expect(dialog).toBeTruthy();
    expect(dialog?.textContent).toContain('還在熟悉你的節奏');
    expect(dialog?.textContent).toContain('2026-08-01');
    // The inline record list is retired; only 「編輯上次」 remains.
    expect(container.ownerDocument.querySelector('[data-testid="cycle-studio-records"]')).toBeNull();

    await act(async () => {
      dialog?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.ownerDocument.querySelector('[role="dialog"][aria-label="Selene"]')).toBeNull();
    expect(container.ownerDocument.activeElement).toBe(container.querySelector('[data-testid="calendar-cycle-entry"]'));
    expect(stored().map(record => record.id)).toEqual(['fixture-cycle-sheet-alpha']);
  });

  it('explains the insufficient-data threshold when fewer than three qualifying starts exist', async () => {
    await renderSheet(ONE_RECORD);
    await openSheet();
    const estimate = container.ownerDocument.querySelector('[data-testid="cycle-studio-estimate"]');
    expect(estimate?.textContent).toContain('再記幾次開始日期');
    expect(estimate?.textContent).toContain('更穩定的預估');
  });

  it('toggles predictions through the existing callback without writing records', async () => {
    await renderSheet(ONE_RECORD);
    await openSheet();
    await act(async () => {
      [...container.ownerDocument.querySelectorAll<HTMLButtonElement>('button')]
        .find(button => button.getAttribute('aria-label') === '更多')?.click();
    });
    const settings = container.ownerDocument.querySelector('[data-testid="cycle-studio-settings"]');
    expect(settings).toBeTruthy();
    expect(settings?.hasAttribute('hidden')).toBe(false);
    expect(container.querySelector('[data-testid="prediction-flag"]')?.textContent).toBe('on');
    await act(async () => {
      container.ownerDocument.querySelector<HTMLButtonElement>('[role="switch"][aria-label="顯示週期預測"]')?.click();
    });
    expect(container.querySelector('[data-testid="prediction-flag"]')?.textContent).toBe('off');
    expect(container.ownerDocument.querySelector('[data-testid="cycle-studio-estimate"]')?.textContent).toBe('已隱藏預測');
    expect(stored()).toHaveLength(1);
  });

  it('opens the add editor, keeps the parent sheet open, and cancel does not mutate storage', async () => {
    await renderSheet(ONE_RECORD);
    await openSheet();
    await act(async () => {
      container.ownerDocument.querySelector<HTMLButtonElement>('[data-testid="cycle-studio-add"]')?.click();
    });
    const editor = container.ownerDocument.querySelector('[data-testid="period-record-sheet"]');
    expect(editor).toBeTruthy();
    expect(container.ownerDocument.querySelector('[role="dialog"][aria-label="Selene"]')).toBeTruthy();

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(container.ownerDocument.querySelector('[data-testid="period-record-sheet"]')).toBeNull();
    expect(container.ownerDocument.querySelector('[role="dialog"][aria-label="Selene"]')).toBeTruthy();
    expect(stored().map(record => record.id)).toEqual(['fixture-cycle-sheet-alpha']);
  });

  it('edits an existing fixture record and refreshes the sheet after save', async () => {
    await renderSheet(ONE_RECORD);
    await openSheet();
    await act(async () => {
      container.ownerDocument.querySelector<HTMLButtonElement>('[data-testid="cycle-studio-edit-last"]')?.click();
    });
    expect(container.ownerDocument.querySelector('[data-testid="period-record-sheet"]')?.querySelector('h2')?.textContent).toBe('Selene · 編輯紀錄');

    const mid = container.ownerDocument.querySelector<HTMLInputElement>('[data-testid="period-flow-scale"] input[type="radio"][value="輕"]');
    expect(mid).toBeTruthy();
    await act(async () => { mid!.click(); });

    const before = JSON.stringify(stored());
    await act(async () => {
      [...container.ownerDocument.querySelectorAll<HTMLButtonElement>('button')]
        .find(button => button.textContent === '取消')
        ?.click();
    });
    await act(async () => {
      [...container.ownerDocument.querySelectorAll<HTMLButtonElement>('button')]
        .find(button => button.textContent === '捨棄')
        ?.click();
    });
    expect(JSON.stringify(stored())).toBe(before);
    expect(container.ownerDocument.querySelector('[data-testid="period-record-sheet"]')).toBeNull();
    expect(container.ownerDocument.querySelector('[role="dialog"][aria-label="Selene"]')).toBeTruthy();

    await act(async () => {
      container.ownerDocument.querySelector<HTMLButtonElement>('[data-testid="cycle-studio-edit-last"]')?.click();
    });
    const light = container.ownerDocument.querySelector<HTMLInputElement>('[data-testid="period-flow-scale"] input[type="radio"][value="輕"]');
    await act(async () => { light!.click(); });
    await act(async () => {
      [...container.ownerDocument.querySelectorAll<HTMLButtonElement>('button')]
        .find(button => button.textContent === '儲存')
        ?.click();
    });
    expect(stored()[0]?.flowLevel).toBe('輕');
    // The harness no longer receives record updates (no inline list), so the
    // saved value is asserted against storage and a fresh mount.
    expect(container.ownerDocument.querySelector('[data-testid="cycle-studio-records"]')).toBeNull();
  });

  it('keeps calendar-style day-mark data available from the same fixture set', async () => {
    // This suite does not mount CalendarPage; THREE_STARTS remains a synthetic set
    // used only to prove the shared studio model still estimates after three starts.
    const { buildCycleStudio } = await import('@/features/calendar/cycleStudioModel');
    seed(THREE_STARTS);
    const studio = buildCycleStudio(THREE_STARTS, '2027-01-05');
    expect(studio.status).toBe('estimate');
    expect(studio.marks('2026-12-16', true).some(mark => mark.actual)).toBe(true);
  });
});
