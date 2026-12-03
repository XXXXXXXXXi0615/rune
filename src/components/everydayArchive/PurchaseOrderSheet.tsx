import { useEffect, useMemo, useRef, useState } from 'react';
import { AppIcon } from '@/components/icons/AppIcon';
import { createCanonicalItem } from '@/features/lifeLedger/canonicalItemStore';
import { LifeLedgerMutationService } from '@/features/lifeLedger/mutations';
import { lifeLedgerRepository } from '@/features/lifeLedger/repository';
import {
  PURCHASE_ORDER_PARCEL_STATUS_LABEL,
  PURCHASE_ORDER_STATUS_LABEL,
  emptyPurchaseOrder,
  formatMinor,
  newOrderRowId,
  normalizePurchaseOrder,
  parseAmountToMinor,
  summarizePurchaseOrder,
  validatePurchaseOrder,
  type PurchaseOrderAggregate,
  type PurchaseOrderIssue,
  type PurchaseOrderParcelStatus,
  type PurchaseOrderStatus,
} from '@/features/lifeLedger/purchaseOrder';
import { savePortableAsset } from '@/store/assets';
import type { PaymentSource } from '@/types';
import type { EverydayArchiveOrder } from '@/features/everydayArchive/readModel';
import { MoneyInput, SelectField, TextField } from './ArchiveFields';

const mutationService = new LifeLedgerMutationService(lifeLedgerRepository);

const STATUS_OPTIONS = (Object.keys(PURCHASE_ORDER_STATUS_LABEL) as PurchaseOrderStatus[])
  .map((status) => ({ value: status, label: PURCHASE_ORDER_STATUS_LABEL[status] }));
const PARCEL_STATUS_OPTIONS = (Object.keys(PURCHASE_ORDER_PARCEL_STATUS_LABEL) as PurchaseOrderParcelStatus[])
  .map((status) => ({ value: status, label: PURCHASE_ORDER_PARCEL_STATUS_LABEL[status] }));
const PRODUCT_KINDS = ['毛絨', '玩具', '動漫周邊', '模型', '書籍', '服飾', '其他'];
const COMMON_CURRENCIES = ['TWD', 'JPY', 'CNY', 'USD', 'HKD', 'KRW', 'EUR'];
const PAYMENT_KIND_LABEL = { payment: '付款', refund: '退款' } as const;

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function commandId(): string {
  return `po:ui:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
}

function issueFor(issues: PurchaseOrderIssue[], path: string): string | undefined {
  return issues.find((issue) => issue.path === path)?.message;
}

export function PurchaseOrderSheet({
  initial,
  paymentSources,
  onClose,
  onSaved,
}: {
  initial?: EverydayArchiveOrder;
  paymentSources: readonly PaymentSource[];
  onClose: () => void;
  onSaved: (message: { kind: 'ok' | 'error' | 'conflict'; detail?: string }) => void;
}) {
  const [order, setOrder] = useState<PurchaseOrderAggregate>(() => initial
    ? normalizePurchaseOrder(initial.order, initial.currency)
    : { ...emptyPurchaseOrder('TWD'), status: 'placed', orderedAt: todayIso() });
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [issues, setIssues] = useState<PurchaseOrderIssue[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [optInProducts, setOptInProducts] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const receiptInputRef = useRef<HTMLInputElement>(null);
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

  const summary = useMemo(() => summarizePurchaseOrder(order), [order]);
  const patch = (next: Partial<PurchaseOrderAggregate>) => setOrder((current) => ({ ...current, ...next }));

  const updateProduct = (id: string, next: Partial<PurchaseOrderAggregate['products'][number]>) =>
    setOrder((current) => ({
      ...current,
      products: current.products.map((product) => (product.id === id ? { ...product, ...next } : product)),
    }));

  const updateParcel = (id: string, next: Partial<PurchaseOrderAggregate['parcels'][number]>) =>
    setOrder((current) => ({
      ...current,
      parcels: current.parcels.map((parcel) => (parcel.id === id ? { ...parcel, ...next } : parcel)),
    }));

  const updatePayment = (id: string, next: Partial<PurchaseOrderAggregate['payments'][number]>) =>
    setOrder((current) => ({
      ...current,
      payments: current.payments.map((payment) => (payment.id === id ? { ...payment, ...next } : payment)),
    }));

  // savePortableAsset stores an ArrayBuffer; WebKit refuses Blob records in
  // IndexedDB, so the portable variant is the engine-safe path. getAsset()
  // re-wraps the buffer into a Blob on read.
  const attachReceipts = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const ids: string[] = [];
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue;
        ids.push(await savePortableAsset(file, file.type));
      }
      if (ids.length > 0) {
        setOrder((current) => ({ ...current, receiptAssetIds: [...current.receiptAssetIds, ...ids] }));
      }
    } catch {
      setSaveError('圖片保存失敗，請再試一次。');
    } finally {
      setUploading(false);
      if (receiptInputRef.current) receiptInputRef.current.value = '';
    }
  };

  const attachProductImage = async (productId: string, files: FileList | null) => {
    const file = files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    setUploading(true);
    try {
      const id = await savePortableAsset(file, file.type);
      updateProduct(productId, { imageAssetId: id });
    } catch {
      setSaveError('圖片保存失敗，請再試一次。');
    } finally {
      setUploading(false);
    }
  };

  const markReceived = () => {
    setOrder((current) => ({
      ...current,
      status: 'received',
      products: current.products.map((product) => ({ ...product, receivedQuantity: product.quantity })),
      parcels: current.parcels.map((parcel) => ({
        ...parcel,
        status: 'delivered',
        receivedAt: parcel.receivedAt ?? todayIso(),
      })),
    }));
  };

  const submit = async () => {
    if (submittingRef.current) return;
    const found = validatePurchaseOrder(order);
    setIssues(found);
    if (found.length > 0) {
      setSaveError(`還有 ${found.length} 個欄位需要注意。`);
      dialogRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], .archive-field input, .archive-field select')?.focus();
      return;
    }
    setSaveError('');
    submittingRef.current = true;
    setSaving(true);
    try {
      const id = commandId();
      const payload = {
        order,
        notes: notes.trim() || undefined,
      };
      const result = initial
        ? await mutationService.execute({
          type: 'UpdatePurchaseOrder',
          commandId: id,
          entityId: initial.id,
          expectedRevision: initial.revision,
          payload,
        })
        : await mutationService.execute({ type: 'CreatePurchaseOrder', commandId: id, payload });

      if (result.status === 'conflict') {
        setSaveError('這筆訂單已在其他地方被修改，請關閉後重新整理再編輯。');
        onSaved({ kind: 'conflict' });
        return;
      }
      if (result.status !== 'committed') {
        setSaveError(`保存失敗（${result.errorCode ?? 'UNKNOWN'}）。表單內容已保留。`);
        onSaved({ kind: 'error', detail: result.errorCode });
        return;
      }

      // Item collection conversion is strictly opt-in AND only for received units.
      const linked = [...order.linkedItemEntryIds];
      for (const productId of optInProducts) {
        const product = order.products.find((row) => row.id === productId);
        if (!product || product.receivedQuantity < 1) continue;
        const created = await createCanonicalItem({
          name: product.name,
          category: product.kind || '動漫周邊',
          startDate: todayIso(),
          notes: `來自訂單 ${order.platform}${order.shop ? ` · ${order.shop}` : ''}`,
        });
        if (created.entryId) linked.push(created.entryId);
      }
      if (linked.length !== order.linkedItemEntryIds.length) {
        // best effort: the order itself is already saved, so a failure here only
        // loses the link, never the order or the item
        await mutationService.execute({
          type: 'UpdatePurchaseOrder',
          commandId: `${id}:link`,
          entityId: result.entityId,
          expectedRevision: result.revision,
          payload: { order: { ...order, linkedItemEntryIds: linked }, notes: notes.trim() || undefined },
        }).catch(() => undefined);
      }

      onSaved({ kind: 'ok', detail: initial ? '訂單已更新。' : '訂單已建立。' });
    } catch {
      setSaveError('保存失敗，表單內容已保留。');
      onSaved({ kind: 'error' });
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  const receivableProducts = order.products.filter((product) => product.receivedQuantity > 0 && !order.linkedItemEntryIds.includes(product.id));

  return (
    <div className="archive-sheet-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="archive-sheet" role="dialog" aria-modal="true" aria-labelledby="archive-order-sheet-title" ref={dialogRef} data-testid="purchase-order-sheet">
        <header className="archive-sheet__header">
          <div>
            <span>{initial ? 'EDIT ORDER' : 'NEW ORDER'}</span>
            <h2 id="archive-order-sheet-title">{initial ? '編輯購物訂單' : '新增購物訂單'}</h2>
          </div>
          <button type="button" className="archive-sheet__close" aria-label="關閉" onClick={onClose}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        <div className="archive-sheet__body">
          <section className="archive-group" aria-labelledby="archive-group-order">
            <h3 id="archive-group-order">訂單</h3>
            <div className="archive-grid archive-grid--2">
              <TextField label="購買平台" value={order.platform} required testId="order-platform" placeholder="露天 / 蝦皮 / 官網" onChange={(value) => patch({ platform: value })} />
              <TextField label="店家／賣家" value={order.shop ?? ''} testId="order-shop" onChange={(value) => patch({ shop: value || undefined })} />
              <TextField label="購買連結" type="url" value={order.purchaseUrl ?? ''} testId="order-url" placeholder="https://" onChange={(value) => patch({ purchaseUrl: value || undefined })} />
              <SelectField label="訂單狀態" value={order.status} options={STATUS_OPTIONS} testId="order-status" onChange={(value) => patch({ status: value })} />
              <TextField label="下單日" type="date" value={order.orderedAt ?? ''} testId="order-ordered-at" onChange={(value) => patch({ orderedAt: value || undefined })} />
              <TextField label="付款日" type="date" value={order.paidAt ?? ''} testId="order-paid-at" onChange={(value) => patch({ paidAt: value || undefined })} />
              <TextField label="訂單幣別" value={order.currency} testId="order-currency" maxLength={3} required onChange={(value) => patch({ currency: value.toUpperCase() })} />
              <TextField label="代購／中轉倉" value={order.proxyWarehouse ?? ''} testId="order-warehouse" onChange={(value) => patch({ proxyWarehouse: value || undefined })} />
            </div>
            {issueFor(issues, 'platform') && <p className="archive-field-error" role="alert">{issueFor(issues, 'platform')}</p>}
            {issueFor(issues, 'currency') && <p className="archive-field-error" role="alert">{issueFor(issues, 'currency')}</p>}
            <label className="archive-field archive-field--wide">
              <span>訂單備註</span>
              <textarea value={notes} rows={2} data-testid="order-notes" onChange={(event) => setNotes(event.target.value)} />
            </label>
          </section>

          <section className="archive-group" aria-labelledby="archive-group-products">
            <div className="archive-group__head">
              <h3 id="archive-group-products">商品</h3>
              <button
                type="button"
                className="archive-inline-button"
                data-testid="order-add-product"
                onClick={() => patch({
                  products: [...order.products, {
                    id: newOrderRowId('product'), name: '', kind: '動漫周邊', quantity: 1,
                    unitAmountMinor: 0, discountMinor: 0, taxMinor: 0, currency: order.currency, receivedQuantity: 0,
                  }],
                })}
              >
                <AppIcon name="plus" size={16} /> 加一件
              </button>
            </div>
            {order.products.length === 0 && <p className="archive-hint">尚未加入商品。一張訂單可以有多件商品與多個包裹。</p>}
            {order.products.map((product, index) => (
              <div className="archive-subcard" key={product.id} data-testid={`order-product-${index}`}>
                <div className="archive-subcard__head">
                  <strong>商品 {index + 1}</strong>
                  <button type="button" className="archive-inline-button archive-inline-button--danger" aria-label={`移除商品 ${index + 1}`} onClick={() => patch({ products: order.products.filter((row) => row.id !== product.id) })}>
                    <AppIcon name="circleSlash" size={16} /> 移除
                  </button>
                </div>
                <div className="archive-grid archive-grid--2">
                  <TextField label="商品名稱" value={product.name} testId={`product-name-${index}`} onChange={(value) => updateProduct(product.id, { name: value })} />
                  <TextField label="角色／作品／系列" value={product.series ?? ''} testId={`product-series-${index}`} onChange={(value) => updateProduct(product.id, { series: value || undefined })} />
                  <SelectField
                    label="商品類型"
                    value={PRODUCT_KINDS.includes(product.kind) ? product.kind : '其他'}
                    options={PRODUCT_KINDS.map((kind) => ({ value: kind, label: kind }))}
                    testId={`product-kind-${index}`}
                    onChange={(value) => updateProduct(product.id, { kind: value })}
                  />
                  <TextField label="款式" value={product.variant ?? ''} testId={`product-variant-${index}`} onChange={(value) => updateProduct(product.id, { variant: value || undefined })} />
                  <TextField label="數量" type="number" value={String(product.quantity)} testId={`product-quantity-${index}`} onChange={(value) => updateProduct(product.id, { quantity: Math.max(1, Number(value.replace(/[^\d]/g, '')) || 1) })} />
                  <TextField label="商品幣別" value={product.currency} testId={`product-currency-${index}`} maxLength={3} onChange={(value) => updateProduct(product.id, { currency: value.toUpperCase() })} />
                  <MoneyInput label="單價" currency={product.currency} value={product.unitAmountMinor} testId={`product-unit-${index}`} onChange={(minor) => updateProduct(product.id, { unitAmountMinor: minor })} />
                  <MoneyInput label="折扣" currency={product.currency} value={product.discountMinor} testId={`product-discount-${index}`} onChange={(minor) => updateProduct(product.id, { discountMinor: minor })} />
                  <MoneyInput label="稅費" currency={product.currency} value={product.taxMinor} testId={`product-tax-${index}`} onChange={(minor) => updateProduct(product.id, { taxMinor: minor })} />
                  <TextField label="已收數量" type="number" value={String(product.receivedQuantity)} testId={`product-received-${index}`} onChange={(value) => updateProduct(product.id, { receivedQuantity: Math.max(0, Number(value.replace(/[^\d]/g, '')) || 0) })} />
                </div>
                <div className="archive-subcard__foot">
                  <label className="archive-file">
                    <AppIcon name="plus" size={15} />
                    <span>{product.imageAssetId ? '更換商品照片' : '加入商品照片'}</span>
                    <input type="file" accept="image/*" onChange={(event) => void attachProductImage(product.id, event.target.files)} />
                  </label>
                  {product.imageAssetId && <span className="archive-hint">已保存到本機資產庫</span>}
                </div>
                {issueFor(issues, `products.${index}.name`) && <p className="archive-field-error" role="alert">{issueFor(issues, `products.${index}.name`)}</p>}
                {issueFor(issues, `products.${index}.quantity`) && <p className="archive-field-error" role="alert">{issueFor(issues, `products.${index}.quantity`)}</p>}
                {issueFor(issues, `products.${index}.receivedQuantity`) && <p className="archive-field-error" role="alert">{issueFor(issues, `products.${index}.receivedQuantity`)}</p>}
              </div>
            ))}
            {issueFor(issues, 'products') && <p className="archive-field-error" role="alert">{issueFor(issues, 'products')}</p>}
          </section>

          <section className="archive-group" aria-labelledby="archive-group-fees">
            <h3 id="archive-group-fees">費用</h3>
            <div className="archive-grid archive-grid--2">
              <MoneyInput label="國內運費" currency={order.shipping.currency} value={order.shipping.domesticMinor} testId="shipping-domestic" onChange={(minor) => patch({ shipping: { ...order.shipping, domesticMinor: minor } })} />
              <MoneyInput label="國際運費" currency={order.shipping.currency} value={order.shipping.internationalMinor} testId="shipping-international" onChange={(minor) => patch({ shipping: { ...order.shipping, internationalMinor: minor } })} />
              <MoneyInput label="代購／中轉費" currency={order.shipping.currency} value={order.shipping.proxyFeeMinor} testId="shipping-proxy" onChange={(minor) => patch({ shipping: { ...order.shipping, proxyFeeMinor: minor } })} />
              <TextField label="費用量別" value={order.shipping.currency} testId="shipping-currency" maxLength={3} onChange={(value) => patch({ shipping: { ...order.shipping, currency: value.toUpperCase() } })} />
            </div>
            <p className="archive-hint" data-testid="order-totals">
              {summary.byCurrency.length === 0
                ? '尚未有可計算的金額。'
                : summary.byCurrency.map((bucket) => `${bucket.currency} ${formatMinor(bucket.grandMinor, bucket.currency)}`).join(' · ')}
              <br />不同幣別分開顯示，不會自動相加。
            </p>
          </section>

          <section className="archive-group" aria-labelledby="archive-group-payments">
            <div className="archive-group__head">
              <h3 id="archive-group-payments">付款與退款</h3>
              <button type="button" className="archive-inline-button" data-testid="order-add-payment" onClick={() => patch({
                payments: [...order.payments, { id: newOrderRowId('payment'), kind: 'payment', at: todayIso(), amountMinor: 0, currency: order.currency }],
              })}>
                <AppIcon name="plus" size={16} /> 加一筆
              </button>
            </div>
            {order.payments.length === 0 && <p className="archive-hint">付款與退款分開記錄；沒有記錄就不會被當成已付款。</p>}
            {order.payments.map((payment, index) => (
              <div className="archive-subcard" key={payment.id} data-testid={`order-payment-${index}`}>
                <div className="archive-subcard__head">
                  <strong>{PAYMENT_KIND_LABEL[payment.kind]} {index + 1}</strong>
                  <button type="button" className="archive-inline-button archive-inline-button--danger" aria-label="移除此筆金額" onClick={() => patch({ payments: order.payments.filter((row) => row.id !== payment.id) })}>
                    <AppIcon name="circleSlash" size={16} /> 移除
                  </button>
                </div>
                <div className="archive-grid archive-grid--2">
                  <SelectField
                    label="類型"
                    value={payment.kind}
                    options={[{ value: 'payment', label: '付款' }, { value: 'refund', label: '退款' }]}
                    testId={`payment-kind-${index}`}
                    onChange={(value) => updatePayment(payment.id, { kind: value })}
                  />
                  <TextField label="日期" type="date" value={payment.at} onChange={(value) => updatePayment(payment.id, { at: value })} />
                  <MoneyInput label="金額" currency={payment.currency} value={payment.amountMinor} testId={`payment-amount-${index}`} onChange={(minor) => updatePayment(payment.id, { amountMinor: minor })} />
                  <TextField label="金額幣別" value={payment.currency} maxLength={3} onChange={(value) => updatePayment(payment.id, { currency: value.toUpperCase() })} />
                  <label className="archive-field">
                    <span>付款渠道</span>
                    <select value={payment.channelRefId ?? ''} onChange={(event) => updatePayment(payment.id, { channelRefId: event.target.value || undefined })}>
                      <option value="">未指定</option>
                      {paymentSources.map((source) => (
                        <option value={source.id} key={source.id}>
                          {source.name}{source.lastFour ? ` · •••• ${source.lastFour}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="archive-hint">只保存付款來源的引用，不會存放卡號或驗證碼。</p>
              </div>
            ))}
          </section>

          <section className="archive-group" aria-labelledby="archive-group-parcels">
            <div className="archive-group__head">
              <h3 id="archive-group-parcels">包裹與物流</h3>
              <button type="button" className="archive-inline-button" data-testid="order-add-parcel" onClick={() => patch({
                parcels: [...order.parcels, { id: newOrderRowId('parcel'), label: `包裹 ${order.parcels.length + 1}`, status: 'pending', events: [] }],
              })}>
                <AppIcon name="plus" size={16} /> 加一個包裹
              </button>
            </div>
            {order.parcels.length === 0 && <p className="archive-hint">支援部分發貨與部分收貨：每個包裹有自己的承運商、追蹤碼與時間線。</p>}
            {order.parcels.map((parcel, index) => (
              <div className="archive-subcard" key={parcel.id} data-testid={`order-parcel-${index}`}>
                <div className="archive-subcard__head">
                  <strong>{parcel.label || `包裹 ${index + 1}`}</strong>
                  <button type="button" className="archive-inline-button archive-inline-button--danger" aria-label="移除此包裹" onClick={() => patch({ parcels: order.parcels.filter((row) => row.id !== parcel.id) })}>
                    <AppIcon name="circleSlash" size={16} /> 移除
                  </button>
                </div>
                <div className="archive-grid archive-grid--2">
                  <TextField label="包裹名稱" value={parcel.label} onChange={(value) => updateParcel(parcel.id, { label: value })} />
                  <SelectField label="狀態" value={parcel.status} options={PARCEL_STATUS_OPTIONS} onChange={(value) => updateParcel(parcel.id, { status: value })} />
                  <TextField label="承運商" value={parcel.carrier ?? ''} onChange={(value) => updateParcel(parcel.id, { carrier: value || undefined })} />
                  <TextField label="追蹤碼" value={parcel.trackingNumber ?? ''} testId={`parcel-tracking-${index}`} onChange={(value) => updateParcel(parcel.id, { trackingNumber: value || undefined })} />
                  <TextField label="出貨日" type="date" value={parcel.shippedAt ?? ''} onChange={(value) => updateParcel(parcel.id, { shippedAt: value || undefined })} />
                  <TextField label="收貨日" type="date" value={parcel.receivedAt ?? ''} onChange={(value) => updateParcel(parcel.id, { receivedAt: value || undefined })} />
                </div>
                <div className="archive-timeline-editor">
                  <div className="archive-group__head">
                    <h4>物流時間線</h4>
                    <button type="button" className="archive-inline-button" data-testid={`parcel-add-event-${index}`} onClick={() => updateParcel(parcel.id, {
                      events: [...parcel.events, { id: newOrderRowId('logistics'), at: todayIso(), label: '' }],
                    })}>
                      <AppIcon name="plus" size={15} /> 加一筆
                    </button>
                  </div>
                  {parcel.events.map((event) => (
                    <div className="archive-timeline-editor__row" key={event.id}>
                      <input type="date" value={event.at} aria-label="物流日期" onChange={(input) => updateParcel(parcel.id, {
                        events: parcel.events.map((row) => (row.id === event.id ? { ...row, at: input.target.value } : row)),
                      })} />
                      <input type="text" value={event.label} placeholder="已攬收 / 抵達轉運中心" aria-label="物流狀態" data-testid={`parcel-event-label-${index}-${parcel.events.indexOf(event)}`} onChange={(input) => updateParcel(parcel.id, {
                        events: parcel.events.map((row) => (row.id === event.id ? { ...row, label: input.target.value } : row)),
                      })} />
                      <button type="button" className="archive-inline-button archive-inline-button--danger" aria-label="移除此筆物流" onClick={() => updateParcel(parcel.id, { events: parcel.events.filter((row) => row.id !== event.id) })}>
                        <AppIcon name="circleSlash" size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>

          <section className="archive-group" aria-labelledby="archive-group-assets">
            <h3 id="archive-group-assets">訂單照片與收據</h3>
            <label className="archive-file">
              <AppIcon name="plus" size={16} />
              <span>{uploading ? '保存中…' : '加入照片或收據'}</span>
              <input ref={receiptInputRef} type="file" accept="image/*" multiple data-testid="order-receipt-input" onChange={(event) => void attachReceipts(event.target.files)} />
            </label>
            <p className="archive-hint">
              {order.receiptAssetIds.length > 0
                ? `已保存 ${order.receiptAssetIds.length} 張到本機資產庫（不使用臨時連結）。`
                : '尚未加入附件。圖片會保存到本機資產庫，重新整理後仍可讀取。'}
            </p>
          </section>

          <section className="archive-group" aria-labelledby="archive-group-receipt">
            <h3 id="archive-group-receipt">收貨與收藏</h3>
            <p className="archive-hint">訂單本身不會產生支出，也不會把商品變成已擁有的物品。只有你確認收貨並勾選後，才會透過既有的物品 Owner 建立收藏。</p>
            <button type="button" className="archive-secondary-button" data-testid="order-mark-received" onClick={markReceived}>
              <AppIcon name="checkCircle" size={17} /> 全部收貨
            </button>
            {receivableProducts.length > 0 && (
              <ul className="archive-optin-list">
                {receivableProducts.map((product) => (
                  <li key={product.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={optInProducts.includes(product.id)}
                        onChange={(event) => setOptInProducts((current) => event.target.checked ? [...current, product.id] : current.filter((id) => id !== product.id))}
                      />
                      <span>把「{product.name || '未命名商品'}」加入物品收藏</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {order.linkedItemEntryIds.length > 0 && <p className="archive-hint">已連結 {order.linkedItemEntryIds.length} 筆收藏物品。</p>}
          </section>

          {saveError && <p className="archive-form-error" role="alert" data-testid="order-save-error">{saveError}</p>}
        </div>

        <footer className="archive-sheet__footer">
          <button type="button" className="archive-secondary-button" onClick={onClose} disabled={saving}>取消</button>
          <button type="button" className="archive-primary-button" data-testid="order-save" onClick={() => void submit()} disabled={saving || uploading}>
            {saving ? '保存中…' : initial ? '保存變更' : '建立訂單'}
          </button>
        </footer>
      </div>
    </div>
  );
}

/** Exported for the record row so the headline and the form never drift apart. */
export { summarizePurchaseOrder, formatMinor, parseAmountToMinor, COMMON_CURRENCIES };
