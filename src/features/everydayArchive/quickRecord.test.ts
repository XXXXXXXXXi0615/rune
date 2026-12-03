import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SPEND_ACCOUNT,
  DEFAULT_SPEND_CATEGORY,
  LEGACY_SPEND_CATEGORY,
  applyReceiptPrivacy,
  discountLabel,
  draftToPayload,
  localDayKey,
  normalizeReceipt,
  parseAmountMinor,
  projectSpendRows,
  projectTrashRows,
  receiptFromEntry,
  RECEIPT_PRIVACY_NONE,
  type ReceiptModel,
} from './quickRecord';
import type { LifeLedgerEntry } from '@/features/lifeLedger/domain';

const base: ReceiptModel = {
  merchant: '月光書店',
  title: '月光書店',
  occurredAt: '2026-11-19T12:00:00',
  currency: 'TWD',
  lines: [{ name: '詩集', quantity: 2, unitMinor: 24000, amountMinor: 48000 }],
  subtotalMinor: 48000,
  discountMinor: 0,
  taxMinor: 0,
  totalMinor: 48000,
  paymentLabel: '月光錢包',
  note: '簽名版',
};

function entry(): LifeLedgerEntry {
  return {
    id: 'fin:test:1',
    type: 'expense',
    title: '燕麥拿鐵',
    occurredAt: '2026-11-19T12:00:00',
    createdAt: '2026-11-19T12:00:00',
    updatedAt: '2026-11-19T12:00:00',
    revision: 1,
    source: { owner: 'life-ledger', legacyId: 'native:test', migrationVersion: 3 },
    monetary: { amountMinor: -13500, currency: 'TWD', accountId: 'default', categoryId: '其他', origin: 'manual' },
  } as LifeLedgerEntry;
}

describe('receipt projection', () => {
  it('keeps one total: subtotal − discount + tax', () => {
    const model = normalizeReceipt({ ...base, discountMinor: 5000, taxMinor: 1200 });
    expect(model.totalMinor).toBe(48000 - 5000 + 1200);
    expect(model.subtotalMinor).toBe(48000);
  });

  it('derives the subtotal from the lines when it is missing', () => {
    const model = normalizeReceipt({ ...base, subtotalMinor: 0, lines: [
      { name: 'a', quantity: 1, unitMinor: 100, amountMinor: 100 },
      { name: 'b', quantity: 2, unitMinor: 250, amountMinor: 500 },
    ] });
    expect(model.subtotalMinor).toBe(600);
    expect(model.totalMinor).toBe(600);
  });

  it('never invents a second amount for a canonical entry', () => {
    const model = receiptFromEntry(entry())!;
    expect(model.totalMinor).toBe(13500);
    expect(model.lines).toHaveLength(1);
    expect(model.lines[0].amountMinor).toBe(13500);
    expect(model.discountMinor).toBe(0);
    expect(model.taxMinor).toBe(0);
  });

  it('shows discounts with a sign and hides zero rows', () => {
    expect(discountLabel(0, 'TWD')).toBeNull();
    expect(discountLabel(5000, 'TWD')).toBe('−50.00');
    expect(discountLabel(-5000, 'TWD')).toBe('+50.00');
  });

  it('redacts merchant, line names, payment and note in one pass', () => {
    const hidden = applyReceiptPrivacy(base, { hideMerchant: true, hidePayment: true, hideNote: true });
    expect(hidden.merchant).toBe('商家已隱藏');
    expect(hidden.lines[0].name).toBe('品項已隱藏');
    expect(hidden.paymentLabel).toBeUndefined();
    expect(hidden.note).toBeUndefined();
    // the money is untouched by redaction
    expect(hidden.totalMinor).toBe(base.totalMinor);
    expect(applyReceiptPrivacy(base, RECEIPT_PRIVACY_NONE)).toBe(base);
  });
});

describe('quick record contract', () => {
  it('writes an expense as a negative amount with an official category id', () => {
    const payload = draftToPayload({ amountText: '135', title: '燕麥拿鐵', date: '2026-11-19', currency: 'TWD', paymentSourceId: '', note: '' }, 13500);
    expect(payload.amountMinor).toBe(-13500);
    expect(payload.categoryId).toBe(DEFAULT_SPEND_CATEGORY);
    expect(payload.categoryId).toBe('其他');
    expect(payload.accountId).toBe(DEFAULT_SPEND_ACCOUNT);
    expect(payload.occurredAt).toBe('2026-11-19T12:00:00');
  });

  it('uses the selected canonical payment source as the account', () => {
    const payload = draftToPayload({ amountText: '1', title: 'x', date: '2026-11-19', currency: 'TWD', paymentSourceId: 'cash-1', note: '   ' }, 100);
    expect(payload.accountId).toBe('cash-1');
    expect(payload.note).toBeUndefined();
  });

  it('treats the legacy sentinel as uncategorised but never writes it', () => {
    const rows = projectSpendRows([entry(), {
      ...entry(),
      id: 'fin:test:2',
      monetary: { amountMinor: -100, currency: 'TWD', accountId: 'default', categoryId: LEGACY_SPEND_CATEGORY, origin: 'manual' },
    } as LifeLedgerEntry]);
    expect(rows.every((row) => row.uncategorised)).toBe(true);
    expect(DEFAULT_SPEND_CATEGORY).not.toBe(LEGACY_SPEND_CATEGORY);
  });

  it('parses amounts with the currency minor-unit digits', () => {
    expect(parseAmountMinor('1,280.5', 'TWD')).toBe(128050);
    expect(parseAmountMinor('1200', 'JPY')).toBe(1200);
    expect(parseAmountMinor('12.345', 'USD')).toBe(1235);
    expect(parseAmountMinor('', 'TWD')).toBeNull();
  });

  it('buckets a day by the local calendar day, never the UTC slice', () => {
    // 23:30 in UTC+8 is still the 19th locally, but the 20th would be wrong
    expect(localDayKey('2026-11-19T23:30:00+08:00')).toBe('2026-11-19');
    expect(localDayKey('2026-11-19T00:30:00+08:00')).toBe('2026-11-19');
  });
});

describe('trash projection', () => {
  it('keeps only deleted financial entries and sorts by deletion time', () => {
    const entries = [
      entry(),
      { ...entry(), id: 'fin:deleted-old', title: '舊的', deletedAt: '2026-11-18T10:00:00Z', revision: 2 },
      { ...entry(), id: 'fin:deleted-new', title: '新的', deletedAt: '2026-11-19T10:00:00Z', revision: 3 },
      { ...entry(), id: 'food:1', type: 'food' as const },
    ];
    const rows = projectTrashRows(entries);
    expect(rows.map((row) => row.id)).toEqual(['fin:deleted-new', 'fin:deleted-old']);
    expect(rows[0]).toMatchObject({ amountMinor: 13500, currency: 'TWD', revision: 3 });
  });

  it('ignores a deleted entry with no monetary payload', () => {
    const entries = [{ ...entry(), id: 'fin:no-money', deletedAt: '2026-11-19T10:00:00Z', monetary: undefined }];
    expect(projectTrashRows(entries)).toEqual([]);
  });
});
