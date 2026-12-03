/**
 * Everyday Archive — Quick Record + Receipt projection.
 *
 * Everything here is a PURE projection of the canonical Life Ledger entry.
 * No second financial fact is stored: the receipt is derived on demand.
 *
 * Scope of this file is deliberately narrow: it only understands what the
 * current `expense` schema can actually hold. Multi-item lines, tax, shipping,
 * tips and refunds need an additive contract that is still awaiting approval,
 * so they are NOT modelled here.
 */

import type { LifeLedgerEntry } from '@/features/lifeLedger/domain';

export interface ReceiptLine {
  name: string;
  quantity: number;
  unitMinor: number;
  amountMinor: number;
  note?: string;
}

export interface ReceiptModel {
  /** merchant / platform, falls back to the recorded title */
  merchant: string;
  title: string;
  occurredAt: string;
  currency: string;
  lines: ReceiptLine[];
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  paymentLabel?: string;
  note?: string;
}

export interface QuickRecordDraft {
  amountText: string;
  title: string;
  date: string;
  currency: string;
  /** canonical PaymentSource id, stored in `monetary.accountId` */
  paymentSourceId: string;
  note: string;
}

export const QUICK_RECORD_CURRENCIES = ['TWD', 'JPY', 'USD', 'CNY', 'HKD', 'EUR', 'KRW'] as const;

/**
 * A real member of `LedgerCategory` (`types/index.ts`). Earlier builds wrote the
 * free-form string `未分類`, which the mutation writer accepts (it only checks
 * for a non-empty id) but which is not part of the official category set.
 */
export const DEFAULT_SPEND_CATEGORY = '其他';
/** read-only tolerance for records written before B1.1 */
export const LEGACY_SPEND_CATEGORY = '未分類';
/**
 * The canonical account fallback. `canonicalFinanceStore` itself projects a
 * missing account as `'default'`, so this is an existing id, not an invention.
 */
export const DEFAULT_SPEND_ACCOUNT = 'default';

/** local calendar date of an ISO timestamp — never slice(0, 10), that is the UTC day */
export function localDayKey(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso.slice(0, 10);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function todayLocalKey(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function minorDigits(currency: string): number {
  return currency === 'JPY' || currency === 'KRW' ? 0 : 2;
}

/** "1,280.5" → 128050 for TWD; rejects empty / non numeric */
export function parseAmountMinor(text: string, currency: string): number | null {
  const cleaned = text.replace(/,/g, '').replace(/[^\d.]/g, '');
  if (!cleaned || cleaned === '.') return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * (10 ** minorDigits(currency)));
}

export function formatAmount(minor: number, currency: string, locale = 'zh-TW'): string {
  const digits = minorDigits(currency);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits,
    }).format(minor / (10 ** digits));
  } catch {
    return `${(minor / (10 ** digits)).toFixed(digits)} ${currency}`;
  }
}

/** plain grouped number, used where the currency code is shown separately */
export function formatNumber(minor: number, currency: string, locale = 'zh-TW'): string {
  const digits = minorDigits(currency);
  return new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
    .format(minor / (10 ** digits));
}

export interface SpendRow {
  id: string;
  title: string;
  occurredAt: string;
  dayKey: string;
  amountMinor: number;
  currency: string;
  note?: string;
  revision: number;
  /** true when the record has no category beyond the default sentinel */
  uncategorised: boolean;
}

export function isSpendEntry(entry: LifeLedgerEntry): boolean {
  return entry.type === 'expense' && !entry.deletedAt && Boolean(entry.monetary);
}

/**
 * Spend rows for the timeline. `occurredAt` is projected through `localDayKey`
 * so a record recorded at 23:59 and one at 00:01 land on different days.
 */
export function projectSpendRows(entries: readonly LifeLedgerEntry[]): SpendRow[] {
  return entries
    .filter(isSpendEntry)
    .map((entry) => ({
      id: entry.id,
      title: entry.title,
      occurredAt: entry.occurredAt,
      dayKey: localDayKey(entry.occurredAt),
      amountMinor: Math.abs(entry.monetary!.amountMinor),
      currency: entry.monetary!.currency,
      note: entry.notes,
      revision: entry.revision ?? 1,
      uncategorised: !entry.monetary?.categoryId
        || entry.monetary.categoryId === DEFAULT_SPEND_CATEGORY
        || entry.monetary.categoryId === LEGACY_SPEND_CATEGORY,
    }))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || a.title.localeCompare(b.title, 'zh-TW'));
}

export interface TrashRow {
  id: string;
  title: string;
  amountMinor: number;
  currency: string;
  deletedAt: string;
  revision: number;
}

/**
 * Deleted financial entries for the trash. Deliberately separate from
 * projectSpendRows: a trashed record must never be counted as a spend, but its
 * amount and deletion time stay readable so the user can decide what to restore.
 */
export function projectTrashRows(entries: readonly LifeLedgerEntry[]): TrashRow[] {
  return entries
    .filter((entry) => (entry.type === 'expense' || entry.type === 'income')
      && Boolean(entry.monetary) && Boolean(entry.deletedAt))
    .map((entry) => ({
      id: entry.id,
      title: entry.title,
      amountMinor: Math.abs(entry.monetary!.amountMinor),
      currency: entry.monetary!.currency,
      deletedAt: entry.deletedAt!,
      revision: entry.revision ?? 1,
    }))
    .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt) || a.title.localeCompare(b.title, 'zh-TW'));
}

export interface DaySummary {
  dayKey: string;
  /** one bucket per currency, never merged */
  totals: { currency: string; amountMinor: number }[];
  count: number;
}

export function summarizeDay(rows: readonly SpendRow[], dayKey: string): DaySummary {
  const buckets = new Map<string, number>();
  let count = 0;
  for (const row of rows) {
    if (row.dayKey !== dayKey) continue;
    count += 1;
    buckets.set(row.currency, (buckets.get(row.currency) ?? 0) + row.amountMinor);
  }
  return {
    dayKey,
    count,
    totals: [...buckets.entries()]
      .map(([currency, amountMinor]) => ({ currency, amountMinor }))
      .sort((a, b) => a.currency.localeCompare(b.currency)),
  };
}

/**
 * Receipt for one canonical expense entry.
 *
 * A plain spend has no line items in the current schema, so the receipt shows
 * exactly one line: what was recorded. It never invents extra items and never
 * splits the amount to look richer.
 */
export function receiptFromEntry(
  entry: LifeLedgerEntry,
  options: { merchant?: string; paymentLabel?: string } = {},
): ReceiptModel | null {
  if (!entry.monetary) return null;
  const amountMinor = Math.abs(entry.monetary.amountMinor);
  const currency = entry.monetary.currency;
  const merchant = options.merchant?.trim() || entry.title;
  return {
    merchant,
    title: entry.title,
    occurredAt: entry.occurredAt,
    currency,
    lines: [{
      name: entry.title,
      quantity: 1,
      unitMinor: amountMinor,
      amountMinor,
    }],
    subtotalMinor: amountMinor,
    discountMinor: 0,
    taxMinor: 0,
    totalMinor: amountMinor,
    paymentLabel: options.paymentLabel,
    note: entry.notes,
  };
}

/* ══════════════════════════════════════
   Receipt presentation (derived, never stored)
   ══════════════════════════════════════ */

/**
 * One receipt, one total. Lines are the source of truth for the subtotal and
 * the subtotal + discount + tax must equal the total, otherwise the printed
 * paper and the stored record can drift apart. Amounts stay in integer minor
 * units; nothing here rounds.
 */
export function normalizeReceipt(model: ReceiptModel): ReceiptModel {
  const lines = model.lines.length > 0 ? model.lines : [{
    name: model.title, quantity: 1, unitMinor: model.totalMinor, amountMinor: model.totalMinor,
  }];
  const subtotalMinor = model.subtotalMinor > 0
    ? model.subtotalMinor
    : lines.reduce((sum, line) => sum + line.amountMinor, 0);
  return {
    ...model,
    merchant: model.merchant.trim() || model.title,
    lines,
    subtotalMinor,
    totalMinor: subtotalMinor - model.discountMinor + model.taxMinor,
  };
}

export interface ReceiptPrivacy {
  /** hide merchant name and the recorded title */
  hideMerchant: boolean;
  /** hide the payment channel line */
  hidePayment: boolean;
  /** hide the free-text note */
  hideNote: boolean;
}

export const RECEIPT_PRIVACY_NONE: ReceiptPrivacy = { hideMerchant: false, hidePayment: false, hideNote: false };

const HIDDEN_MERCHANT = '商家已隱藏';
const HIDDEN_LINE = '品項已隱藏';

/**
 * The on-screen paper and the PNG must always show the SAME thing, so the
 * privacy switch rewrites the model once and both surfaces consume the result.
 */
export function applyReceiptPrivacy(model: ReceiptModel, privacy: ReceiptPrivacy): ReceiptModel {
  if (!privacy.hideMerchant && !privacy.hidePayment && !privacy.hideNote) return model;
  return {
    ...model,
    merchant: privacy.hideMerchant ? HIDDEN_MERCHANT : model.merchant,
    title: privacy.hideMerchant ? HIDDEN_MERCHANT : model.title,
    lines: privacy.hideMerchant
      ? model.lines.map((line) => ({ ...line, name: HIDDEN_LINE }))
      : model.lines,
    paymentLabel: privacy.hidePayment ? undefined : model.paymentLabel,
    note: privacy.hideNote ? undefined : model.note,
  };
}

/** `2026-11-19 21:04`, local time, never the UTC slice */
export function formatReceiptStamp(iso: string): string {
  const parsed = new Date(iso);
  if (!Number.isFinite(parsed.getTime())) return iso.slice(0, 10);
  const date = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
  return `${date} ${String(parsed.getHours()).padStart(2, '0')}:${String(parsed.getMinutes()).padStart(2, '0')}`;
}

/** signed discount label: 0 hides, positive is a reduction, negative a surcharge */
export function discountLabel(minor: number, currency: string): string | null {
  if (minor === 0) return null;
  return `${minor > 0 ? '−' : '+'}${formatNumber(Math.abs(minor), currency)}`;
}

/** validates the three required fields only; everything else is optional */
export function validateDraft(draft: QuickRecordDraft): { amountMinor: number; issues: string[] } {
  const issues: string[] = [];
  const amountMinor = parseAmountMinor(draft.amountText, draft.currency);
  if (amountMinor === null || amountMinor <= 0) issues.push('請填寫大於 0 的金額。');
  if (!draft.title.trim()) issues.push('請填寫名稱。');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) issues.push('日期格式不正確。');
  return { amountMinor: amountMinor ?? 0, issues };
}

/** draft → command payload; the expense amount must be NEGATIVE to stay an expense */
export function draftToPayload(draft: QuickRecordDraft, amountMinor: number) {
  return {
    title: draft.title.trim(),
    // local noon keeps the record on the intended local day in any timezone
    occurredAt: `${draft.date}T12:00:00`,
    // the canonical writer derives the entry type from the sign:
    // a positive amount would become `income`, so a spend is always negative
    amountMinor: -Math.abs(amountMinor),
    currency: draft.currency,
    accountId: draft.paymentSourceId || DEFAULT_SPEND_ACCOUNT,
    categoryId: DEFAULT_SPEND_CATEGORY,
    origin: 'manual' as const,
    note: draft.note.trim() || undefined,
  };
}
