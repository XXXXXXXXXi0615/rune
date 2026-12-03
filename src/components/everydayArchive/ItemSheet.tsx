import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ITEM_STATE_LABEL, computeItemUsageDays, type EverydayArchiveItem } from '@/features/everydayArchive/readModel';
import {
  appendCanonicalItemLifecycle,
  createCanonicalItem,
  findCanonicalItemEntry,
  updateCanonicalItem,
} from '@/features/lifeLedger/canonicalItemStore';
import type { LifeLedgerEntry } from '@/features/lifeLedger/domain';
import { savePortableAsset } from '@/store/assets';
import { TextField } from './ArchiveFields';
import { ItemPhoto } from './ItemPhoto';
import './itemCollection.css';

type ItemState = EverydayArchiveItem['lifecycleState'];

const STATE_OPTIONS: { value: ItemState; label: string }[] = [
  { value: 'active', label: '使用中' },
  { value: 'aging', label: '漸老' },
  { value: 'farewell', label: '告別期' },
  { value: 'retired', label: '已退役' },
];

const IDLE_OPTION: { value: ItemState; label: string } = { value: 'idle', label: '閒置（舊資料）' };

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function formatDay(value: string): string {
  if (!value) return '未記錄';
  const [year, month, day] = value.slice(0, 10).split('-');
  return year && month && day ? `${year}/${month}/${day}` : value;
}

function stateOf(entry: LifeLedgerEntry | undefined, fallback: ItemState): ItemState {
  return entry?.item?.lifecycleState ?? fallback;
}

export function ItemSheet({
  initial,
  onClose,
  onSaved,
}: {
  initial?: EverydayArchiveItem;
  onClose: () => void;
  onSaved: (message: { kind: 'ok' | 'error'; detail?: string }) => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);

  const [name, setName] = useState(initial?.title ?? '');
  const [category, setCategory] = useState(initial?.category ?? '');
  const [startDate, setStartDate] = useState(initial?.startDate || todayIso());
  const [status, setStatus] = useState<ItemState>(initial?.lifecycleState ?? 'active');
  const [endDate, setEndDate] = useState(initial?.endDate ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [assetId, setAssetId] = useState(initial?.assetId);
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState<string>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const options = initial?.lifecycleState === 'idle' ? [...STATE_OPTIONS, IDLE_OPTION] : STATE_OPTIONS;
  const usageDays = computeItemUsageDays(startDate, status === 'retired' ? endDate : undefined);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previous?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  useEffect(() => {
    if (!localPreview) return;
    return () => URL.revokeObjectURL(localPreview);
  }, [localPreview]);

  const pickPhoto = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('請選擇圖片檔。');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setError('圖片超過 12 MB，請先壓縮再選擇。');
      return;
    }
    setError('');
    setPendingPhoto(file);
    setLocalPreview((previous) => {
      if (previous) URL.revokeObjectURL(previous);
      return URL.createObjectURL(file);
    });
  };

  const clearPendingPhoto = () => {
    setPendingPhoto(null);
    setLocalPreview((previous) => {
      if (previous) URL.revokeObjectURL(previous);
      return undefined;
    });
    if (photoInputRef.current) photoInputRef.current.value = '';
  };

  const submit = async () => {
    if (submittingRef.current) return;
    if (!name.trim()) {
      setError('請先填寫物品名稱。');
      return;
    }
    if (!startDate) {
      setError('請選擇開始使用日期。');
      return;
    }
    const effectiveEndDate = status === 'retired' ? (endDate || todayIso()) : '';
    if (status === 'retired' && !endDate) setEndDate(effectiveEndDate);
    setError('');
    submittingRef.current = true;
    setSaving(true);
    try {
      let nextAssetId = assetId;
      if (pendingPhoto) {
        nextAssetId = await savePortableAsset(pendingPhoto, pendingPhoto.type || 'image/webp');
      }

      if (!initial) {
        const result = await createCanonicalItem({
          name: name.trim(),
          category: category.trim() || '未分類',
          startDate,
          endDate: effectiveEndDate || undefined,
          lifecycleState: status,
          notes: notes.trim(),
          assetId: nextAssetId,
        });
        if (result.status !== 'committed') {
          setError(`新增失敗（${result.errorCode ?? 'UNKNOWN'}）。表單內容已保留。`);
          return;
        }
        onSaved({ kind: 'ok', detail: '物品已加入收藏。' });
        return;
      }

      const entry = await findCanonicalItemEntry(initial.id);
      if (!entry) {
        setError('找不到這件物品的正式紀錄，請重新整理後再試。');
        return;
      }
      let revision = entry.revision ?? initial.revision ?? 1;
      const currentState = stateOf(entry, initial.lifecycleState);
      if (status !== currentState) {
        const transition = await appendCanonicalItemLifecycle(initial.id, revision, {
          from: currentState,
          to: status,
          reason: '手動更正生命狀態',
          context: '日常檔案 · 物品收藏',
        });
        if (transition.status !== 'committed') {
          setError(transition.status === 'conflict'
            ? '這件物品已在其他地方變更，表單內容已保留，請重新整理後再試。'
            : `生命狀態更新失敗（${transition.errorCode ?? 'UNKNOWN'}）。表單內容已保留。`);
          return;
        }
        revision = transition.revision ?? revision + 1;
      }

      const updated = await updateCanonicalItem(initial.id, revision, {
        name: name.trim(),
        category: category.trim() || '未分類',
        startDate,
        endDate: effectiveEndDate,
        notes: notes.trim(),
        assetId: nextAssetId,
      });
      if (updated.status !== 'committed') {
        setError(updated.status === 'conflict'
          ? '生命狀態已更新，但其他欄位遇到版本衝突。請重新整理後再儲存一次。'
          : `物品已保存一部分，但其他欄位更新失敗（${updated.errorCode ?? 'UNKNOWN'}）。請重新整理後再試。`);
        return;
      }
      onSaved({ kind: 'ok', detail: '物品已更新。' });
    } catch {
      setError('保存失敗。表單內容已保留，可以再試一次。');
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  const photo = localPreview
    ? <span className="archive-item-photo archive-item-photo--sheet" aria-hidden="true"><img src={localPreview} alt="" /></span>
    : <ItemPhoto assetId={assetId} name={name} className="archive-item-photo--sheet" />;

  return createPortal(
    <div
      className="archive-sheet-backdrop"
      role="presentation"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        className="archive-sheet archive-item-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={dialogRef}
        data-testid="item-sheet"
        data-item-id={initial?.id ?? 'new'}
      >
        <header className="archive-sheet__header">
          <div>
            <span>{initial ? 'EDIT ITEM' : 'NEW ITEM'}</span>
            <h2 id={titleId}>{initial ? '編輯物品' : '加入物品收藏'}</h2>
          </div>
          <button type="button" className="archive-sheet__close" aria-label="關閉" onClick={onClose} disabled={saving}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        <div className="archive-sheet__body">
          <section className="archive-group" aria-labelledby="archive-item-photo-title">
            <div className="archive-group__head">
              <h3 id="archive-item-photo-title">照片</h3>
              <span className="archive-muted">可選</span>
            </div>
            <div className="archive-item-photo-row">
              {photo}
              <div className="archive-item-photo-actions">
                <button type="button" className="archive-secondary-button" onClick={() => photoInputRef.current?.click()} data-testid="item-photo-pick">
                  選擇照片
                </button>
                <input
                  ref={photoInputRef}
                  className="archive-item-photo-input"
                  type="file"
                  accept="image/*"
                  aria-label="選擇物品照片"
                  data-testid="item-photo"
                  onChange={(event) => pickPhoto(event.target.files?.[0])}
                />
                {pendingPhoto && <button type="button" className="archive-inline-button" onClick={clearPendingPhoto}>移除新照片</button>}
                <p className="archive-hint">照片只保存在這台裝置；沒有照片也可以建立物品。</p>
              </div>
            </div>
          </section>

          <section className="archive-group" aria-labelledby="archive-item-basic-title">
            <h3 id="archive-item-basic-title">物品</h3>
            <div className="archive-grid archive-grid--2">
              <TextField label="物品名稱" value={name} required testId="item-name" onChange={setName} />
              <TextField label="分類" value={category} placeholder="未分類" testId="item-category" onChange={setCategory} />
              <TextField label="開始使用日期" type="date" value={startDate} required testId="item-start-date" onChange={setStartDate} />
              <label className="archive-field">
                <span>目前使用天數</span>
                <output className="archive-item-usage" data-testid="item-usage-days">{usageDays} 天</output>
              </label>
            </div>
            <label className="archive-field archive-field--wide">
              <span>描述</span>
              <textarea value={notes} rows={3} data-testid="item-notes" onChange={(event) => setNotes(event.target.value)} />
            </label>
          </section>

          <section className="archive-group" aria-labelledby="archive-item-state-title">
            <h3 id="archive-item-state-title">生命狀態</h3>
            <fieldset className="archive-item-status" data-testid="item-status">
              <legend className="sr-only">生命狀態</legend>
              <div className="archive-item-status__options">
                {options.map((option) => <label
                  key={option.value}
                  className={`archive-item-status__option${status === option.value ? ' is-selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="archive-item-state"
                    value={option.value}
                    checked={status === option.value}
                    onChange={() => setStatus(option.value)}
                    data-testid={`item-status-${option.value}`}
                  />
                  <span>{option.label}</span>
                </label>)}
              </div>
            </fieldset>
            {status === 'retired' && (
              <div className="archive-grid archive-grid--2 archive-item-retire-date">
                <TextField label="退役日期" type="date" value={endDate} testId="item-end-date" onChange={setEndDate} />
              </div>
            )}
            <p className="archive-hint">「漸老」是手動狀態。使用滿一年只作提示，不會自動改寫生命狀態或歷史。</p>
          </section>

          {initial && initial.lifecycleEvents.length > 0 && (
            <section className="archive-group" aria-labelledby="archive-item-history-title">
              <h3 id="archive-item-history-title">生命歷程</h3>
              <ol className="archive-item-history" data-testid="item-history">
                {[...initial.lifecycleEvents].sort((a, b) => a.sequence - b.sequence || a.createdAt.localeCompare(b.createdAt)).map((event) => (
                  <li key={event.id}>
                    <time dateTime={event.createdAt}>{formatDay(event.createdAt)}</time>
                    <strong>{event.from ? `${ITEM_STATE_LABEL[event.from]} → ` : ''}{ITEM_STATE_LABEL[event.to]}</strong>
                    {event.note && <p>{event.note}</p>}
                    {!event.note && event.reason && <p>{event.reason}</p>}
                  </li>
                ))}
              </ol>
            </section>
          )}

          {error && <p className="archive-form-error" role="alert" data-testid="item-error">{error}</p>}
        </div>

        <footer className="archive-sheet__footer">
          <button type="button" className="archive-secondary-button" onClick={onClose} disabled={saving}>取消</button>
          <button type="button" className="archive-primary-button" onClick={() => void submit()} disabled={saving} data-testid="item-save">
            {saving ? '保存中…' : initial ? '保存變更' : '加入收藏'}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
