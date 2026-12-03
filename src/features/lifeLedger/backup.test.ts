import { describe, expect, it } from 'vitest';
import { MemoryLifeLedgerRepository } from './repository';
import { LifeLedgerMutationService } from './mutations';
import { loadLifeLedgerReadModel } from './readModel';
import { emptyPurchaseOrder, summarizePurchaseOrder, type PurchaseOrderAggregate } from './purchaseOrder';
import {
  applySnapshotRestore,
  collectLifeLedgerSnapshot,
  planSnapshotRestore,
  validateSnapshot,
} from './backup';

function order(overrides: Partial<PurchaseOrderAggregate> = {}): PurchaseOrderAggregate {
  return {
    ...emptyPurchaseOrder('TWD'),
    platform: '露天',
    shop: '月光小店',
    orderedAt: '2026-11-01',
    paidAt: '2026-11-02',
    status: 'paid',
    shipping: { domesticMinor: 6000, internationalMinor: 12000, proxyFeeMinor: 15000, currency: 'TWD' },
    proxyWarehouse: '東京中轉倉',
    products: [
      {
        id: 'product:a', name: '月光兔毛絨', kind: '毛絨', series: 'Rune', variant: '夜藍',
        quantity: 2, unitAmountMinor: 128050, discountMinor: 5000, taxMinor: 0, currency: 'TWD', receivedQuantity: 0,
      },
      {
        id: 'product:b', name: '星塵壓克力立牌', kind: '動漫周邊', series: 'Rune', variant: 'A',
        quantity: 1, unitAmountMinor: 48000, discountMinor: 0, taxMinor: 0, currency: 'TWD', receivedQuantity: 0,
      },
    ],
    parcels: [
      {
        id: 'parcel:a', label: '第一批', carrier: '黑貓', trackingNumber: 'TW123456789', status: 'in-transit',
        events: [{ id: 'logistics:1', at: '2026-11-05', label: '已攬收' }],
      },
    ],
    payments: [
      { id: 'payment:a', kind: 'payment', at: '2026-11-02', amountMinor: 272100, currency: 'TWD', channelRefId: 'ps-1' },
    ],
    receiptAssetIds: ['asset-receipt-1'],
    orderNote: '代購',
    ...overrides,
  };
}

function setup() {
  const repository = new MemoryLifeLedgerRepository();
  const service = new LifeLedgerMutationService(repository);
  return { repository, service };
}

describe('purchase order persistence', () => {
  it('creates, reloads, edits and reloads again without losing rows', async () => {
    const { repository, service } = setup();
    const created = await service.execute({
      type: 'CreatePurchaseOrder', commandId: 'ord-1',
      payload: { order: order(), notes: '代購訂單' },
    });
    expect(created.status).toBe('committed');
    expect(created.entityId).toBe('order:ord-1');

    const firstRead = await loadLifeLedgerReadModel(repository);
    expect(firstRead.purchaseOrderEntries).toHaveLength(1);
    const first = firstRead.purchaseOrderEntries[0];
    expect(first.notes).toBe('代購訂單');
    expect(first.purchaseOrder!.products).toHaveLength(2);
    expect(first.purchaseOrder!.parcels).toHaveLength(1);
    expect(first.source.legacyId).toBe('native:order:ord-1');
    expect(first.occurredAt).toBe('2026-11-01');

    // receipt + second parcel + refund, ids of existing rows untouched
    const updatedOrder = order({
      status: 'partial',
      products: order().products.map((product) => ({ ...product, receivedQuantity: product.id === 'product:a' ? 2 : 0 })),
      parcels: [
        ...order().parcels,
        { id: 'parcel:b', label: '第二批', carrier: '順豐', trackingNumber: 'SF987', status: 'pending', events: [] },
      ],
      payments: [
        ...order().payments,
        { id: 'payment:b', kind: 'refund', at: '2026-11-20', amountMinor: 5000, currency: 'TWD', channelRefId: 'ps-1' },
      ],
    });
    const updated = await service.execute({
      type: 'UpdatePurchaseOrder', commandId: 'ord-2', entityId: created.entityId, expectedRevision: 1,
      payload: { order: updatedOrder },
    });
    expect(updated.status).toBe('committed');
    expect(updated.revision).toBe(2);

    const secondRead = await loadLifeLedgerReadModel(repository);
    const reloaded = secondRead.purchaseOrderEntries[0].purchaseOrder!;
    expect(reloaded.products.map((product) => product.id)).toEqual(['product:a', 'product:b']);
    expect(reloaded.parcels.map((parcel) => parcel.id)).toEqual(['parcel:a', 'parcel:b']);
    const totals = summarizePurchaseOrder(reloaded).byCurrency[0];
    expect(totals.paidMinor).toBe(272100);
    expect(totals.refundedMinor).toBe(5000);
    expect(summarizePurchaseOrder(reloaded).receivedQuantity).toBe(2);
  });

  it('rejects a stale revision instead of overwriting', async () => {
    const { service } = setup();
    const created = await service.execute({ type: 'CreatePurchaseOrder', commandId: 'ord-3', payload: { order: order() } });
    await service.execute({
      type: 'UpdatePurchaseOrder', commandId: 'ord-4', entityId: created.entityId, expectedRevision: 1,
      payload: { order: order({ orderNote: '第二次' }) },
    });
    const stale = await service.execute({
      type: 'UpdatePurchaseOrder', commandId: 'ord-5', entityId: created.entityId, expectedRevision: 1,
      payload: { order: order({ orderNote: '第三次' }) },
    });
    expect(stale.status).toBe('conflict');
    expect(stale.revision).toBe(2);
  });

  it('rejects an invalid order before it reaches storage', async () => {
    const { repository, service } = setup();
    const rejected = await service.execute({
      type: 'CreatePurchaseOrder', commandId: 'ord-6', payload: { order: order({ products: [] }) },
    });
    expect(rejected.status).toBe('rejected');
    expect(rejected.errorCode).toBe('MISSING_PRODUCT');
    expect(await repository.getAllEntries()).toHaveLength(0);
  });

  it('soft deletes without touching assets or linked items', async () => {
    const { repository, service } = setup();
    const created = await service.execute({
      type: 'CreatePurchaseOrder', commandId: 'ord-7',
      payload: { order: order({ linkedItemEntryIds: ['item:keep-me'] }) },
    });
    const deleted = await service.execute({
      type: 'DeletePurchaseOrder', commandId: 'ord-8', entityId: created.entityId, expectedRevision: 1,
    });
    expect(deleted.status).toBe('committed');
    const entry = await repository.getEntryById(created.entityId);
    expect(entry!.deletedAt).toBeTruthy();
    expect(entry!.purchaseOrder!.receiptAssetIds).toEqual(['asset-receipt-1']);
    expect(entry!.purchaseOrder!.linkedItemEntryIds).toEqual(['item:keep-me']);
    const model = await loadLifeLedgerReadModel(repository);
    expect(model.purchaseOrderEntries).toHaveLength(1); // soft-deleted records stay readable
  });

  it('never creates a financial entry or an owned item', async () => {
    const { repository, service } = setup();
    await service.execute({ type: 'CreatePurchaseOrder', commandId: 'ord-9', payload: { order: order({ status: 'received' }) } });
    const entries = await repository.getAllEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].type).toBe('purchase-order');
    expect(entries[0].monetary).toBeUndefined();
    expect(entries[0].item).toBeUndefined();
    const model = await loadLifeLedgerReadModel(repository);
    expect(model.financeEntries).toHaveLength(0);
    expect(model.itemEntries).toHaveLength(0);
  });
});

describe('life ledger snapshot backup', () => {
  it('exports a versioned snapshot and validates its checksum', async () => {
    const { repository, service } = setup();
    await service.execute({ type: 'CreatePurchaseOrder', commandId: 'snap-1', payload: { order: order() } });
    const snapshot = await collectLifeLedgerSnapshot(repository);
    expect(snapshot.kind).toBe('life-ledger-snapshot');
    expect(snapshot.version).toBe(1);
    expect(snapshot.counts.entries).toBe(1);
    const validated = validateSnapshot(JSON.stringify(snapshot));
    expect(validated.ok).toBe(true);
    expect(validated.counts!.entries).toBe(1);
  });

  it('rejects a tampered snapshot', async () => {
    const { repository, service } = setup();
    await service.execute({ type: 'CreatePurchaseOrder', commandId: 'snap-2', payload: { order: order() } });
    const snapshot = await collectLifeLedgerSnapshot(repository);
    const tampered = { ...snapshot, data: { ...snapshot.data, entries: [{ ...snapshot.data.entries[0], title: '被改過' }] } };
    const validated = validateSnapshot(JSON.stringify(tampered));
    expect(validated.ok).toBe(false);
    expect(validated.errors[0]).toContain('校驗碼');
  });

  it('restores additively without deleting local records', async () => {
    const { repository, service } = setup();
    await service.execute({ type: 'CreatePurchaseOrder', commandId: 'snap-3', payload: { order: order() } });
    const snapshot = await collectLifeLedgerSnapshot(repository);

    // local-only record that must survive the restore
    await service.execute({ type: 'CreatePurchaseOrder', commandId: 'snap-4', payload: { order: order({ platform: '本地新增' }) } });

    const dryRun = await applySnapshotRestore(snapshot, { repository, dryRun: true });
    expect(dryRun.added).toBe(0);
    expect(dryRun.skipped).toBe(1);

    const plan = await planSnapshotRestore(snapshot, repository);
    expect(plan.added).toBe(0);

    const applied = await applySnapshotRestore(snapshot, { repository });
    expect(applied.added).toBe(0);
    const entries = await repository.getAllEntries();
    expect(entries).toHaveLength(2); // local-only record kept
  });

  it('adds missing records from a snapshot', async () => {
    const { repository: sourceRepo, service: sourceService } = setup();
    await sourceService.execute({ type: 'CreatePurchaseOrder', commandId: 'snap-5', payload: { order: order() } });
    const snapshot = await collectLifeLedgerSnapshot(sourceRepo);

    const { repository: targetRepo } = setup();
    const applied = await applySnapshotRestore(snapshot, { repository: targetRepo });
    expect(applied.added).toBe(1);
    const entries = await targetRepo.getAllEntries();
    expect(entries[0].id).toBe('order:snap-5');
    expect(entries[0].purchaseOrder!.products).toHaveLength(2);
  });
});
