import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppIcon } from '@/components/icons/AppIcon';
import { createCanonicalFinance } from '@/features/lifeLedger/canonicalFinanceStore';
import { lifeLedgerRepository } from '@/features/lifeLedger/repository';
import type { LifeLedgerEntry } from '@/features/lifeLedger/domain';
import {
  QUICK_RECORD_CURRENCIES,
  draftToPayload,
  normalizeReceipt,
  parseAmountMinor,
  projectSpendRows,
  receiptFromEntry,
  todayLocalKey,
  validateDraft,
  type QuickRecordDraft,
  type ReceiptModel,
} from '@/features/everydayArchive/quickRecord';
import type { PaymentSource } from '@/types';
import { TextField } from './ArchiveFields';

const COMMON_SHORTCUTS = [
  { label: '今天', offset: 0 },
  { label: '昨天', offset: -1 },
  { label: '前天', offset: -2 },
];

function shiftDate(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** keeps the sheet above the on-screen keyboard on iOS Safari */
function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop;
      setInset(Math.max(0, Math.round(covered)));
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);
  return inset;
}

export function QuickRecordSheet({
  entries,
  paymentSources,
  onClose,
  onSaved,
  onPreview,
}: {
  entries: readonly LifeLedgerEntry[];
  paymentSources: readonly PaymentSource[];
  onClose: () => void;
  onSaved: (model: ReceiptModel) => void;
  onPreview: (model: ReceiptModel) => void;
}) {
  const lastCurrency = useMemo(() => projectSpendRows(entries)[0]?.currency ?? 'TWD', [entries]);
  const [draft, setDraft] = useState<QuickRecordDraft>({
    amountText: '',
    title: '',
    date: todayLocalKey(),
    currency: lastCurrency,
    paymentSourceId: '',
    note: '',
  });
  const [expanded, setExpanded] = useState(false);
  const [issues, setIssues] = useState<string[]>([]);
  const [saveError, setSaveError] = useState('');
  const [phase, setPhase] = useState<'editing' | 'saving' | 'saved' | 'error'>('editing');
  const [dirty, setDirty] = useState(false);
  const submittingRef = useRef(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const keyboardInset = useKeyboardInset();
  const saving = phase === 'saving';

  const patch = (next: Partial<QuickRecordDraft>) => {
    setDraft((current) => ({ ...current, ...next }));
    setDirty(true);
  };

  const requestClose = () => {
    if (dirty && !saving && !window.confirm('這筆還沒有保存，確定要關閉嗎？已輸入的內容會消失。')) return;
    onClose();
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); requestClose(); }
    };
    window.addEventListener('keydown', onKeyDown);
    amountRef.current?.focus();
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const previewModel = (): ReceiptModel | null => {
    const amountMinor = parseAmountMinor(draft.amountText, draft.currency);
    if (amountMinor === null || amountMinor <= 0) return null;
    const paymentLabel = paymentSources.find((source) => source.id === draft.paymentSourceId)?.name;
    return {
      merchant: draft.title.trim() || '未命名',
      title: draft.title.trim() || '未命名',
      occurredAt: `${draft.date}T12:00:00`,
      currency: draft.currency,
      lines: [{ name: draft.title.trim() || '未命名', quantity: 1, unitMinor: amountMinor, amountMinor }],
      subtotalMinor: amountMinor,
      discountMinor: 0,
      taxMinor: 0,
      totalMinor: amountMinor,
      paymentLabel,
      note: draft.note.trim() || undefined,
    };
  };

  const submit = async () => {
    if (submittingRef.current) return;
    const { amountMinor, issues: found } = validateDraft(draft);
    setIssues(found);
    if (found.length > 0) { setSaveError(''); setPhase('editing'); return; }
    setSaveError('');
    submittingRef.current = true;
    setPhase('saving');
    try {
      const result = await createCanonicalFinance(draftToPayload(draft, amountMinor));
      if (result.status !== 'committed') {
        setPhase('error');
        setSaveError(`保存失敗（${result.errorCode ?? 'UNKNOWN'}）。表單內容已保留。`);
        return;
      }
      const entry = await lifeLedgerRepository.getEntryById(result.entityId);
      const paymentLabel = paymentSources.find(source => source.id === draft.paymentSourceId)?.name;
      const model = entry ? receiptFromEntry(entry, { paymentLabel }) : null;
      setDirty(false);
      setPhase('saved');
      onSaved(normalizeReceipt(model ?? {
        merchant: draft.title.trim(), title: draft.title.trim(), occurredAt: `${draft.date}T12:00:00`,
        currency: draft.currency, lines: [{ name: draft.title.trim(), quantity: 1, unitMinor: amountMinor, amountMinor }],
        subtotalMinor: amountMinor, discountMinor: 0, taxMinor: 0, totalMinor: amountMinor,
        paymentLabel,
        note: draft.note.trim() || undefined,
      }));
    } catch {
      setPhase('error');
      setSaveError('保存失敗。表單內容已保留，可以再試一次。');
    } finally {
      submittingRef.current = false;
      setPhase((current) => (current === 'saving' ? 'editing' : current));
    }
  };

  return createPortal(
    <div className="quick-record-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) requestClose(); }}>
      <div
        className="quick-record"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-record-title"
        data-testid="quick-record-sheet"
        data-phase={phase}
        aria-busy={saving || undefined}
        style={{ paddingBottom: `${Math.max(0, keyboardInset)}px` }}
      >
        <header className="quick-record__header">
          <div>
            <span>QUICK RECORD</span>
            <h2 id="quick-record-title">記一筆</h2>
          </div>
          <button type="button" className="receipt-sheet__close" aria-label="關閉" onClick={requestClose}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        <div className="quick-record__body">
          <div className="quick-record__amount">
            <span>{draft.currency}</span>
            <input
              ref={amountRef}
              inputMode="decimal"
              type="text"
              value={draft.amountText}
              placeholder="0"
              aria-label="金額"
              data-testid="quick-amount"
              onChange={(event) => patch({ amountText: event.target.value })}
            />
          </div>

          <TextField label="名稱" value={draft.title} required testId="quick-title" onChange={(value) => patch({ title: value })} />

          <label className="archive-field">
            <span>日期</span>
            <input type="date" value={draft.date} data-testid="quick-date" onChange={(event) => patch({ date: event.target.value })} />
          </label>
          <div className="quick-record__chips">
            {COMMON_SHORTCUTS.map((shortcut) => (
              <button
                type="button"
                key={shortcut.label}
                className={draft.date === shiftDate(shortcut.offset) ? 'is-on' : ''}
                onClick={() => patch({ date: shiftDate(shortcut.offset) })}
              >
                {shortcut.label}
              </button>
            ))}
          </div>

          <label className="archive-field">
            <span>幣別</span>
            <input
              list="quick-record-currencies"
              value={draft.currency}
              data-testid="quick-currency"
              onChange={(event) => patch({ currency: event.target.value.toUpperCase() })}
            />
            <datalist id="quick-record-currencies">
              {QUICK_RECORD_CURRENCIES.map((code) => <option value={code} key={code} />)}
            </datalist>
          </label>

          <button type="button" className="quick-record__more" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded} data-testid="quick-more">
            <span>更多欄位 · 付款來源、備註</span>
            <AppIcon name={expanded ? 'moreHorizontal' : 'plus'} size={15} />
          </button>

          {expanded && (
            <div className="quick-record__extra">
              <label className="archive-field">
                <span>付款來源</span>
                <select value={draft.paymentSourceId} data-testid="quick-payment" onChange={(event) => patch({ paymentSourceId: event.target.value })}>
                  <option value="">未指定</option>
                  {paymentSources.map((source) => (
                    <option value={source.id} key={source.id}>
                      {source.name}{source.lastFour && !source.name.includes(source.lastFour) ? ` · •••• ${source.lastFour}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="archive-field archive-field--wide">
                <span>備註</span>
                <textarea value={draft.note} rows={2} data-testid="quick-note" onChange={(event) => patch({ note: event.target.value })} />
              </label>
              <p className="quick-record__pending">
                商店、分類、多商品明細、折扣／稅／運費／小費與照片，需要先通過明細欄位契約才會開放。
                本輪不把它們塞進備註。
              </p>
            </div>
          )}

          {issues.length > 0 && (
            <ul className="quick-record__issues" role="alert" data-testid="quick-issues">
              {issues.map((issue) => <li key={issue}>{issue}</li>)}
            </ul>
          )}
          {saveError && <p className="archive-form-error" role="alert" data-testid="quick-save-error">{saveError}</p>}
        </div>

        <footer className="quick-record__footer">
          <button type="button" className="archive-secondary-button" onClick={requestClose} disabled={saving}>取消</button>
          <button type="button" className="archive-secondary-button" onClick={() => { const model = previewModel(); if (model) onPreview(model); }} data-testid="quick-preview">預覽小票</button>
          <button type="button" className="archive-primary-button" onClick={() => void submit()} disabled={saving} data-testid="quick-save">
            {saving ? '保存中…' : '保存'}
          </button>
        </footer>
      </div>
    </div>
  , document.body);
}
