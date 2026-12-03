import { useEffect, useRef, useState } from 'react';
import {
  BILLING_LABEL,
  SUBSCRIPTION_STATUS_LABEL,
  type EverydayArchiveSubscription,
} from '@/features/everydayArchive/readModel';
import { useAppStore } from '@/store/useAppStore';
import type { BillingCycle, PaymentSource, SubscriptionCategory, SubscriptionStatus } from '@/types';
import { MoneyInput, SelectField, TextField } from './ArchiveFields';

const STATUS_OPTIONS = (Object.keys(SUBSCRIPTION_STATUS_LABEL) as SubscriptionStatus[])
  .map((status) => ({ value: status, label: SUBSCRIPTION_STATUS_LABEL[status] }));
const CYCLE_OPTIONS = (Object.keys(BILLING_LABEL) as BillingCycle[])
  .map((cycle) => ({ value: cycle, label: BILLING_LABEL[cycle] }));
const CATEGORY_OPTIONS: { value: SubscriptionCategory; label: string }[] = [
  { value: 'entertainment', label: '娛樂' },
  { value: 'work', label: '工作' },
  { value: 'study', label: '學習' },
  { value: 'life', label: '生活' },
  { value: 'ai', label: 'AI 工具' },
];
const CURRENCIES = ['TWD', 'JPY', 'USD', 'CNY', 'HKD', 'EUR', 'KRW'];
const PAYMENT_TYPES = ['訂閱服務', '串流', '軟體', '雲端', '會員', '遊戲', '其他'];

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** advance the renewal date by one cycle — display helper only, never auto-charged */
function nextRenewal(from: string, cycle: BillingCycle, days: number): string {
  if (!from) return '';
  const date = new Date(`${from}T00:00:00`);
  if (!Number.isFinite(date.getTime())) return '';
  if (cycle === 'weekly') date.setDate(date.getDate() + 7);
  else if (cycle === 'monthly') date.setMonth(date.getMonth() + 1);
  else if (cycle === 'quarterly') date.setMonth(date.getMonth() + 3);
  else if (cycle === 'yearly') date.setFullYear(date.getFullYear() + 1);
  else if (cycle === 'custom') date.setDate(date.getDate() + Math.max(1, days));
  else return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function SubscriptionSheet({
  initial,
  paymentSources,
  onClose,
  onSaved,
}: {
  initial?: EverydayArchiveSubscription;
  paymentSources: readonly PaymentSource[];
  onClose: () => void;
  onSaved: (message: { kind: 'ok' | 'error'; detail?: string }) => void;
}) {
  const addSubscription = useAppStore((state) => state.addSubscription);
  const updateSubscription = useAppStore((state) => state.updateSubscription);

  const [name, setName] = useState(initial?.name ?? '');
  const [purchaseType, setPurchaseType] = useState(initial?.purchaseType ?? '訂閱服務');
  const [startDate, setStartDate] = useState(initial?.purchaseDate || todayIso());
  const [renewalDate, setRenewalDate] = useState(initial?.renewalDate ?? '');
  const [amountMinor, setAmountMinor] = useState(() => Math.round((initial?.amount ?? 0) * 100));
  const [currency, setCurrency] = useState(initial?.currency ?? 'TWD');
  const [cycle, setCycle] = useState<BillingCycle>(initial?.billingCycle ?? 'monthly');
  const [customDays, setCustomDays] = useState(String(initial?.customCycleDays ?? 30));
  const [autoRenew, setAutoRenew] = useState(initial?.autoRenew ?? true);
  const [status, setStatus] = useState<SubscriptionStatus>(initial?.status ?? 'active');
  const [category, setCategory] = useState<SubscriptionCategory>('entertainment');
  const [paymentSourceId, setPaymentSourceId] = useState(initial?.paymentSourceId ?? '');
  const [managementUrl, setManagementUrl] = useState(initial?.managementUrl ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>('input, select, button')?.focus();
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previous?.focus?.();
    };
  }, [onClose]);

  const submit = () => {
    if (submittingRef.current) return;
    if (!name.trim()) {
      setError('請填寫服務或平台名稱。');
      return;
    }
    if (status !== 'cancelled' && !renewalDate) {
      setError('請填寫下次續費日，或把狀態改為已取消。');
      return;
    }
    if (cycle === 'custom' && (!Number(customDays) || Number(customDays) < 1)) {
      setError('自訂週期需要大於 0 的天數。');
      return;
    }
    setError('');
    submittingRef.current = true;
    setSaving(true);
    try {
      const amount = amountMinor / 100;
      if (initial) {
        updateSubscription(initial.id, {
          name: name.trim(),
          serviceName: name.trim(),
          purchaseType,
          startDate,
          purchaseDate: startDate,
          nextBillingDate: renewalDate,
          renewalDate,
          amount,
          price: amount,
          currency,
          billingCycle: cycle,
          customCycleDays: cycle === 'custom' ? Number(customDays) : undefined,
          autoRenew,
          status,
          paymentSourceId: paymentSourceId || undefined,
          renewalUrl: managementUrl.trim() || undefined,
          note: notes.trim(),
          notes: notes.trim(),
        });
      } else {
        addSubscription({
          serviceName: name.trim(),
          name: name.trim(),
          purchaseType,
          purchaseDate: startDate,
          startDate,
          renewalDate,
          nextBillingDate: renewalDate,
          price: amount,
          amount,
          currency,
          billingCycle: cycle,
          customCycleDays: cycle === 'custom' ? Number(customDays) : undefined,
          category,
          paymentReason: '日常檔案新增',
          notes: notes.trim(),
          note: notes.trim(),
          status,
          autoRenew,
          paymentSourceId: paymentSourceId || undefined,
          renewalUrl: managementUrl.trim() || undefined,
        });
      }
      onSaved({ kind: 'ok', detail: initial ? '訂閱已更新。' : '訂閱已建立。' });
    } catch {
      setError('保存失敗，表單內容已保留。');
      onSaved({ kind: 'error' });
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="archive-sheet-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="archive-sheet" role="dialog" aria-modal="true" aria-labelledby="archive-sub-sheet-title" ref={dialogRef} data-testid="subscription-sheet">
        <header className="archive-sheet__header">
          <div>
            <span>{initial ? 'EDIT SUBSCRIPTION' : 'NEW SUBSCRIPTION'}</span>
            <h2 id="archive-sub-sheet-title">{initial ? '編輯訂閱服務' : '新增訂閱服務'}</h2>
          </div>
          <button type="button" className="archive-sheet__close" aria-label="關閉" onClick={onClose}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        <div className="archive-sheet__body">
          <section className="archive-group" aria-labelledby="archive-group-sub-basic">
            <h3 id="archive-group-sub-basic">服務</h3>
            <div className="archive-grid archive-grid--2">
              <TextField label="服務／平台名稱" value={name} required testId="subscription-name" onChange={setName} />
              <label className="archive-field">
                <span>方案類型</span>
                <input list="archive-purchase-types" value={purchaseType} onChange={(event) => setPurchaseType(event.target.value)} data-testid="subscription-plan" />
                <datalist id="archive-purchase-types">
                  {PAYMENT_TYPES.map((type) => <option value={type} key={type} />)}
                </datalist>
              </label>
              <SelectField label="分類" value={category} options={CATEGORY_OPTIONS} onChange={setCategory} />
              <SelectField label="狀態" value={status} options={STATUS_OPTIONS} testId="subscription-status" onChange={setStatus} />
            </div>
          </section>

          <section className="archive-group" aria-labelledby="archive-group-sub-money">
            <h3 id="archive-group-sub-money">金額與週期</h3>
            <div className="archive-grid archive-grid--2">
              <MoneyInput label="金額" currency={currency} value={amountMinor} testId="subscription-amount" onChange={setAmountMinor} />
              <label className="archive-field">
                <span>幣別</span>
                <select value={CURRENCIES.includes(currency) ? currency : 'other'} onChange={(event) => setCurrency(event.target.value === 'other' ? '' : event.target.value)} data-testid="subscription-currency">
                  {CURRENCIES.map((code) => <option value={code} key={code}>{code}</option>)}
                  <option value="other">其他…</option>
                </select>
              </label>
              {!CURRENCIES.includes(currency) && <TextField label="自訂幣別" value={currency} maxLength={3} onChange={(value) => setCurrency(value.toUpperCase())} />}
              <SelectField label="扣款週期" value={cycle} options={CYCLE_OPTIONS} testId="subscription-cycle" onChange={setCycle} />
              {cycle === 'custom' && (
                <TextField label="自訂天數" type="number" value={customDays} onChange={setCustomDays} />
              )}
              <TextField label="訂閱起始日" type="date" value={startDate} testId="subscription-start" onChange={setStartDate} />
              <TextField label="下次續費日" type="date" value={renewalDate} testId="subscription-renewal" onChange={setRenewalDate} />
            </div>
            <div className="archive-inline-row">
              <button
                type="button"
                className="archive-inline-button"
                onClick={() => setRenewalDate(nextRenewal(renewalDate || startDate, cycle, Number(customDays) || 30))}
              >
                依週期推算下次續費
              </button>
              <label className="archive-check">
                <input type="checkbox" checked={autoRenew} onChange={(event) => setAutoRenew(event.target.checked)} />
                <span>自動續訂</span>
              </label>
            </div>
            <p className="archive-hint">推算只是把日期往後移一格，不會扣款、不會寫入任何支出。</p>
          </section>

          <section className="archive-group" aria-labelledby="archive-group-sub-payment">
            <h3 id="archive-group-sub-payment">付款渠道與管理</h3>
            <div className="archive-grid archive-grid--2">
              <label className="archive-field">
                <span>付款渠道</span>
                <select value={paymentSourceId} onChange={(event) => setPaymentSourceId(event.target.value)} data-testid="subscription-payment-source">
                  <option value="">未指定</option>
                  {paymentSources.map((source) => (
                    <option value={source.id} key={source.id}>
                      {source.name}{source.lastFour ? ` · •••• ${source.lastFour}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <TextField label="管理訂閱網址" type="url" value={managementUrl} placeholder="https://" testId="subscription-url" onChange={setManagementUrl} />
            </div>
            <p className="archive-hint">只保存付款來源的引用，不會顯示完整卡號。</p>
            <label className="archive-field archive-field--wide">
              <span>備註</span>
              <textarea value={notes} rows={2} data-testid="subscription-notes" onChange={(event) => setNotes(event.target.value)} />
            </label>
          </section>

          {error && <p className="archive-form-error" role="alert" data-testid="subscription-save-error">{error}</p>}
        </div>

        <footer className="archive-sheet__footer">
          <button type="button" className="archive-secondary-button" onClick={onClose} disabled={saving}>取消</button>
          <button type="button" className="archive-primary-button" data-testid="subscription-save" onClick={submit} disabled={saving}>
            {saving ? '保存中…' : initial ? '保存變更' : '建立訂閱'}
          </button>
        </footer>
      </div>
    </div>
  );
}
