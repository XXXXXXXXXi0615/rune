import type { LifeLedgerEntry, LifeLedgerItemLifecycleEvent } from '@/features/lifeLedger/domain';
import type { LifeLedgerReadModel } from '@/features/lifeLedger/readModel';
import {
  normalizePurchaseOrder,
  summarizePurchaseOrder,
  type PurchaseOrderAggregate,
  type PurchaseOrderSummary,
} from '@/features/lifeLedger/purchaseOrder';
import type { PaymentSource, SubscriptionRecord } from '@/types';

export type EverydayArchiveCategory = 'orders' | 'subscriptions' | 'deliveries' | 'items';
export type EverydayArchiveDateFilter = 'all' | 'year' | 'recent90';

export interface EverydayArchiveItem {
  id: string;
  revision: number;
  title: string;
  category: string;
  lifecycleState: NonNullable<LifeLedgerEntry['item']>['lifecycleState'];
  startDate: string;
  endDate?: string;
  /** Calendar days derived from startDate → endDate (or today), never a copied stat. */
  usageDays: number;
  notes: string;
  sourceLegacyId: string;
  /** Existing canonical asset reference; display only, no second photo store. */
  assetId?: string;
  lifecycleEvents: LifeLedgerItemLifecycleEvent[];
}

export interface EverydayArchiveSubscription {
  id: string;
  name: string;
  purchaseType: string;
  purchaseDate: string;
  renewalDate: string;
  amount: number;
  currency: string;
  billingCycle: SubscriptionRecord['billingCycle'];
  category: SubscriptionRecord['category'];
  status: SubscriptionRecord['status'];
  autoRenew: boolean;
  paymentLabel?: string;
  notes: string;
  /* B1 — fields the archive editor can now write without a second store */
  planName?: string;
  managementUrl?: string;
  paymentSourceId?: string;
  customCycleDays?: number;
}

export interface EverydayArchiveOrder {
  id: string;
  title: string;
  platform: string;
  shop?: string;
  status: PurchaseOrderAggregate['status'];
  orderedAt: string;
  paidAt?: string;
  currency: string;
  summary: PurchaseOrderSummary;
  productNames: string;
  order: PurchaseOrderAggregate;
  notes: string;
  revision: number;
  updatedAt: string;
}

export const ITEM_STATE_LABEL: Record<EverydayArchiveItem['lifecycleState'], string> = {
  active: '使用中', idle: '閒置', aging: '漸老', farewell: '告別期', retired: '已退役',
};

export const SUBSCRIPTION_STATUS_LABEL: Record<EverydayArchiveSubscription['status'], string> = {
  active: '使用中', paused: '已暫停', cancelled: '已取消', trial: '試用中',
};

export const BILLING_LABEL: Record<EverydayArchiveSubscription['billingCycle'], string> = {
  weekly: '每週', monthly: '每月', quarterly: '每季', yearly: '每年', custom: '自訂週期', 'one-time': '單次購買',
};

export interface EverydayArchiveReadModel {
  items: EverydayArchiveItem[];
  subscriptions: EverydayArchiveSubscription[];
  orders: EverydayArchiveOrder[];
}

function validDate(value: string | undefined): string {  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '';
}

function dateOnlyUtc(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isFinite(time) ? time : null;
}

/**
 * Lifecycle "usage days" are a read projection, not a stored fact. The canonical
 * entry keeps a snapshot for compatibility, but a stale snapshot must never
 * outrank the start/end dates the user can edit.
 */
export function computeItemUsageDays(startDate: string, endDate?: string, now = new Date()): number {
  const start = dateOnlyUtc(validDate(startDate));
  if (start === null) return 0;
  const endValue = validDate(endDate);
  const end = endValue
    ? dateOnlyUtc(endValue)
    : Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  if (end === null || end < start) return 0;
  return Math.max(0, Math.floor((end - start) / 86_400_000));
}

export function projectEverydayArchiveItems(model: LifeLedgerReadModel, now = new Date()): EverydayArchiveItem[] {
  const lifecycleByItem = new Map<string, LifeLedgerItemLifecycleEvent[]>();
  for (const event of model.lifecycleEvents) {
    const current = lifecycleByItem.get(event.itemEntryId) ?? [];
    current.push(event);
    lifecycleByItem.set(event.itemEntryId, current);
  }

  return model.itemEntries
    .filter((entry): entry is LifeLedgerEntry & { item: NonNullable<LifeLedgerEntry['item']> } => Boolean(entry.item) && !entry.deletedAt)
    .map((entry) => {
      const startDate = validDate(entry.item.startDate || entry.occurredAt);
      const endDate = validDate(entry.item.endDate) || undefined;
      return {
        id: entry.id,
        revision: entry.revision ?? 1,
        title: entry.title,
        category: entry.item.category || '未分類',
        lifecycleState: entry.item.lifecycleState,
        startDate,
        endDate,
        usageDays: computeItemUsageDays(startDate, endDate, now),
        notes: entry.notes ?? '',
        sourceLegacyId: entry.source.legacyId.replace(/^object-memory:/, '') || entry.id,
        assetId: entry.assetId,
        lifecycleEvents: [...(lifecycleByItem.get(entry.id) ?? [])]
          .sort((a, b) => a.sequence - b.sequence || a.createdAt.localeCompare(b.createdAt)),
      };
    })
    .sort((a, b) => b.startDate.localeCompare(a.startDate) || a.title.localeCompare(b.title, 'zh-TW'));
}

export function projectEverydayArchiveSubscriptions(
  subscriptions: readonly SubscriptionRecord[],
  paymentSources: readonly PaymentSource[],
): EverydayArchiveSubscription[] {
  const paymentLabels = new Map(paymentSources.map((source) => [source.id, source.name.trim()]));
  return subscriptions.map((subscription) => ({
    id: subscription.id,
    name: (subscription.name || subscription.serviceName || '未命名訂閱').trim(),
    purchaseType: subscription.purchaseType?.trim() || '訂閱服務',
    purchaseDate: validDate(subscription.startDate || subscription.purchaseDate),
    renewalDate: validDate(subscription.nextBillingDate || subscription.renewalDate),
    amount: Number.isFinite(subscription.amount) ? subscription.amount! : Number.isFinite(subscription.price) ? subscription.price : 0,
    currency: subscription.currency?.trim() || 'TWD',
    billingCycle: subscription.billingCycle,
    category: subscription.category,
    status: subscription.status,
    autoRenew: subscription.autoRenew,
    paymentLabel: subscription.paymentSourceId
      ? paymentLabels.get(subscription.paymentSourceId)
      : subscription.paymentPlatform?.trim() || undefined,
    notes: (subscription.note || subscription.notes || '').trim(),
    planName: subscription.purchaseType?.trim() || undefined,
    managementUrl: subscription.renewalUrl?.trim() || undefined,
    paymentSourceId: subscription.paymentSourceId,
    customCycleDays: subscription.customCycleDays,
  })).sort((a, b) => (b.renewalDate || b.purchaseDate).localeCompare(a.renewalDate || a.purchaseDate) || a.name.localeCompare(b.name, 'zh-TW'));
}

export function projectEverydayArchiveOrders(model: LifeLedgerReadModel): EverydayArchiveOrder[] {
  return model.purchaseOrderEntries
    .filter((entry) => !entry.deletedAt && entry.purchaseOrder)
    .map((entry) => {
      const order = normalizePurchaseOrder(entry.purchaseOrder, entry.purchaseOrder?.currency);
      return {
        id: entry.id,
        title: entry.title,
        platform: order.platform,
        shop: order.shop,
        status: order.status,
        orderedAt: validDate(order.orderedAt) || validDate(entry.occurredAt),
        paidAt: validDate(order.paidAt) || undefined,
        currency: order.currency,
        summary: summarizePurchaseOrder(order),
        productNames: order.products.map((product) => product.name).filter(Boolean).join('、'),
        order,
        notes: (entry.notes ?? '').trim(),
        revision: entry.revision ?? 1,
        updatedAt: entry.updatedAt ?? entry.createdAt,
      };
    })
    .sort((a, b) => (b.orderedAt || b.updatedAt).localeCompare(a.orderedAt || a.updatedAt) || a.title.localeCompare(b.title, 'zh-TW'));
}

export function buildEverydayArchiveReadModel(
  model: LifeLedgerReadModel,
  subscriptions: readonly SubscriptionRecord[],
  paymentSources: readonly PaymentSource[],
  now = new Date(),
): EverydayArchiveReadModel {
  return {
    items: projectEverydayArchiveItems(model, now),
    subscriptions: projectEverydayArchiveSubscriptions(subscriptions, paymentSources),
    orders: projectEverydayArchiveOrders(model),
  };
}

export function matchesArchiveDateFilter(value: string, filter: EverydayArchiveDateFilter, now = new Date()): boolean {
  if (filter === 'all') return true;
  const date = validDate(value);
  if (!date) return false;
  if (filter === 'year') return date.startsWith(String(now.getFullYear()));
  const parsed = new Date(`${date}T00:00:00`).getTime();
  if (!Number.isFinite(parsed)) return false;
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const start = end - 89 * 24 * 60 * 60 * 1000;
  return parsed >= start && parsed <= end;
}

