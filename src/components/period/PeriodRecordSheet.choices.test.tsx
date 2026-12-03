import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PeriodRecordSheet, type PeriodRecordIntent } from '@/components/period/PeriodRecordSheet';
import { loadPeriodRecords, type PeriodRecord } from '@/utils/periodStorage';

const KEY = 'lunartide_period_records_v1';
const NOTE = 'SYNTHETIC_EDITOR_FIXTURE_ONLY';

function fixture(id: string, startDate: string, endDate: string | null, extra: Partial<PeriodRecord> = {}): PeriodRecord {
  return {
    id,
    startDate,
    endDate,
    flowLevel: '中',
    createdAt: 1,
    symptoms: [],
    notes: NOTE,
    ...extra,
  };
}

function stored(): PeriodRecord[] {
  return loadPeriodRecords();
}

function button(doc: Document, label: string) {
  return [...doc.querySelectorAll('button')].find((item) => item.textContent === label);
}

describe('PeriodRecordSheet choices and actions', () => {
  let container: HTMLDivElement;
  let root: Root;
  const today = '2026-11-25';

  function mount(props: {
    record?: PeriodRecord | null;
    intent?: PeriodRecordIntent;
    date?: string;
  } = {}) {
    act(() => {
      root.render(
        <PeriodRecordSheet
          open
          date={props.date ?? today}
          record={props.record}
          intent={props.intent}
          onClose={() => {
            act(() => {
              root.render(
                <PeriodRecordSheet
                  open={false}
                  date={props.date ?? today}
                  onClose={() => {}}
                  onChanged={() => {}}
                />,
              );
            });
          }}
          onChanged={() => {}}
        />,
      );
    });
  }

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    localStorage.clear();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
  });

  it('does not persist drafts until save, and cancel leaves storage unchanged', async () => {
    mount();
    const doc = container.ownerDocument;
    expect(button(doc, '記錄開始')).toBeTruthy();
    expect(button(doc, '取消')).toBeTruthy();
    const close = doc.querySelector<HTMLButtonElement>('.cal-create-close-btn');
    expect(close?.getAttribute('aria-label')).toBe('關閉');
    expect(doc.querySelector<HTMLInputElement>('[data-testid="period-flow-scale"] input[value=""]')?.checked).toBe(true);
    expect(doc.querySelector<HTMLInputElement>('[data-testid="period-mood-scale"] input[value=""]')?.checked).toBe(true);

    await act(async () => {
      doc.querySelector<HTMLInputElement>('[data-testid="period-flow-scale"] input[value="無"]')?.click();
      doc.querySelector<HTMLInputElement>('[data-testid="period-mood-scale"] input[value="calm"]')?.click();
    });
    expect(stored()).toEqual([]);

    await act(async () => { button(doc, '取消')?.click(); });
    const discard = button(doc, '捨棄');
    if (discard) await act(async () => { discard.click(); });
    expect(stored()).toEqual([]);
    expect(doc.querySelector('[data-testid="period-record-sheet"]')).toBeNull();
  });

  it('saves 無 and 平穩 as real values, not as unrecorded', async () => {
    mount();
    const doc = container.ownerDocument;
    await act(async () => {
      doc.querySelector<HTMLInputElement>('[data-testid="period-flow-scale"] input[value="無"]')?.click();
      doc.querySelector<HTMLInputElement>('[data-testid="period-mood-scale"] input[value="calm"]')?.click();
    });
    await act(async () => { button(doc, '記錄開始')?.click(); });
    const record = stored()[0];
    expect(record?.flowLevel).toBe('無');
    expect(record?.mood).toBe('calm');
    expect(record?.endDate ?? null).toBeNull();
  });

  it('uses existing context labels for edit and finish, and keeps an unknown flow value until changed', async () => {
    const open = fixture('synthetic-open', '2026-11-22', null, { flowLevel: 'legacy-flow' });
    localStorage.setItem(KEY, JSON.stringify([open]));
    mount({ record: open, intent: 'edit', date: '2026-11-22' });
    const doc = container.ownerDocument;
    expect(doc.querySelector('h2')?.textContent).toBe('Selene · 編輯紀錄');
    expect(button(doc, '儲存')).toBeTruthy();
    expect(doc.querySelector('[data-testid="period-flow-scale"]')?.hasAttribute('data-unknown')).toBe(true);
    expect(doc.querySelector<HTMLInputElement>('[data-testid="period-flow-scale"] input[value=""]')?.checked).toBe(false);

    await act(async () => { button(doc, '儲存')?.click(); });
    expect(stored()[0]?.flowLevel).toBe('legacy-flow');

    const stillOpen = stored()[0];
    mount({ record: stillOpen, intent: 'end', date: '2026-11-25' });
    expect(container.ownerDocument.querySelector('h2')?.textContent).toBe('Selene · 結束這次');
    expect(button(container.ownerDocument, '確認結束')).toBeTruthy();
  });

  it('turns the ended switch off without committing, and still validates end before start', async () => {
    mount();
    const doc = container.ownerDocument;
    const toggle = doc.querySelector<HTMLInputElement>('[data-testid="period-ended-toggle"]');
    await act(async () => { toggle?.click(); });
    expect(toggle?.checked).toBe(true);
    expect(stored()).toEqual([]);
    await act(async () => { toggle?.click(); });
    expect(toggle?.checked).toBe(false);
    expect(stored()).toEqual([]);

    const closed = fixture('synthetic-closed', '2026-11-20', '2026-11-18');
    localStorage.setItem(KEY, JSON.stringify([closed]));
    mount({ record: closed, intent: 'edit', date: '2026-11-20' });
    const editDoc = container.ownerDocument;
    expect(button(editDoc, '儲存')?.disabled).toBe(true);
    expect(stored()[0]?.endDate).toBe('2026-11-18');
  });
});
