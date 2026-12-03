import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AppIcon } from '@/components/icons/AppIcon';
import { RuneInlineDelete } from '@/components/ui/rune/RuneMicroInteractions';
import { formatAmount, type TrashRow } from '@/features/everydayArchive/quickRecord';

interface TrashSheetProps {
  rows: TrashRow[];
  busyId: string | null;
  error: string;
  onClose: () => void;
  onRestore: (row: TrashRow) => void | Promise<void>;
  onPurge: (row: TrashRow) => void | Promise<void>;
}

function formatDeletedAt(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat('zh-TW', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(date);
}

/**
 * Trash for canonical financial entries. Deliberately has no receipt preview:
 * opening a deleted record must never re-run the save or print flow, and the
 * only operations here are restore or explicit permanent deletion.
 */
export function TrashSheet({ rows, busyId, error, onClose, onRestore, onPurge }: TrashSheetProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const closeHandlerRef = useRef(onClose);

  useEffect(() => {
    closeHandlerRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    // Bind once: a parent re-render (e.g. after a restore refreshes the list)
    // must not steal focus back to the close button.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      closeHandlerRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    closeRef.current?.focus({ preventScroll: true });
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return createPortal(
    <div className="trash-sheet-backdrop" onClick={onClose}>
      <section
        className="trash-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="trash-sheet-title"
        data-testid="trash-sheet"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="trash-sheet__header">
          <div>
            <span>RECENTLY DELETED</span>
            <h2 id="trash-sheet-title">垃圾桶</h2>
            <p>{rows.length} 筆已刪除的消費紀錄</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="trash-sheet__close"
            aria-label="關閉垃圾桶"
            onClick={onClose}
          >
            ✕
          </button>
        </header>

        <div className="trash-sheet__body">
          {error && <p className="trash-sheet__error" role="alert" data-testid="trash-error">{error}</p>}

          {rows.length === 0
            ? <div className="trash-sheet__empty">
                <AppIcon name="trash" size={26} />
                <strong>垃圾桶是空的</strong>
                <p>刪除的消費紀錄會先放在這裡，之後可以復原。</p>
              </div>
            : <ul className="trash-list">
                {rows.map((row) => {
                  const busy = busyId === row.id;
                  return <li className="trash-row" key={row.id} data-testid={`trash-row-${row.id}`}>
                    <span className="trash-row__icon" aria-hidden="true"><AppIcon name="trash" size={16} /></span>
                    <div className="trash-row__main">
                      <strong>{row.title}</strong>
                      <small>刪除於 {formatDeletedAt(row.deletedAt)}</small>
                    </div>
                    <span className="trash-row__amount">{formatAmount(row.amountMinor, row.currency)}</span>
                    <div className="trash-row__actions">
                      <button
                        type="button"
                        className="trash-row__restore"
                        disabled={Boolean(busyId)}
                        data-testid={`trash-restore-${row.id}`}
                        onClick={() => void onRestore(row)}
                      >
                        {busy ? '處理中…' : '復原'}
                      </button>
                      <RuneInlineDelete
                        className="trash-row__purge"
                        label="永久刪除"
                        confirmLabel="確定永久刪除"
                        cancelLabel="取消"
                        onConfirm={() => onPurge(row)}
                      />
                    </div>
                  </li>;
                })}
              </ul>}
        </div>

        <footer className="trash-sheet__footer">
          <button type="button" className="archive-secondary-button" onClick={onClose}>關閉</button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
