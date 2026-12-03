/**
 * Everyday Archive B1 — Purchase Order Aggregate
 *
 * One purchase order is ONE canonical Life Ledger entry (`type: 'purchase-order'`)
 * carrying a single `purchaseOrder` aggregate. There is no second order store,
 * no second database and no parallel ledger.
 *
 * Money rules (hard):
 * - every amount is an INTEGER in minor units (never a float)
 * - every amount carries its own ISO-4217 currency
 * - amounts are NEVER summed across currencies; `summarizePurchaseOrder`
 *   returns one bucket per currency
 * - payments and refunds are stored as separate ledger rows in `payments`
 * - an order never writes a financial expense and never turns ordered goods
 *   into owned items on its own
 */

export const PURCHASE_ORDER_SCHEMA_VERSION = 1;

export type PurchaseOrderStatus =
  | 'draft'      // 草稿，還沒下單
  | 'placed'     // 已下單
  | 'paid'       // 已付款
  | 'shipped'    // 已出貨／在途
  | 'partial'    // 部分到貨
  | 'received'   // 已收貨
  | 'cancelled'  // 已取消
  | 'returned';  // 已退貨

export type PurchaseOrderParcelStatus = 'pending' | 'in-transit' | 'delivered' | 'returned';
export type PurchaseOrderPaymentKind = 'payment' | 'refund';
export type PurchaseOrderEventKind = 'created' | 'updated' | 'placed' | 'paid' | 'shipped' | 'received' | 'cancelled' | 'returned' | 'refunded' | 'note';

export interface PurchaseOrderProduct {
  /** stable — never regenerated when other fields change */
  id: string;
  name: string;
  /** 毛絨 / 玩具 / 動漫周邊 / 其他 */
  kind: string;
  /** 角色／作品／系列 */
  series?: string;
  /** 款式 */
  variant?: string;
  quantity: number;
  unitAmountMinor: number;
  discountMinor: number;
  taxMinor: number;
  currency: string;
  /** canonical asset id (lunartide-assets) — never a temporary blob URL */
  imageAssetId?: string;
  /** how many of `quantity` actually arrived */
  receivedQuantity: number;
}

export interface PurchaseOrderLogisticsEvent {
  id: string;
  /** ISO date or date-time; a date-only value is interpreted as local calendar date */
  at: string;
  label: string;
  note?: string;
}

export interface PurchaseOrderParcel {
  id: string;
  label: string;
  carrier?: string;
  trackingNumber?: string;
  status: PurchaseOrderParcelStatus;
  shippedAt?: string;
  receivedAt?: string;
  events: PurchaseOrderLogisticsEvent[];
}

export interface PurchaseOrderPayment {
  id: string;
  kind: PurchaseOrderPaymentKind;
  at: string;
  amountMinor: number;
  currency: string;
  /** reference to a canonical PaymentSource id — never a card number or CVV */
  channelRefId?: string;
  note?: string;
}

export interface PurchaseOrderEvent {
  id: string;
  at: string;
  kind: PurchaseOrderEventKind;
  label: string;
}

export interface PurchaseOrderShipping {
  /** 國內運費 */
  domesticMinor: number;
  /** 國際運費 */
  internationalMinor: number;
  /** 代購／中轉服務費 */
  proxyFeeMinor: number;
  currency: string;
}

export interface PurchaseOrderAggregate {
  schemaVersion: number;
  platform: string;
  shop?: string;
  purchaseUrl?: string;
  /** 下單日 YYYY-MM-DD */
  orderedAt?: string;
  /** 付款日 YYYY-MM-DD */
  paidAt?: string;
  status: PurchaseOrderStatus;
  /** order-level currency for shipping and headline totals */
  currency: string;
  shipping: PurchaseOrderShipping;
  /** 代購／中轉倉 */
  proxyWarehouse?: string;
  products: PurchaseOrderProduct[];
  parcels: PurchaseOrderParcel[];
  payments: PurchaseOrderPayment[];
  events: PurchaseOrderEvent[];
  /** order photos and receipts (canonical asset ids) */
  receiptAssetIds: string[];
  orderNote?: string;
  /** filled only after the user confirms receipt AND opts in to the collection */
  linkedItemEntryIds: string[];
}

export interface PurchaseOrderCurrencyTotals {
  currency: string;
  /** sum of unitAmountMinor * quantity */
  itemsMinor: number;
  discountMinor: number;
  taxMinor: number;
  domesticShippingMinor: number;
  internationalShippingMinor: number;
  proxyFeeMinor: number;
  /** items - discount + tax + shipping + proxy fee */
  grandMinor: number;
  paidMinor: number;
  refundedMinor: number;
}

export interface PurchaseOrderSummary {
  /** one bucket per currency, never merged */
  byCurrency: PurchaseOrderCurrencyTotals[];
  productCount: number;
  parcelCount: number;
  receivedQuantity: number;
  orderedQuantity: number;
}

export const PURCHASE_ORDER_STATUS_LABEL: Record<PurchaseOrderStatus, string> = {
  draft: '草稿',
  placed: '已下單',
  paid: '已付款',
  shipped: '運送中',
  partial: '部分到貨',
  received: '已收貨',
  cancelled: '已取消',
  returned: '已退貨',
};

export const PURCHASE_ORDER_PARCEL_STATUS_LABEL: Record<PurchaseOrderParcelStatus, string> = {
  pending: '待出貨',
  'in-transit': '運送中',
  delivered: '已送達',
  returned: '已退回',
};

const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoCurrency(code: unknown): code is string {
  return typeof code === 'string' && CURRENCY_PATTERN.test(code);
}

export function isIsoCalendarDate(value: unknown): value is string {
  return typeof value === 'string' && DATE_PATTERN.test(value) && Number.isFinite(new Date(`${value}T00:00:00`).getTime());
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** parse a user typed amount ("1280.5") into integer minor units without float drift */
export function parseAmountToMinor(input: string | number, currency: string): number | null {
  const digits = currency === 'JPY' || currency === 'KRW' ? 0 : 2;
  const raw = typeof input === 'number' ? String(input) : input.trim();
  if (!raw) return null;
  const normalized = raw.replace(/,/g, '').replace(/[^\d.-]/g, '');
  if (!normalized || normalized === '-' || normalized === '.') return null;
  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * (10 ** digits));
}

export function formatMinor(amountMinor: number, currency: string, locale = 'zh-TW'): string {
  const digits = currency === 'JPY' || currency === 'KRW' ? 0 : 2;
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits })
      .format(amountMinor / (10 ** digits));
  } catch {
    return `${(amountMinor / (10 ** digits)).toFixed(digits)} ${currency}`;
  }
}

/** grouped per currency; different currencies are never added together */
export function summarizePurchaseOrder(order: PurchaseOrderAggregate): PurchaseOrderSummary {
  const buckets = new Map<string, PurchaseOrderCurrencyTotals>();
  const bucket = (currency: string) => {
    const existing = buckets.get(currency);
    if (existing) return existing;
    const created: PurchaseOrderCurrencyTotals = {
      currency, itemsMinor: 0, discountMinor: 0, taxMinor: 0,
      domesticShippingMinor: 0, internationalShippingMinor: 0, proxyFeeMinor: 0,
      grandMinor: 0, paidMinor: 0, refundedMinor: 0,
    };
    buckets.set(currency, created);
    return created;
  };

  let orderedQuantity = 0;
  let receivedQuantity = 0;
  for (const product of order.products) {
    const target = bucket(product.currency);
    target.itemsMinor += product.unitAmountMinor * product.quantity;
    target.discountMinor += product.discountMinor;
    target.taxMinor += product.taxMinor;
    orderedQuantity += product.quantity;
    receivedQuantity += product.receivedQuantity;
  }

  const shipping = bucket(order.shipping.currency);
  shipping.domesticShippingMinor += order.shipping.domesticMinor;
  shipping.internationalShippingMinor += order.shipping.internationalMinor;
  shipping.proxyFeeMinor += order.shipping.proxyFeeMinor;

  for (const payment of order.payments) {
    const target = bucket(payment.currency);
    if (payment.kind === 'payment') target.paidMinor += payment.amountMinor;
    else target.refundedMinor += payment.amountMinor;
  }

  for (const totals of buckets.values()) {
    totals.grandMinor = totals.itemsMinor - totals.discountMinor + totals.taxMinor
      + totals.domesticShippingMinor + totals.internationalShippingMinor + totals.proxyFeeMinor;
  }

  return {
    byCurrency: [...buckets.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
    productCount: order.products.length,
    parcelCount: order.parcels.length,
    orderedQuantity,
    receivedQuantity,
  };
}

export interface PurchaseOrderIssue {
  path: string;
  code: string;
  message: string;
}

/** hard validation used by the mutation service and by the editor form */
export function validatePurchaseOrder(order: PurchaseOrderAggregate): PurchaseOrderIssue[] {
  const issues: PurchaseOrderIssue[] = [];
  if (!order.platform.trim()) issues.push({ path: 'platform', code: 'MISSING_PLATFORM', message: '請填寫購買平台。' });
  if (!isIsoCurrency(order.currency)) issues.push({ path: 'currency', code: 'INVALID_CURRENCY', message: '訂單幣別需為三碼英文代碼。' });
  if (!isIsoCurrency(order.shipping.currency)) issues.push({ path: 'shipping.currency', code: 'INVALID_CURRENCY', message: '運費幣別需為三碼英文代碼。' });
  if (order.orderedAt && !isIsoCalendarDate(order.orderedAt)) issues.push({ path: 'orderedAt', code: 'INVALID_DATE', message: '下單日格式需為 YYYY-MM-DD。' });
  if (order.paidAt && !isIsoCalendarDate(order.paidAt)) issues.push({ path: 'paidAt', code: 'INVALID_DATE', message: '付款日格式需為 YYYY-MM-DD。' });

  for (const key of ['domesticMinor', 'internationalMinor', 'proxyFeeMinor'] as const) {
    if (!isNonNegativeInt(order.shipping[key])) issues.push({ path: `shipping.${key}`, code: 'INVALID_AMOUNT', message: '運費與服務費需為整數（最小貨幣單位）。' });
  }

  if (order.products.length === 0) issues.push({ path: 'products', code: 'MISSING_PRODUCT', message: '訂單至少需要一件商品。' });
  const seenProductIds = new Set<string>();
  order.products.forEach((product, index) => {
    if (!product.id) issues.push({ path: `products.${index}.id`, code: 'MISSING_PRODUCT_ID', message: '商品缺少穩定 ID。' });
    else if (seenProductIds.has(product.id)) issues.push({ path: `products.${index}.id`, code: 'DUPLICATE_PRODUCT_ID', message: '商品 ID 重複。' });
    seenProductIds.add(product.id);
    if (!product.name.trim()) issues.push({ path: `products.${index}.name`, code: 'MISSING_PRODUCT_NAME', message: '請填寫商品名稱。' });
    if (!Number.isInteger(product.quantity) || product.quantity < 1) issues.push({ path: `products.${index}.quantity`, code: 'INVALID_QUANTITY', message: '商品數量需為正整數。' });
    if (!isNonNegativeInt(product.unitAmountMinor)) issues.push({ path: `products.${index}.unitAmountMinor`, code: 'INVALID_AMOUNT', message: '商品單價需為整數。' });
    if (!isNonNegativeInt(product.discountMinor)) issues.push({ path: `products.${index}.discountMinor`, code: 'INVALID_AMOUNT', message: '折扣需為整數。' });
    if (!isNonNegativeInt(product.taxMinor)) issues.push({ path: `products.${index}.taxMinor`, code: 'INVALID_AMOUNT', message: '稅費需為整數。' });
    if (!isIsoCurrency(product.currency)) issues.push({ path: `products.${index}.currency`, code: 'INVALID_CURRENCY', message: '商品幣別需為三碼英文代碼。' });
    if (!Number.isInteger(product.receivedQuantity) || product.receivedQuantity < 0 || product.receivedQuantity > product.quantity) {
      issues.push({ path: `products.${index}.receivedQuantity`, code: 'INVALID_RECEIVED', message: '已收數量需介於 0 與購買數量之間。' });
    }
  });

  const seenParcelIds = new Set<string>();
  order.parcels.forEach((parcel, index) => {
    if (!parcel.id) issues.push({ path: `parcels.${index}.id`, code: 'MISSING_PARCEL_ID', message: '包裹缺少穩定 ID。' });
    else if (seenParcelIds.has(parcel.id)) issues.push({ path: `parcels.${index}.id`, code: 'DUPLICATE_PARCEL_ID', message: '包裹 ID 重複。' });
    seenParcelIds.add(parcel.id);
    if (!parcel.label.trim()) issues.push({ path: `parcels.${index}.label`, code: 'MISSING_PARCEL_LABEL', message: '請填寫包裹名稱。' });
  });

  order.payments.forEach((payment, index) => {
    if (!isNonNegativeInt(payment.amountMinor)) issues.push({ path: `payments.${index}.amountMinor`, code: 'INVALID_AMOUNT', message: '付款／退款金額需為整數。' });
    if (!isIsoCurrency(payment.currency)) issues.push({ path: `payments.${index}.currency`, code: 'INVALID_CURRENCY', message: '付款幣別需為三碼英文代碼。' });
    if (payment.channelRefId && /\d{9,}/.test(payment.channelRefId)) {
      issues.push({ path: `payments.${index}.channelRefId`, code: 'UNSAFE_CHANNEL_REF', message: '付款渠道只接受付款來源 ID，不可存放卡號。' });
    }
  });

  return issues;
}

/** headline money line for a record row; never merges currencies */
export function formatOrderHeadline(summary: PurchaseOrderSummary): string {
  if (summary.byCurrency.length === 0) return '—';
  return summary.byCurrency
    .map((bucket) => formatMinor(bucket.grandMinor, bucket.currency))
    .join(' + ');
}

export function emptyPurchaseOrder(currency = 'TWD'): PurchaseOrderAggregate {
  return {
    schemaVersion: PURCHASE_ORDER_SCHEMA_VERSION,
    platform: '',
    status: 'placed',
    currency,
    shipping: { domesticMinor: 0, internationalMinor: 0, proxyFeeMinor: 0, currency },
    products: [],
    parcels: [],
    payments: [],
    events: [],
    receiptAssetIds: [],
    linkedItemEntryIds: [],
  };
}

export function newOrderRowId(prefix: 'product' | 'parcel' | 'payment' | 'event' | 'logistics'): string {
  return `${prefix}:${crypto.randomUUID()}`;
}

/**
 * Reads an aggregate out of an unknown record. Used on load so a partially
 * written or hand-edited record can never crash the archive page.
 * Missing arrays are filled, missing ids are generated (stable per load).
 */
export function normalizePurchaseOrder(raw: unknown, fallbackCurrency = 'TWD'): PurchaseOrderAggregate {
  const source = (raw ?? {}) as Partial<PurchaseOrderAggregate>;
  const currency = isIsoCurrency(source.currency) ? source.currency : fallbackCurrency;
  const shipping = (source.shipping ?? {}) as Partial<PurchaseOrderShipping>;
  const shippingCurrency = isIsoCurrency(shipping.currency) ? shipping.currency : currency;
  return {
    schemaVersion: PURCHASE_ORDER_SCHEMA_VERSION,
    platform: typeof source.platform === 'string' ? source.platform : '',
    shop: source.shop,
    purchaseUrl: source.purchaseUrl,
    orderedAt: isIsoCalendarDate(source.orderedAt) ? source.orderedAt : undefined,
    paidAt: isIsoCalendarDate(source.paidAt) ? source.paidAt : undefined,
    status: (source.status && source.status in PURCHASE_ORDER_STATUS_LABEL ? source.status : 'placed') as PurchaseOrderStatus,
    currency,
    shipping: {
      domesticMinor: isNonNegativeInt(shipping.domesticMinor) ? shipping.domesticMinor : 0,
      internationalMinor: isNonNegativeInt(shipping.internationalMinor) ? shipping.internationalMinor : 0,
      proxyFeeMinor: isNonNegativeInt(shipping.proxyFeeMinor) ? shipping.proxyFeeMinor : 0,
      currency: shippingCurrency,
    },
    proxyWarehouse: source.proxyWarehouse,
    products: (Array.isArray(source.products) ? source.products : []).map((product) => ({
      id: product?.id || newOrderRowId('product'),
      name: product?.name ?? '',
      kind: product?.kind ?? '',
      series: product?.series,
      variant: product?.variant,
      quantity: Number.isInteger(product?.quantity) && product.quantity > 0 ? product.quantity : 1,
      unitAmountMinor: isNonNegativeInt(product?.unitAmountMinor) ? product.unitAmountMinor : 0,
      discountMinor: isNonNegativeInt(product?.discountMinor) ? product.discountMinor : 0,
      taxMinor: isNonNegativeInt(product?.taxMinor) ? product.taxMinor : 0,
      currency: isIsoCurrency(product?.currency) ? product.currency : currency,
      imageAssetId: product?.imageAssetId,
      receivedQuantity: Number.isInteger(product?.receivedQuantity) ? Math.max(0, product.receivedQuantity) : 0,
    })),
    parcels: (Array.isArray(source.parcels) ? source.parcels : []).map((parcel) => ({
      id: parcel?.id || newOrderRowId('parcel'),
      label: parcel?.label ?? '',
      carrier: parcel?.carrier,
      trackingNumber: parcel?.trackingNumber,
      status: (parcel?.status && parcel.status in PURCHASE_ORDER_PARCEL_STATUS_LABEL ? parcel.status : 'pending') as PurchaseOrderParcelStatus,
      shippedAt: parcel?.shippedAt,
      receivedAt: parcel?.receivedAt,
      events: (Array.isArray(parcel?.events) ? parcel.events : []).map((event) => ({
        id: event?.id || newOrderRowId('logistics'),
        at: event?.at ?? '',
        label: event?.label ?? '',
        note: event?.note,
      })),
    })),
    payments: (Array.isArray(source.payments) ? source.payments : []).map((payment) => ({
      id: payment?.id || newOrderRowId('payment'),
      kind: payment?.kind === 'refund' ? 'refund' : 'payment',
      at: payment?.at ?? '',
      amountMinor: isNonNegativeInt(payment?.amountMinor) ? payment.amountMinor : 0,
      currency: isIsoCurrency(payment?.currency) ? payment.currency : currency,
      channelRefId: payment?.channelRefId,
      note: payment?.note,
    })),
    events: (Array.isArray(source.events) ? source.events : []).map((event) => ({
      id: event?.id || newOrderRowId('event'),
      at: event?.at ?? '',
      kind: (event?.kind ?? 'note') as PurchaseOrderEventKind,
      label: event?.label ?? '',
    })),
    receiptAssetIds: (Array.isArray(source.receiptAssetIds) ? source.receiptAssetIds : []).filter((id): id is string => typeof id === 'string'),
    orderNote: typeof source.orderNote === 'string' ? source.orderNote : undefined,
    linkedItemEntryIds: (Array.isArray(source.linkedItemEntryIds) ? source.linkedItemEntryIds : []).filter((id): id is string => typeof id === 'string'),
  };
}

/** default entry title — platform plus the first product, never empty */
export function purchaseOrderTitle(order: PurchaseOrderAggregate): string {
  const first = order.products.find((product) => product.name.trim());
  const platform = order.platform.trim() || '未填平台';
  return first ? `${platform} · ${first.name.trim()}` : platform;
}
