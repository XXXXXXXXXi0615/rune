import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AppIcon, type AppIconName } from '@/components/icons/AppIcon';
import { BackButton } from '@/components/layout/BackButton';
import { QuickRecordSheet } from '@/components/everydayArchive/QuickRecordSheet';
import { ReceiptSheet, type ReceiptMode } from '@/components/everydayArchive/ReceiptSheet';
import { TrashSheet } from '@/components/everydayArchive/TrashSheet';
import { PurchaseOrderRecord } from '@/components/everydayArchive/PurchaseOrderRecord';
import { PurchaseOrderSheet } from '@/components/everydayArchive/PurchaseOrderSheet';
import { SubscriptionSheet } from '@/components/everydayArchive/SubscriptionSheet';
import { ItemSheet } from '@/components/everydayArchive/ItemSheet';
import { ItemPhoto } from '@/components/everydayArchive/ItemPhoto';
import '@/components/everydayArchive/itemCollection.css';
import { LIFE_LEDGER_CHANGED_EVENT } from '@/features/integration/appEntityReference';
import { loadLifeLedgerReadModel } from '@/features/lifeLedger/readModel';
import {
  deleteCanonicalFinance,
  purgeCanonicalFinance,
  restoreCanonicalFinance,
} from '@/features/lifeLedger/canonicalFinanceStore';
import { LifeLedgerMutationService } from '@/features/lifeLedger/mutations';
import { lifeLedgerRepository } from '@/features/lifeLedger/repository';
import {
  applySnapshotRestore,
  collectLifeLedgerSnapshot,
  validateSnapshot,
} from '@/features/lifeLedger/backup';
import { PURCHASE_ORDER_STATUS_LABEL, type PurchaseOrderStatus } from '@/features/lifeLedger/purchaseOrder';
import {
  formatAmount,
  projectSpendRows,
  projectTrashRows,
  receiptFromEntry,
  summarizeDay,
  todayLocalKey,
  type ReceiptModel,
  type TrashRow,
} from '@/features/everydayArchive/quickRecord';
import {
  BILLING_LABEL,
  ITEM_STATE_LABEL,
  SUBSCRIPTION_STATUS_LABEL,
  buildEverydayArchiveReadModel,
  matchesArchiveDateFilter,
  type EverydayArchiveCategory,
  type EverydayArchiveDateFilter,
  type EverydayArchiveItem,
  type EverydayArchiveOrder,
  type EverydayArchiveReadModel,
  type EverydayArchiveSubscription,
} from '@/features/everydayArchive/readModel';
import { useAppStore } from '@/store/useAppStore';
import type { PaymentSource } from '@/types';
import './EverydayArchivePage.css';

const EMPTY_PAYMENT_SOURCES: PaymentSource[] = [];
const mutationService = new LifeLedgerMutationService(lifeLedgerRepository);

const CATEGORY_META: Record<EverydayArchiveCategory, { label: string; subtitle: string; icon: AppIconName }> = {
  orders: { label: '購物訂單', subtitle: '平台、商品與包裹', icon: 'archiveBox' },
  subscriptions: { label: '訂閱服務', subtitle: '續費與方案狀態', icon: 'timeline' },
  deliveries: { label: '外送紀錄', subtitle: '餐廳、餐點與送達', icon: 'food' },
  items: { label: '物品收藏', subtitle: '陪伴你的物品與記憶', icon: 'portfolio' },
};

const ITEM_SUMMARY_STATES: { value: EverydayArchiveItem['lifecycleState']; label: string }[] = [
  { value: 'active', label: '使用中' },
  { value: 'aging', label: '漸老' },
  { value: 'farewell', label: '告別期' },
  { value: 'retired', label: '已退役' },
];

function parseArchiveCategory(value: string | null): EverydayArchiveCategory | null {
  return value === 'orders' || value === 'subscriptions' || value === 'deliveries' || value === 'items' ? value : null;
}

function formatDate(value: string): string {
  if (!value) return '未記錄';
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('zh-TW', { dateStyle: 'medium' }).format(date) : value;
}

function formatSubscriptionAmount(subscription: EverydayArchiveSubscription): string {
  try {
    return new Intl.NumberFormat('zh-TW', { style: 'currency', currency: subscription.currency }).format(subscription.amount);
  } catch {
    return `${subscription.amount} ${subscription.currency}`;
  }
}

function EmptyCategory({ category }: { category: 'orders' | 'deliveries' }) {
  const order = category === 'orders';
  return <div className="everyday-archive-empty" data-testid={`${category}-empty`}>
    <AppIcon name={order ? 'archiveBox' : 'food'} size={30} />
    <strong>{order ? '還沒有購物訂單' : '還沒有外送紀錄'}</strong>
    <p>{order
      ? '建立第一筆訂單後，商品、包裹、付款與退款都會留在這裡；既有支出不會被當成訂單。'
      : '本輪尚未提供正式的外送資料結構；飲食與料理紀錄不會被當成外送訂單。'}</p>
  </div>;
}

function ItemRecord({ item, onEdit }: { item: EverydayArchiveItem; onEdit: () => void }) {
  return <button
    type="button"
    className="archive-item-record"
    data-record-kind="item"
    data-item-state={item.lifecycleState}
    data-testid={`item-record-${item.id}`}
    onClick={onEdit}
  >
    <ItemPhoto assetId={item.assetId} name={item.title} />
    <span className="everyday-archive-record__main">
      <strong>{item.title}</strong>
      <small>{item.category} · {ITEM_STATE_LABEL[item.lifecycleState]} · {item.usageDays} 天</small>
    </span>
    <span className="archive-item-record__meta">
      <time dateTime={item.startDate}>{formatDate(item.startDate)}</time>
      <span aria-hidden="true">查看 ›</span>
    </span>
  </button>;
}

function SubscriptionRecord({ subscription, onEdit }: { subscription: EverydayArchiveSubscription; onEdit: () => void }) {
  return <details className="everyday-archive-record" data-record-kind="subscription">
    <summary>
      <span className="everyday-archive-record__icon" aria-hidden="true"><AppIcon name="timeline" size={20} /></span>
      <span className="everyday-archive-record__main"><strong>{subscription.name}</strong><small>{subscription.purchaseType} · {SUBSCRIPTION_STATUS_LABEL[subscription.status]}</small></span>
      <span className="everyday-archive-record__amount archive-tabular">{formatSubscriptionAmount(subscription)}</span>
      <time dateTime={subscription.renewalDate}>{subscription.renewalDate ? formatDate(subscription.renewalDate) : '無續費日'}</time>
    </summary>
    <div className="everyday-archive-record__details">
      <dl>
        <div><dt>方案金額</dt><dd className="archive-tabular">{formatSubscriptionAmount(subscription)}</dd></div>
        <div><dt>扣款週期</dt><dd>{BILLING_LABEL[subscription.billingCycle]}{subscription.customCycleDays ? ` · ${subscription.customCycleDays} 天` : ''}</dd></div>
        <div><dt>續費狀態</dt><dd>{subscription.autoRenew ? '自動續費' : '不自動續費'}</dd></div>
        <div><dt>訂閱起始</dt><dd>{formatDate(subscription.purchaseDate)}</dd></div>
        {subscription.paymentLabel && <div><dt>付款渠道</dt><dd>{subscription.paymentLabel}</dd></div>}
        <div><dt>下次續費</dt><dd>{subscription.renewalDate ? formatDate(subscription.renewalDate) : '未設定'}</dd></div>
      </dl>
      {subscription.notes && <p className="everyday-archive-notes">{subscription.notes}</p>}
      {subscription.managementUrl && <a className="everyday-archive-source-link" href={subscription.managementUrl} target="_blank" rel="noreferrer noopener">前往管理訂閱</a>}
      <div className="archive-record-actions">
        <button type="button" className="archive-inline-button" onClick={onEdit} data-testid={`subscription-edit-${subscription.id}`}>編輯訂閱</button>
      </div>
    </div>
  </details>;
}

export function EverydayArchivePage() {
  const subscriptions = useAppStore(state => state.subscriptions);
  const paymentSources = useAppStore(state => state.paymentSources ?? EMPTY_PAYMENT_SOURCES);
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedCategory = parseArchiveCategory(searchParams.get('category'));
  const [lifeModel, setLifeModel] = useState<Awaited<ReturnType<typeof loadLifeLedgerReadModel>>>();
  const [loadError, setLoadError] = useState(false);
  const [category, setCategory] = useState<EverydayArchiveCategory>(requestedCategory ?? 'orders');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState<EverydayArchiveDateFilter>('all');
  const [view, setView] = useState<'spend' | EverydayArchiveCategory>(requestedCategory ?? 'spend');
  const [quickOpen, setQuickOpen] = useState(false);
  const [receipt, setReceipt] = useState<{ model: ReceiptModel; mode: ReceiptMode } | null>(null);
  const [orderSheet, setOrderSheet] = useState<{ initial?: EverydayArchiveOrder } | null>(null);
  const [subscriptionSheet, setSubscriptionSheet] = useState<{ initial?: EverydayArchiveSubscription } | null>(null);
  const [itemSheet, setItemSheet] = useState<{ initial?: EverydayArchiveItem } | null>(
    requestedCategory === 'items' && searchParams.get('new') === '1' ? {} : null,
  );
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [trashBusyId, setTrashBusyId] = useState<string | null>(null);
  const [trashError, setTrashError] = useState('');
  const handledItemQuery = useRef<string | null>(null);

  const reload = useCallback(() => {
    setLoadError(false);
    void loadLifeLedgerReadModel().then(setLifeModel).catch(() => setLoadError(true));
  }, []);

  useEffect(() => {
    reload();
    window.addEventListener(LIFE_LEDGER_CHANGED_EVENT, reload);
    window.addEventListener('focus', reload);
    return () => {
      window.removeEventListener(LIFE_LEDGER_CHANGED_EVENT, reload);
      window.removeEventListener('focus', reload);
    };
  }, [reload]);

  useEffect(() => { setStatusFilter('all'); setDateFilter('all'); }, [category]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const archive = useMemo<EverydayArchiveReadModel | undefined>(() => lifeModel
    ? buildEverydayArchiveReadModel(lifeModel, subscriptions, paymentSources)
    : undefined, [lifeModel, subscriptions, paymentSources]);
  const paymentLabels = useMemo(
    () => new Map(paymentSources.map((source) => [source.id, source.name])),
    [paymentSources],
  );

  useEffect(() => {
    const requestedItem = searchParams.get('item');
    if (!requestedItem) {
      handledItemQuery.current = null;
      return;
    }
    if (!archive || handledItemQuery.current === requestedItem) return;
    const found = archive.items.find((item) => item.id === requestedItem || item.sourceLegacyId === requestedItem);
    if (!found) return;
    handledItemQuery.current = requestedItem;
    // Keep the deep-link open async so the effect remains a synchronization
    // point, not a synchronous cascade during render.
    const timer = window.setTimeout(() => setItemSheet({ initial: found }), 0);
    return () => window.clearTimeout(timer);
  }, [archive, searchParams]);

  const clearItemParams = () => {
    // Keep the handled refs until the URL actually drops the query. React may
    // re-render with the old search params while the archive is reloading; a
    // reset here would immediately reopen the sheet we just closed.
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete('item');
      next.delete('new');
      return next;
    }, { replace: true });
  };

  const openItem = (item: EverydayArchiveItem) => {
    handledItemQuery.current = item.id;
    setItemSheet({ initial: item });
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('category', 'items');
      next.set('item', item.id);
      next.delete('new');
      return next;
    }, { replace: true });
  };

  const openNewItem = () => {
    setItemSheet({});
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('category', 'items');
      next.set('new', '1');
      next.delete('item');
      return next;
    }, { replace: true });
  };

  const selectCategory = (nextCategory: EverydayArchiveCategory) => {
    setCategory(nextCategory);
    setView(nextCategory);
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('category', nextCategory);
      next.delete('item');
      next.delete('new');
      return next;
    }, { replace: true });
  };

  const backToSpend = () => {
    setView('spend');
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete('category');
      next.delete('item');
      next.delete('new');
      return next;
    }, { replace: true });
  };

  const normalizedQuery = query.trim().toLocaleLowerCase('zh-TW');
  const items = useMemo(() => (archive?.items ?? []).filter(item => {
    const matchesQuery = !normalizedQuery || [item.title, item.category, item.notes].some(value => value.toLocaleLowerCase('zh-TW').includes(normalizedQuery));
    return matchesQuery && (statusFilter === 'all' || item.lifecycleState === statusFilter) && matchesArchiveDateFilter(item.startDate, dateFilter);
  }), [archive?.items, dateFilter, normalizedQuery, statusFilter]);

  const itemSummary = useMemo(() => {
    const counts: Record<EverydayArchiveItem['lifecycleState'], number> = {
      active: 0, idle: 0, aging: 0, farewell: 0, retired: 0,
    };
    for (const item of archive?.items ?? []) counts[item.lifecycleState] += 1;
    return counts;
  }, [archive?.items]);

  const summaryStates = itemSummary.idle > 0
    ? [...ITEM_SUMMARY_STATES.slice(0, 3), { value: 'idle' as const, label: ITEM_STATE_LABEL.idle }, ITEM_SUMMARY_STATES[3]]
    : ITEM_SUMMARY_STATES;

  const visibleSubscriptions = useMemo(() => (archive?.subscriptions ?? []).filter(subscription => {
    const matchesQuery = !normalizedQuery || [subscription.name, subscription.purchaseType, subscription.notes, subscription.paymentLabel ?? ''].some(value => value.toLocaleLowerCase('zh-TW').includes(normalizedQuery));
    return matchesQuery && (statusFilter === 'all' || subscription.status === statusFilter) && matchesArchiveDateFilter(subscription.renewalDate || subscription.purchaseDate, dateFilter);
  }), [archive?.subscriptions, dateFilter, normalizedQuery, statusFilter]);

  const visibleOrders = useMemo(() => (archive?.orders ?? []).filter(order => {
    const haystack = [order.title, order.platform, order.shop ?? '', order.productNames, order.notes];
    const matchesQuery = !normalizedQuery || haystack.some(value => value.toLocaleLowerCase('zh-TW').includes(normalizedQuery));
    return matchesQuery && (statusFilter === 'all' || order.status === statusFilter) && matchesArchiveDateFilter(order.orderedAt, dateFilter);
  }), [archive?.orders, dateFilter, normalizedQuery, statusFilter]);

  const count = category === 'items'
    ? archive?.items.length ?? 0
    : category === 'subscriptions'
      ? archive?.subscriptions.length ?? 0
      : category === 'orders'
        ? archive?.orders.length ?? 0
        : 0;

  const deleteOrder = async (order: EverydayArchiveOrder) => {
    if (!window.confirm(`刪除「${order.title}」？既有圖片與已建立的收藏物品不會被刪除。`)) return;
    const result = await mutationService.execute({
      type: 'DeletePurchaseOrder',
      commandId: `po:ui:del:${Date.now()}`,
      entityId: order.id,
      expectedRevision: order.revision,
    });
    if (result.status === 'committed') {
      setNotice({ kind: 'ok', text: '訂單已刪除。' });
      reload();
    } else if (result.status === 'conflict') {
      setNotice({ kind: 'error', text: '這筆訂單已被修改，請重新整理後再試。' });
    } else {
      setNotice({ kind: 'error', text: `刪除失敗（${result.errorCode ?? 'UNKNOWN'}）。` });
    }
  };

  const removeSpend = async (row: { id: string; revision: number }) => {
    if (trashBusyId) return;
    setTrashBusyId(row.id);
    try {
      const result = await deleteCanonicalFinance(row.id, row.revision);
      if (result.status === 'committed') {
        setNotice({ kind: 'ok', text: '已移到垃圾桶，可以隨時復原。' });
        reload();
      } else if (result.status === 'conflict') {
        setNotice({ kind: 'error', text: '這筆紀錄已被修改，請重新整理後再試。' });
        reload();
      } else {
        setNotice({ kind: 'error', text: `刪除失敗（${result.errorCode ?? 'UNKNOWN'}）。紀錄未被移除。` });
      }
    } catch {
      setNotice({ kind: 'error', text: '刪除失敗。紀錄未被移除，可以再試一次。' });
    } finally {
      setTrashBusyId(null);
    }
  };

  const restoreTrash = async (row: TrashRow) => {
    if (trashBusyId) return;
    setTrashBusyId(row.id);
    setTrashError('');
    try {
      const result = await restoreCanonicalFinance(row.id, row.revision);
      if (result.status === 'committed') {
        setNotice({ kind: 'ok', text: '已復原這筆消費紀錄。' });
        reload();
      } else if (result.status === 'conflict') {
        setTrashError('這筆紀錄已被修改，請關閉垃圾桶重新整理後再試。');
        reload();
      } else {
        setTrashError(`復原失敗（${result.errorCode ?? 'UNKNOWN'}）。紀錄仍在垃圾桶。`);
      }
    } catch {
      setTrashError('復原失敗。紀錄仍在垃圾桶，可以再試一次。');
    } finally {
      setTrashBusyId(null);
    }
  };

  const purgeTrash = async (row: TrashRow) => {
    if (trashBusyId) return;
    setTrashBusyId(row.id);
    setTrashError('');
    try {
      const result = await purgeCanonicalFinance(row.id, row.revision);
      if (result.status === 'committed') {
        setNotice({ kind: 'ok', text: '已永久刪除這筆消費紀錄。' });
        reload();
      } else if (result.status === 'conflict') {
        setTrashError('這筆紀錄已被修改，請關閉垃圾桶重新整理後再試。');
        reload();
      } else {
        setTrashError(`永久刪除失敗（${result.errorCode ?? 'UNKNOWN'}）。紀錄仍在垃圾桶。`);
      }
    } catch {
      setTrashError('永久刪除失敗。紀錄仍在垃圾桶，可以再試一次。');
    } finally {
      setTrashBusyId(null);
    }
  };

  const exportSnapshot = async () => {
    setBackupBusy(true);
    try {
      const snapshot = await collectLifeLedgerSnapshot(lifeLedgerRepository);
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      link.href = url;
      link.download = `life-ledger-snapshot-${stamp}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setNotice({ kind: 'ok', text: `已匯出快照（${snapshot.counts.entries} 筆記錄）。` });
    } catch {
      setNotice({ kind: 'error', text: '匯出失敗。' });
    } finally {
      setBackupBusy(false);
    }
  };

  const restoreSnapshot = async (file: File | undefined) => {
    if (!file) return;
    setBackupBusy(true);
    try {
      const validation = validateSnapshot(await file.text());
      if (!validation.ok || !validation.snapshot) {
        setNotice({ kind: 'error', text: `快照無法使用：${validation.errors[0]}` });
        return;
      }
      const plan = await applySnapshotRestore(validation.snapshot, { repository: lifeLedgerRepository, dryRun: true });
      const confirmed = window.confirm(
        `即將還原 ${validation.counts!.entries} 筆記錄：新增 ${plan.added}、更新 ${plan.updated}、跳過 ${plan.skipped}。本機獨有的記錄不會被刪除。要繼續嗎？`,
      );
      if (!confirmed) return;
      const applied = await applySnapshotRestore(validation.snapshot, { repository: lifeLedgerRepository });
      setNotice({ kind: 'ok', text: `還原完成：新增 ${applied.added}、更新 ${applied.updated}、跳過 ${applied.skipped}。` });
      reload();
    } catch {
      setNotice({ kind: 'error', text: '還原失敗，既有資料未被刪除。' });
    } finally {
      setBackupBusy(false);
    }
  };

  const openCreate = () => {
    if (category === 'orders') setOrderSheet({});
    else if (category === 'subscriptions') setSubscriptionSheet({});
    else if (category === 'items') openNewItem();
    else setNotice({ kind: 'error', text: `${CATEGORY_META[category].label}本輪尚未開放新增。` });
  };

  const canCreate = category === 'orders' || category === 'subscriptions' || category === 'items';

  const spendRows = useMemo(() => projectSpendRows(lifeModel?.entries ?? []), [lifeModel?.entries]);
  const trashRows = useMemo(() => projectTrashRows(lifeModel?.deletedEntries ?? []), [lifeModel?.deletedEntries]);
  const entryById = useMemo(() => new Map((lifeModel?.entries ?? []).map(entry => [entry.id, entry])), [lifeModel?.entries]);
  const todayKey = todayLocalKey();
  const todaySummary = useMemo(() => summarizeDay(spendRows, todayKey), [spendRows, todayKey]);

  const visibleSpend = useMemo(() => spendRows.filter(row => {
    const matchesQuery = !normalizedQuery
      || [row.title, row.note ?? '', row.currency].some(value => value.toLocaleLowerCase('zh-TW').includes(normalizedQuery));
    return matchesQuery && matchesArchiveDateFilter(row.dayKey, dateFilter);
  }), [spendRows, normalizedQuery, dateFilter]);

  const dayLabel = (dayKey: string) => {
    if (dayKey === todayKey) return '今天';
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    if (dayKey === yesterdayKey) return '昨天';
    return dayKey.slice(5).replace('-', '/');
  };

  const openReceipt = (entryId: string) => {
    const entry = entryById.get(entryId);
    if (!entry) return;
    const model = receiptFromEntry(entry, {
      paymentLabel: entry.monetary && entry.monetary.accountId !== 'default'
        ? paymentSources.find(source => source.id === entry.monetary!.accountId)?.name
        : undefined,
    });
    if (model) setReceipt({ model, mode: 'history' });
  };

  return <main className="everyday-archive-page" data-testid="everyday-archive-page">
    <header className="everyday-archive-header">
      <BackButton fallback="/" />
      <div className="everyday-archive-heading">
        <h1>日常檔案</h1>
        <p>Everyday Archive</p>
      </div>
      <details className="archive-manage" data-testid="archive-manage">
        <summary>管理</summary>
        <div className="archive-manage__panel">
          <p>備份只存在這台裝置，不會上傳或同步。</p>
          <button type="button" className="archive-secondary-button" onClick={() => void exportSnapshot()} disabled={backupBusy} data-testid="archive-export">匯出快照</button>
          <label className="archive-secondary-button archive-file-button">
            還原快照
            <input type="file" accept="application/json" data-testid="archive-restore" onChange={(event) => void restoreSnapshot(event.target.files?.[0])} />
          </label>
          <button
            type="button"
            className="archive-secondary-button"
            onClick={() => { setTrashError(''); setTrashOpen(true); }}
            data-testid="archive-trash-open-manage"
          >
            <AppIcon name="trash" size={14} />
            垃圾桶（{trashRows.length}）
          </button>
        </div>
      </details>
    </header>

    {view === 'spend' && <>
      <div className="archive-actions">
        <button type="button" className="archive-primary-button archive-cta" onClick={() => setQuickOpen(true)} data-testid="archive-quick-record">
          <AppIcon name="plus" size={18} /> 記一筆
        </button>
        <button type="button" className="archive-secondary-button" disabled title="掃描尚未開放" data-testid="archive-scan">
          <AppIcon name="search" size={16} /> 掃描小票
        </button>
      </div>
      <p className="archive-scan-note" data-testid="archive-scan-note">掃描小票尚未開放。本輪不提供任何假的掃描結果，明細欄位契約通過後才會接入。</p>

      <section className="archive-today" aria-labelledby="archive-today-title">
        <header>
          <h2 id="archive-today-title">今天</h2>
          <span data-testid="archive-today-count">{todaySummary.count} 筆</span>
        </header>
        <p className="archive-today__amount" data-testid="archive-today-total">
          {todaySummary.totals.length === 0
            ? '還沒有今天的消費紀錄'
            : todaySummary.totals.map(bucket => formatAmount(bucket.amountMinor, bucket.currency)).join(' · ')}
        </p>
      </section>

      <div className="archive-tools">
        <label className="archive-search">
          <AppIcon name="search" size={16} />
          <span className="sr-only">搜尋消費紀錄</span>
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="搜尋名稱或備註" type="search" data-testid="archive-search" />
        </label>
        <div className="archive-filters" aria-label="篩選記錄">
          <select value={dateFilter} onChange={event => setDateFilter(event.target.value as EverydayArchiveDateFilter)} aria-label="日期篩選" data-testid="archive-date-filter">
            <option value="all">全部日期</option>
            <option value="year">今年</option>
            <option value="recent90">最近 90 日</option>
          </select>
        </div>
      </div>

      {notice && <p className={`archive-notice archive-notice--${notice.kind}`} role="status" data-testid="archive-notice">{notice.text}</p>}

      {loadError && <div className="everyday-archive-status is-error" role="alert"><strong>暫時無法讀取紀錄。</strong><button type="button" onClick={reload}>重新讀取</button></div>}
      {!loadError && !lifeModel && <p className="everyday-archive-status" aria-live="polite">正在讀取紀錄…</p>}

      {lifeModel && <section className="everyday-archive-section" aria-labelledby="archive-recent-title">
        <header className="archive-section-head">
          <h2 id="archive-recent-title">最近消費</h2>
          <p>{visibleSpend.length} 筆</p>
          <button
            type="button"
            className="archive-trash-link"
            onClick={() => { setTrashError(''); setTrashOpen(true); }}
            data-testid="archive-trash-open"
          >
            <AppIcon name="trash" size={14} />
            垃圾桶{trashRows.length ? ` ${trashRows.length}` : ''}
          </button>
        </header>
        {visibleSpend.length === 0
          ? <div className="everyday-archive-empty">
              <AppIcon name="archiveBox" size={28} />
              <strong>{spendRows.length ? '沒有符合條件的紀錄' : '還沒有消費紀錄'}</strong>
              <p>{spendRows.length ? '調整搜尋或日期後再查看。' : '按上面的「記一筆」，三個欄位就能存。'}</p>
            </div>
          : <div className="spend-list" data-testid="spend-list">
              {visibleSpend.map(row => <div className="spend-item" key={row.id}>
                <button
                  type="button"
                  className="spend-row"
                  onClick={() => openReceipt(row.id)}
                  data-testid={`spend-row-${row.id}`}
                >
                  <span className="spend-row__icon" aria-hidden="true"><AppIcon name="archiveBox" size={16} /></span>
                  <span className="spend-row__main">
                    <strong>{row.title}</strong>
                    <small>{dayLabel(row.dayKey)}{row.uncategorised ? ' · 未分類' : ''}</small>
                  </span>
                  <span className="spend-row__amount">{formatAmount(row.amountMinor, row.currency)}</span>
                </button>
                <button
                  type="button"
                  className="spend-delete"
                  aria-label={`刪除「${row.title}」，移到垃圾桶`}
                  title="移到垃圾桶"
                  disabled={Boolean(trashBusyId)}
                  onClick={() => void removeSpend(row)}
                  data-testid={`spend-delete-${row.id}`}
                >
                  <AppIcon name="trash" size={15} />
                </button>
              </div>)}
            </div>}
      </section>}

      <nav className="archive-secondary-nav" aria-label="其他分類" data-testid="archive-secondary-nav">
        {(Object.keys(CATEGORY_META) as EverydayArchiveCategory[]).map(key => (
          <button type="button" key={key} onClick={() => selectCategory(key)}>
            <AppIcon name={CATEGORY_META[key].icon} size={15} />
            <span>{CATEGORY_META[key].label}</span>
          </button>
        ))}
      </nav>
    </>}

    {view !== 'spend' && <>
      <button type="button" className="archive-back-to-spend" onClick={backToSpend} data-testid="archive-back-to-spend">‹ 最近消費</button>

      <nav className="archive-nav" aria-label="日常檔案分類" data-testid="archive-nav">
        {(Object.keys(CATEGORY_META) as EverydayArchiveCategory[]).map(key => (
          <button
            type="button"
            key={key}
            className={`archive-nav__item${category === key ? ' is-active' : ''}`}
            aria-current={category === key ? 'page' : undefined}
            onClick={() => selectCategory(key)}
          >
            <AppIcon name={CATEGORY_META[key].icon} size={16} />
            <span>{CATEGORY_META[key].label}</span>
          </button>
        ))}
      </nav>

      <div className="archive-tools">
        <label className="archive-search">
          <AppIcon name="search" size={16} />
          <span className="sr-only">搜尋目前分類</span>
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder={`搜尋${CATEGORY_META[category].label}`} type="search" data-testid="archive-search" />
        </label>
        {category !== 'deliveries' && (
          <div className="archive-filters" aria-label="篩選記錄">
            <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)} aria-label="狀態篩選" data-testid="archive-status-filter">
              <option value="all">全部狀態</option>
              {category === 'items'
                ? Object.entries(ITEM_STATE_LABEL).map(([value, label]) => <option value={value} key={value}>{label}</option>)
                : category === 'orders'
                  ? (Object.keys(PURCHASE_ORDER_STATUS_LABEL) as PurchaseOrderStatus[]).map(value => <option value={value} key={value}>{PURCHASE_ORDER_STATUS_LABEL[value]}</option>)
                  : Object.entries(SUBSCRIPTION_STATUS_LABEL).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
            <select value={dateFilter} onChange={event => setDateFilter(event.target.value as EverydayArchiveDateFilter)} aria-label="日期篩選" data-testid="archive-date-filter">
              <option value="all">全部日期</option>
              <option value="year">今年</option>
              <option value="recent90">最近 90 日</option>
            </select>
          </div>
        )}
      </div>

      {notice && <p className={`archive-notice archive-notice--${notice.kind}`} role="status" data-testid="archive-notice">{notice.text}</p>}

      <section className="everyday-archive-section" aria-labelledby="everyday-archive-section-title">
        <header className="archive-section-head">
          <h2 id="everyday-archive-section-title">{CATEGORY_META[category].label}</h2>
          <p>{CATEGORY_META[category].subtitle}</p>
          <span className="archive-count" data-testid="archive-count">{count} 筆</span>
          <button type="button" className="archive-primary-button archive-primary-button--compact" onClick={openCreate} data-testid="archive-create" title={canCreate ? undefined : '此分類本輪尚未開放新增'}>
            <AppIcon name="plus" size={15} /> 新增
          </button>
        </header>

        {category === 'orders' && loadError && <div className="everyday-archive-status is-error" role="alert"><strong>暫時無法讀取訂單。</strong><button type="button" onClick={reload}>重新讀取</button></div>}
        {category === 'orders' && !loadError && !lifeModel && <p className="everyday-archive-status" aria-live="polite">正在讀取訂單…</p>}
        {category === 'orders' && lifeModel && (visibleOrders.length
          ? <div className="everyday-archive-list" data-testid="orders-list">{visibleOrders.map(order => <PurchaseOrderRecord
              order={order}
              paymentLabels={paymentLabels}
              key={order.id}
              onEdit={() => setOrderSheet({ initial: order })}
              onDelete={() => void deleteOrder(order)}
            />)}</div>
          : (archive?.orders.length
            ? <div className="everyday-archive-empty"><AppIcon name="search" size={30} /><strong>沒有符合條件的訂單</strong><p>調整搜尋或篩選條件後再查看。</p></div>
            : <EmptyCategory category="orders" />))}

        {category === 'deliveries' && <EmptyCategory category="deliveries" />}

        {category === 'items' && !lifeModel && !loadError && <p className="everyday-archive-status" aria-live="polite">正在讀取物品收藏…</p>}
        {category === 'items' && loadError && <div className="everyday-archive-status is-error" role="alert"><strong>暫時無法讀取物品收藏。</strong><button type="button" onClick={reload}>重新讀取</button></div>}
        {category === 'items' && lifeModel && <>
          <div className="archive-item-summary" role="group" aria-label="物品狀態摘要" data-testid="archive-item-summary">
            <button
              type="button"
              className={`archive-item-summary__chip${statusFilter === 'all' ? ' is-active' : ''}`}
              aria-pressed={statusFilter === 'all'}
              onClick={() => setStatusFilter('all')}
            >
              全部 <b>{archive?.items.length ?? 0}</b>
            </button>
            {summaryStates.map((state) => <button
              type="button"
              key={state.value}
              className={`archive-item-summary__chip${statusFilter === state.value ? ' is-active' : ''}`}
              aria-pressed={statusFilter === state.value}
              onClick={() => setStatusFilter(state.value)}
              data-testid={`item-summary-${state.value}`}
            >
              {state.label} <b>{itemSummary[state.value]}</b>
            </button>)}
          </div>
          {items.length
            ? <div className="everyday-archive-list" data-testid="archive-items-list">{items.map(item => <ItemRecord item={item} key={item.id} onEdit={() => openItem(item)} />)}</div>
            : <div className="everyday-archive-empty"><AppIcon name="portfolio" size={30} /><strong>{archive?.items.length ? '沒有符合條件的物品' : '尚未收錄物品'}</strong><p>{archive?.items.length ? '調整搜尋、狀態或日期後再查看。' : '加入第一件物品，照片、開始日期與生命狀態都會留在這裡。'}</p></div>}
        </>}

        {category === 'subscriptions' && (visibleSubscriptions.length
          ? <div className="everyday-archive-list" data-testid="subscriptions-list">{visibleSubscriptions.map(subscription => <SubscriptionRecord
              subscription={subscription}
              key={subscription.id}
              onEdit={() => setSubscriptionSheet({ initial: subscription })}
            />)}</div>
          : <div className="everyday-archive-empty"><AppIcon name="timeline" size={30} /><strong>{archive?.subscriptions.length ? '沒有符合條件的訂閱' : '尚未記錄訂閱服務'}</strong><p>{archive?.subscriptions.length ? '調整搜尋或篩選條件後再查看。' : '新增第一筆訂閱後，續費日與付款渠道都會留在這裡。'}</p></div>)}
      </section>
    </>}

    {quickOpen && <QuickRecordSheet
      entries={lifeModel?.entries ?? []}
      paymentSources={paymentSources}
      onClose={() => setQuickOpen(false)}
      onPreview={(model) => setReceipt({ model, mode: 'draft' })}
      onSaved={(model) => {
        setQuickOpen(false);
        setReceipt({ model, mode: 'saved' });
        setNotice({ kind: 'ok', text: '已保存。' });
        reload();
      }}
    />}

    {receipt && <ReceiptSheet
      model={receipt.model}
      mode={receipt.mode}
      onClose={() => setReceipt(null)}
      onBackToEdit={receipt.mode === 'draft' ? () => setReceipt(null) : undefined}
    />}

    {trashOpen && <TrashSheet
      rows={trashRows}
      busyId={trashBusyId}
      error={trashError}
      onClose={() => setTrashOpen(false)}
      onRestore={restoreTrash}
      onPurge={purgeTrash}
    />}

    {orderSheet && <PurchaseOrderSheet
      initial={orderSheet.initial}
      paymentSources={paymentSources}
      onClose={() => setOrderSheet(null)}
      onSaved={(message) => {
        if (message.kind === 'ok') {
          setOrderSheet(null);
          setNotice({ kind: 'ok', text: message.detail ?? '已保存。' });
          reload();
        } else if (message.kind === 'conflict') {
          setNotice({ kind: 'error', text: '訂單版本衝突，已保留你的表單內容。' });
        } else {
          setNotice({ kind: 'error', text: '保存失敗，表單內容已保留。' });
        }
      }}
    />}

    {subscriptionSheet && <SubscriptionSheet
      initial={subscriptionSheet.initial}
      paymentSources={paymentSources}
      onClose={() => setSubscriptionSheet(null)}
      onSaved={(message) => {
        if (message.kind === 'ok') {
          setSubscriptionSheet(null);
          setNotice({ kind: 'ok', text: message.detail ?? '已保存。' });
        } else {
          setNotice({ kind: 'error', text: '保存失敗，表單內容已保留。' });
        }
      }}
    />}

    {itemSheet && <ItemSheet
      initial={itemSheet.initial}
      onClose={() => { setItemSheet(null); clearItemParams(); }}
      onSaved={(message) => {
        if (message.kind === 'ok') {
          setItemSheet(null);
          clearItemParams();
          setNotice({ kind: 'ok', text: message.detail ?? '已保存。' });
          reload();
        } else {
          setNotice({ kind: 'error', text: '保存失敗，表單內容已保留。' });
        }
      }}
    />}
  </main>;
}
