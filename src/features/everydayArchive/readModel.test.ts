import { describe, expect, it } from 'vitest';
import type { LifeLedgerReadModel } from '@/features/lifeLedger/readModel';
import type { PaymentSource, SubscriptionRecord } from '@/types';
import { buildEverydayArchiveReadModel, computeItemUsageDays, matchesArchiveDateFilter } from './readModel';

const baseModel: LifeLedgerReadModel = {
  entries: [], deletedEntries: [], foodEntries: [], itemEntries: [], financeEntries: [], purchaseOrderEntries: [], recipes: [], cookingLogs: [], receipts: [], lifecycleEvents: [],
  nutritionTotals: { calories: 0, protein: 0, carbs: 0, fat: 0, water: 0 },
};

describe('Everyday Archive Phase A compatibility read model', () => {
  it('projects only canonical item entries and their lifecycle without copying finance or food', () => {
    const item = {
      id: 'item-1', type: 'item' as const, title: '月光杯', occurredAt: '2026-01-02', createdAt: '2026-01-02T00:00:00Z',
      source: { owner: 'life-ledger' as const, legacyId: 'item:ui:1', migrationVersion: 2 },
      notes: '旅行帶回來的杯子', item: { category: '杯具', lifecycleState: 'active' as const, startDate: '2026-01-02', usageDays: 12 },
    };
    const food = { ...item, id: 'food-1', type: 'food' as const, item: undefined };
    const expense = { ...item, id: 'expense-1', type: 'expense' as const, item: undefined };
    const lifecycle = {
      id: 'event-1', itemEntryId: 'item-1', sequence: 1, source: item.source, to: 'active' as const,
      action: 'created' as const, reason: '加入收藏', emotion: 'neutral', createdAt: '2026-01-02T00:00:00Z',
    };
    const model = { ...baseModel, entries: [item, food, expense], itemEntries: [item], foodEntries: [food], financeEntries: [expense], lifecycleEvents: [lifecycle] } as LifeLedgerReadModel;
    const result = buildEverydayArchiveReadModel(model, [], [], new Date(2026, 10, 19));
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ title: '月光杯', category: '杯具', sourceLegacyId: 'item:ui:1', revision: 1 });
    expect(result.items[0].usageDays).toBe(321);
    expect(result.items[0].lifecycleEvents).toEqual([lifecycle]);
  });

  it('derives usage days from dates and ignores the stored usageDays snapshot', () => {
    expect(computeItemUsageDays('2026-01-01', undefined, new Date(2026, 0, 31))).toBe(30);
    expect(computeItemUsageDays('2026-01-01', '2026-01-15', new Date(2026, 5, 1))).toBe(14);
    expect(computeItemUsageDays('2026-05-01', '2026-04-01', new Date(2026, 5, 1))).toBe(0);
    expect(computeItemUsageDays('', undefined, new Date(2026, 5, 1))).toBe(0);
  });

  it('keeps subscription count and fields while exposing only the payment source display name', () => {
    const subscription = {
      id: 'sub-1', serviceName: 'Moon Cloud', purchaseType: '軟體', purchaseDate: '2026-01-01', renewalDate: '2026-12-01',
      price: 120, billingCycle: 'monthly' as const, category: 'life' as const, paymentReason: '', notes: '私人備註', status: 'active' as const,
      autoRenew: true, paymentSourceId: 'pay-1', createdAt: 1, updatedAt: 1,
    } satisfies SubscriptionRecord;
    const payment = {
      id: 'pay-1', name: '日常錢包', type: 'bank-card' as const, lastFour: '1234', isArchived: false, createdAt: '2026-01-01',
    } satisfies PaymentSource;
    const result = buildEverydayArchiveReadModel(baseModel, [subscription], [payment]);
    expect(result.subscriptions).toHaveLength(1);
    expect(result.subscriptions[0]).toMatchObject({ name: 'Moon Cloud', amount: 120, paymentLabel: '日常錢包' });
    expect(JSON.stringify(result.subscriptions[0])).not.toContain('1234');
  });

  it('filters dates without manufacturing dates for missing values', () => {
    const now = new Date(2026, 10, 14);
    expect(matchesArchiveDateFilter('2026-11-01', 'recent90', now)).toBe(true);
    expect(matchesArchiveDateFilter('2025-11-01', 'year', now)).toBe(false);
    expect(matchesArchiveDateFilter('', 'recent90', now)).toBe(false);
  });
});

