import { useEffect, useState } from 'react';
import { AppIcon } from '@/components/icons/AppIcon';
import {
  PURCHASE_ORDER_PARCEL_STATUS_LABEL,
  PURCHASE_ORDER_STATUS_LABEL,
  formatMinor,
} from '@/features/lifeLedger/purchaseOrder';
import type { EverydayArchiveOrder } from '@/features/everydayArchive/readModel';
import { getAsset } from '@/store/assets';

function formatDate(value: string): string {
  if (!value) return '未記錄';
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('zh-TW', { dateStyle: 'medium' }).format(date)
    : value;
}

/** Loads canonical assets and revokes every object URL on unmount. */
function AssetStrip({ ids, label }: { ids: readonly string[]; label: string }) {  const [urls, setUrls] = useState<{ id: string; url: string }[]>([]);
  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    void (async () => {
      const loaded: { id: string; url: string }[] = [];
      for (const id of ids) {
        const blob = await getAsset(id).catch(() => null);
        if (!blob) continue;
        const url = URL.createObjectURL(blob);
        created.push(url);
        loaded.push({ id, url });
      }
      if (cancelled) {
        created.forEach((url) => URL.revokeObjectURL(url));
        return;
      }
      setUrls(loaded);
    })();
    return () => {
      cancelled = true;
      created.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [ids]);

  if (ids.length === 0) return null;
  return (
    <div className="archive-asset-strip" aria-label={label}>
      {urls.length === 0
        ? <span className="archive-hint">{ids.length} 張附件的圖層尚未載入完成。</span>
        : urls.map((asset) => <img src={asset.url} alt="" key={asset.id} loading="lazy" />)}
    </div>
  );
}

/** One product thumbnail from the canonical asset store; falls back to nothing. */
function AssetThumb({ id, variant }: { id: string; variant?: 'row' }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    let created: string | null = null;
    void (async () => {
      const blob = await getAsset(id).catch(() => null);
      if (!blob) return;
      created = URL.createObjectURL(blob);
      if (cancelled) {
        URL.revokeObjectURL(created);
        return;
      }
      setUrl(created);
    })();
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [id]);
  const className = `archive-product-thumb${variant === 'row' ? ' archive-product-thumb--row' : ''}`;
  if (!url) return <span className={`${className} archive-product-thumb--empty`} aria-hidden="true" />;
  return <img className={className} src={url} alt="" loading="lazy" />;
}

export function PurchaseOrderRecord({
  order,
  paymentLabels,
  onEdit,
  onDelete,
}: {
  order: EverydayArchiveOrder;
  paymentLabels: ReadonlyMap<string, string>;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { summary } = order;
  const detail = order.order;
  // only a product that really has a stored asset becomes the row thumbnail;
  // "no attachment" stays visibly different from "stored but unreadable"
  const coverImageId = detail.products.find((product) => product.imageAssetId)?.imageAssetId;
  const received = summary.receivedQuantity;
  const ordered = summary.orderedQuantity;

  return (
    <details className="everyday-archive-record" data-record-kind="order" data-testid={`order-record-${order.id}`}>
      <summary>
        {coverImageId
          ? <AssetThumb id={coverImageId} variant="row" />
          : <span className="everyday-archive-record__icon" aria-hidden="true"><AppIcon name="archiveBox" size={18} /></span>}
        <span className="everyday-archive-record__main">
          <strong>{order.title}</strong>
          <small>
            <span className={`archive-status archive-status--${order.status}`}>{PURCHASE_ORDER_STATUS_LABEL[order.status]}</span>
            {detail.platform ? ` ${detail.platform}` : ''}
            {detail.shop ? ` · ${detail.shop}` : ''}
            {` · ${summary.productCount} 件`}
            {summary.parcelCount > 0 ? ` · ${summary.parcelCount} 包` : ''}
          </small>
        </span>
        <span className="everyday-archive-record__amount">
          {summary.byCurrency.map((bucket) => (
            <span key={bucket.currency} className="archive-tabular">
              {summary.byCurrency.length > 1 ? `${bucket.currency} ` : ''}{formatMinor(bucket.grandMinor, bucket.currency)}
            </span>
          ))}
        </span>
        <time dateTime={order.orderedAt}>{order.orderedAt ? formatDate(order.orderedAt) : '未記錄'}</time>
      </summary>

      <div className="everyday-archive-record__details">
        <dl>
          <div><dt>平台／店家</dt><dd>{detail.platform || '未記錄'}{detail.shop ? ` · ${detail.shop}` : ''}</dd></div>
          <div><dt>下單／付款</dt><dd className="archive-tabular">{formatDate(detail.orderedAt ?? '')} / {formatDate(detail.paidAt ?? '')}</dd></div>
          {detail.proxyWarehouse && <div><dt>代購／中轉倉</dt><dd>{detail.proxyWarehouse}</dd></div>}
          <div><dt>收貨進度</dt><dd className="archive-tabular">{received} / {ordered} 件</dd></div>
        </dl>

        {detail.purchaseUrl && (
          <a className="everyday-archive-source-link" href={detail.purchaseUrl} target="_blank" rel="noreferrer noopener">開啟購買連結</a>
        )}

        <h4 className="archive-detail-heading">商品</h4>
        <ul className="archive-product-list">
          {detail.products.map((product) => (
            <li key={product.id}>
              {product.imageAssetId && <AssetThumb id={product.imageAssetId} />}
              <div>
                <strong>{product.name || '未命名商品'}</strong>
                <small>{[product.kind, product.series, product.variant].filter(Boolean).join(' · ')}</small>
              </div>
              <span className="archive-tabular">×{product.quantity} · {formatMinor(product.unitAmountMinor, product.currency)}</span>
              <span className="archive-tabular archive-muted">已收 {product.receivedQuantity}</span>
            </li>
          ))}
        </ul>

        <h4 className="archive-detail-heading">費用與金額</h4>
        <ul className="archive-money-list">
          {summary.byCurrency.map((bucket) => (
            <li key={bucket.currency}>
              <strong className="archive-tabular">{bucket.currency} {formatMinor(bucket.grandMinor, bucket.currency)}</strong>
              <span className="archive-hint">
                商品 {formatMinor(bucket.itemsMinor, bucket.currency)}
                　折扣 −{formatMinor(bucket.discountMinor, bucket.currency)}
                　稅 {formatMinor(bucket.taxMinor, bucket.currency)}
                　運費 {formatMinor(bucket.domesticShippingMinor + bucket.internationalShippingMinor, bucket.currency)}
                　代購費 {formatMinor(bucket.proxyFeeMinor, bucket.currency)}
              </span>
              <span className="archive-hint">
                已付 {formatMinor(bucket.paidMinor, bucket.currency)}
                　已退 {formatMinor(bucket.refundedMinor, bucket.currency)}
              </span>
            </li>
          ))}
        </ul>
        {summary.byCurrency.length > 1 && <p className="archive-hint">不同幣別分開列示，不會自動相加。</p>}

        {detail.payments.length > 0 && <>
          <h4 className="archive-detail-heading">付款與退款</h4>
          <ol className="archive-payment-list">
            {detail.payments.map((payment) => (
              <li key={payment.id}>
                <span>{payment.kind === 'refund' ? '退款' : '付款'}</span>
                <span className="archive-tabular">{formatMinor(payment.amountMinor, payment.currency)}</span>
                <time dateTime={payment.at}>{formatDate(payment.at)}</time>
                <span className="archive-muted">{payment.channelRefId ? paymentLabels.get(payment.channelRefId) ?? '未命名渠道' : '未指定渠道'}</span>
              </li>
            ))}
          </ol>
        </>}

        {detail.parcels.length > 0 && <>
          <h4 className="archive-detail-heading">包裹與物流</h4>
          {detail.parcels.map((parcel) => (
            <div className="archive-parcel" key={parcel.id}>
              <div className="archive-parcel__head">
                <strong>{parcel.label}</strong>
                <span>{PURCHASE_ORDER_PARCEL_STATUS_LABEL[parcel.status]}</span>
              </div>
              {(parcel.carrier || parcel.trackingNumber) && (
                <p className="archive-hint">{[parcel.carrier, parcel.trackingNumber].filter(Boolean).join(' · ')}</p>
              )}
              {parcel.events.length > 0 && (
                <ol className="everyday-archive-timeline">
                  {parcel.events.map((event) => (
                    <li key={event.id}>
                      <strong>{event.label || '未命名節點'}</strong>
                      <time dateTime={event.at}>{formatDate(event.at)}</time>
                      {event.note && <p>{event.note}</p>}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </>}

        <AssetStrip ids={detail.receiptAssetIds} label="訂單照片與收據" />

        {order.notes && <p className="everyday-archive-notes">{order.notes}</p>}

        <div className="archive-record-actions">
          <button type="button" className="archive-inline-button" onClick={onEdit} data-testid={`order-edit-${order.id}`}>編輯訂單</button>
          <button type="button" className="archive-inline-button archive-inline-button--danger" onClick={onDelete}>刪除訂單</button>
        </div>
        <p className="archive-hint">刪除只會把訂單標記為已刪除，不會刪掉已保存的圖片或已建立的收藏物品。</p>
      </div>
    </details>
  );
}
