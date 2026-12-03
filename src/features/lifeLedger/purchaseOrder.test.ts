import { describe, expect, it } from 'vitest';
import {
  emptyPurchaseOrder,
  formatMinor,
  normalizePurchaseOrder,
  parseAmountToMinor,
  purchaseOrderTitle,
  summarizePurchaseOrder,
  validatePurchaseOrder,
  type PurchaseOrderAggregate,
} from './purchaseOrder';

function product(overrides: Partial<PurchaseOrderAggregate['products'][number]> = {}) {
  return {
    id: 'product:1', name: '月光兔毛絨', kind: '毛絨', series: 'Rune', variant: '夜藍',
    quantity: 2, unitAmountMinor: 128050, discountMinor: 5000, taxMinor: 0,
    currency: 'TWD', receivedQuantity: 0, ...overrides,
  };
}

function baseOrder(overrides: Partial<PurchaseOrderAggregate> = {}): PurchaseOrderAggregate {
  return {
    ...emptyPurchaseOrder('TWD'),
    platform: '露天',
    shop: '月光小店',
    orderedAt: '2026-11-01',
    products: [product()],
    ...overrides,
  };
}

describe('purchase order aggregate', () => {
  it('sums one currency without float drift', () => {
    const summary = summarizePurchaseOrder(baseOrder({
      shipping: { domesticMinor: 6000, internationalMinor: 0, proxyFeeMinor: 15000, currency: 'TWD' },
    }));
    expect(summary.byCurrency).toHaveLength(1);
    const twd = summary.byCurrency[0];
    expect(twd.currency).toBe('TWD');
    expect(twd.itemsMinor).toBe(256100);
    expect(twd.discountMinor).toBe(5000);
    expect(twd.grandMinor).toBe(256100 - 5000 + 6000 + 15000);
    expect(twd.grandMinor).toBe(272100);
  });

  it('never adds different currencies together', () => {
    const summary = summarizePurchaseOrder(baseOrder({
      products: [
        product({ id: 'product:1', currency: 'TWD', quantity: 1, unitAmountMinor: 100000, discountMinor: 0 }),
        product({ id: 'product:2', currency: 'JPY', quantity: 1, unitAmountMinor: 480000, discountMinor: 0 }),
      ],
    }));
    expect(summary.byCurrency.map((bucket) => bucket.currency)).toEqual(['JPY', 'TWD']);
    const jpy = summary.byCurrency.find((bucket) => bucket.currency === 'JPY')!;
    const twd = summary.byCurrency.find((bucket) => bucket.currency === 'TWD')!;
    expect(jpy.grandMinor).toBe(480000);
    expect(twd.grandMinor).toBe(100000);
    // there is no combined total field at all
    expect(Object.keys(summary)).not.toContain('grandTotalMinor');
  });

  it('keeps payments and refunds apart', () => {
    const summary = summarizePurchaseOrder(baseOrder({
      payments: [
        { id: 'payment:1', kind: 'payment', at: '2026-11-02', amountMinor: 272100, currency: 'TWD', channelRefId: 'ps-1' },
        { id: 'payment:2', kind: 'refund', at: '2026-11-09', amountMinor: 50000, currency: 'TWD', channelRefId: 'ps-1' },
      ],
    }));
    const twd = summary.byCurrency.find((bucket) => bucket.currency === 'TWD')!;
    expect(twd.paidMinor).toBe(272100);
    expect(twd.refundedMinor).toBe(50000);
    expect(twd.grandMinor).toBe(251100);
    // refunds never reduce the goods total; they are their own bucket
  });

  it('counts ordered and received quantities from products, not parcels', () => {
    const summary = summarizePurchaseOrder(baseOrder({
      products: [product({ quantity: 3, receivedQuantity: 1 }), product({ id: 'product:2', quantity: 2, receivedQuantity: 2 })],
      parcels: [
        { id: 'parcel:1', label: '第一批', status: 'delivered', events: [] },
        { id: 'parcel:2', label: '第二批', status: 'in-transit', events: [] },
      ],
    }));
    expect(summary.orderedQuantity).toBe(5);
    expect(summary.receivedQuantity).toBe(3);
    expect(summary.parcelCount).toBe(2);
    expect(summary.productCount).toBe(2);
  });

  it('rejects an order without products and keeps ids unique', () => {
    const issues = validatePurchaseOrder(baseOrder({ products: [] }));
    expect(issues.map((issue) => issue.code)).toContain('MISSING_PRODUCT');

    const duplicate = validatePurchaseOrder(baseOrder({
      products: [product({ id: 'same' }), product({ id: 'same' })],
    }));
    expect(duplicate.map((issue) => issue.code)).toContain('DUPLICATE_PRODUCT_ID');
  });

  it('rejects received quantity above the ordered quantity and bad currencies', () => {
    const issues = validatePurchaseOrder(baseOrder({
      products: [product({ quantity: 2, receivedQuantity: 5, currency: 'twd' })],
    }));
    const codes = issues.map((issue) => issue.code);
    expect(codes).toContain('INVALID_RECEIVED');
    expect(codes).toContain('INVALID_CURRENCY');
  });

  it('refuses a payment channel that looks like a card number', () => {
    const issues = validatePurchaseOrder(baseOrder({
      payments: [{ id: 'payment:1', kind: 'payment', at: '2026-11-02', amountMinor: 100, currency: 'TWD', channelRefId: '4111111111111111' }],
    }));
    expect(issues.map((issue) => issue.code)).toContain('UNSAFE_CHANNEL_REF');
  });

  it('parses typed amounts into integer minor units', () => {
    expect(parseAmountToMinor('1280', 'TWD')).toBe(128000);
    expect(parseAmountToMinor('1280.5', 'TWD')).toBe(128050);
    expect(parseAmountToMinor('0.07', 'TWD')).toBe(7);
    expect(parseAmountToMinor('1,280.05', 'TWD')).toBe(128005);
    expect(parseAmountToMinor('4800', 'JPY')).toBe(4800);
    expect(parseAmountToMinor('', 'TWD')).toBeNull();
    expect(parseAmountToMinor('abc', 'TWD')).toBeNull();
    // 0.1 + 0.2 style drift is impossible because everything is an integer
    expect(parseAmountToMinor('0.1', 'TWD')! + parseAmountToMinor('0.2', 'TWD')!).toBe(30);
  });

  it('formats minor units per currency', () => {
    expect(formatMinor(272100, 'TWD')).toMatch(/2,721/);
    expect(formatMinor(4800, 'JPY')).toMatch(/4,?800/);
  });

  it('normalizes a damaged record instead of throwing', () => {
    const normalized = normalizePurchaseOrder({ platform: 7, currency: 'nope', products: 'x', parcels: null } as never, 'TWD');
    expect(normalized.platform).toBe('');
    expect(normalized.currency).toBe('TWD');
    expect(normalized.products).toEqual([]);
    expect(normalized.parcels).toEqual([]);
    expect(normalized.payments).toEqual([]);
    expect(normalized.receiptAssetIds).toEqual([]);
    expect(normalized.status).toBe('placed');
  });

  it('derives a non-empty title', () => {
    expect(purchaseOrderTitle(baseOrder())).toBe('露天 · 月光兔毛絨');
    expect(purchaseOrderTitle(baseOrder({ platform: '', products: [] }))).toBe('未填平台');
  });
});
