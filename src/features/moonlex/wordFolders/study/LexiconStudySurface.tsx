import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MobileShellOverlay } from '@/components/layout/MobileShellOverlay';
import type { Folder } from '../types';
import { speakWord } from '../stage1/speech';
import './LexiconStudySurface.css';

export interface LexiconStudySurfaceProps {
  folders: readonly Folder[];
  folderId: string;
  onQuiz: (folderId: string) => void;
  onClose: () => void;
  onStar: (wordId: string, starred: boolean) => boolean;
}

/**
 * Daily word browsing for the learning entry: a compact three-column grid plus a
 * word detail overlay. Nothing here scores anything — the original review engine is
 * only mounted when the user explicitly starts the test.
 */
export function LexiconStudySurface({ folders, folderId, onQuiz, onClose, onStar }: LexiconStudySurfaceProps) {
  const gridRef = useRef<HTMLUListElement>(null);
  const rootRef = useRef<HTMLElement>(null);
  const sourceRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(false);
  const [detailIndex, setDetailIndex] = useState<number | null>(null);
  const [notice, setNotice] = useState('');

  const folder = useMemo(() => folders.find(item => item.id === folderId), [folders, folderId]);
  const words = folder?.words ?? [];
  const boundedIndex = detailIndex === null ? null : Math.min(detailIndex, Math.max(0, words.length - 1));
  const detail = boundedIndex === null ? undefined : words[boundedIndex];

  const restoreFocus = useCallback(() => {
    const origin = sourceRef.current;
    window.requestAnimationFrame(() => {
      // A user who already moved focus inside this surface wins over the deferred restore.
      const active = document.activeElement;
      if (active !== document.body && rootRef.current?.contains(active)) return;
      if (origin?.isConnected) origin.focus({ preventScroll: true });
      else gridRef.current?.querySelector<HTMLButtonElement>('.lexicon-pill')?.focus({ preventScroll: true });
    });
  }, []);

  const closeDetail = useCallback(() => {
    setDetailIndex(null);
    setNotice('');
    restoreFocus();
  }, [restoreFocus]);

  // Only an opening gesture takes focus; paging keeps focus on the control used.
  useEffect(() => {
    const open = detailIndex !== null;
    if (open && !openRef.current) panelRef.current?.focus({ preventScroll: true });
    openRef.current = open;
  }, [detailIndex]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      if (detailIndex !== null) closeDetail();
      else onClose();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [closeDetail, detailIndex, onClose]);

  // Paging inside the detail follows the grid order; the last word stops, it never wraps into scoring.
  function step(delta: number) {
    if (boundedIndex === null) return;
    const next = Math.max(0, Math.min(words.length - 1, boundedIndex + delta));
    if (next === boundedIndex) return;
    setDetailIndex(next);
    setNotice('');
  }

  function openDetail(index: number, trigger: HTMLButtonElement) {
    sourceRef.current = trigger;
    setNotice('');
    setDetailIndex(index);
  }

  return (
    <section ref={rootRef} className="lexicon-study" data-testid="lexicon-study-grid" aria-labelledby="lexicon-study-title" data-lexicon-detail={detailIndex === null ? undefined : 'on'}>
      <div className="lexicon-study-head">
        <div className="lexicon-study-titles">
          <h2 id="lexicon-study-title" className="lexicon-study-title">{folder?.label ?? '詞彙'} · 詞彙網格</h2>
          <p className="lexicon-study-sub">{words.length ? `${words.length} 個單字 · 點膠囊看詳情，瀏覽不會記錄成績` : '這個詞夾目前沒有詞彙。'}</p>
        </div>
        <button type="button" className="lexicon-study-close" data-lexicon-grid-back aria-label="返回詞夾首頁" onClick={onClose}>返回</button>
      </div>

      {notice && <p className="lexicon-study-notice" role="status" data-lexicon-grid-notice>{notice}</p>}

      {words.length > 0 && (
        <ul ref={gridRef} className="lexicon-pill-grid" data-lexicon-pill-grid role="list">
          {words.map((word, index) => (
            <li className="lexicon-pill-item" key={word.id}>
              <button
                type="button"
                className="lexicon-pill"
                data-lexicon-pill={word.id}
                aria-label={`${word.word}${word.reading ? `，${word.reading}` : ''}，${word.starred ? '已收藏' : '尚未收藏'}，第 ${index + 1} 個，共 ${words.length} 個，開啟單字詳情`}
                onClick={event => openDetail(index, event.currentTarget)}
              >
                {word.starred && <span className="lexicon-pill-star" aria-hidden="true">★</span>}
                <span className="lexicon-pill-word">{word.word}</span>
                {word.reading && <span className="lexicon-pill-reading">{word.reading}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="lexicon-study-actions" data-pet-safe-region="interactive">
        <button type="button" className="lexicon-quiz" data-lexicon-quiz disabled={!words.length} onClick={() => folder && onQuiz(folder.id)}>
          開始測驗「{folder?.label ?? ''}」
        </button>
        <p className="lexicon-study-hint">測驗才會記錄認識／不認識與複習排程；随时可返回網格繼續瀏覽。</p>
      </div>

      {detail && (
        <MobileShellOverlay variant="dialog" onClose={closeDetail} className="lexicon-detail-layer">
          <div
            className="lexicon-detail"
            role="dialog"
            aria-modal="true"
            aria-labelledby="lexicon-detail-term"
            data-lexicon-detail-panel
            tabIndex={-1}
            ref={panelRef}
          >
            <div className="lexicon-detail-head">
              <span className="lexicon-detail-kicker">{folder?.label} · 單字詳情</span>
              <span className="lexicon-detail-progress" data-lexicon-detail-progress role="progressbar" aria-label="網格位置" aria-valuemin={1} aria-valuemax={words.length} aria-valuenow={(boundedIndex ?? 0) + 1}>{(boundedIndex ?? 0) + 1} / {words.length}</span>
              <button type="button" className="lexicon-detail-close" data-lexicon-detail-close aria-label="關閉單字詳情" onClick={closeDetail}>×</button>
            </div>
            <h3 id="lexicon-detail-term" className="lexicon-detail-term" data-lexicon-detail-term>{detail.word}</h3>
            {(detail.phonetic || detail.reading) && <p className="lexicon-detail-reading" data-lexicon-detail-reading>{detail.phonetic || detail.reading}</p>}
            <p className="lexicon-detail-meaning" data-lexicon-detail-meaning>{detail.meaning}</p>
            {detail.example && (
              <blockquote className="lexicon-detail-example">
                <span data-lexicon-detail-example>{detail.example}</span>
                {detail.exampleZh && <cite data-lexicon-detail-example-zh>{detail.exampleZh}</cite>}
              </blockquote>
            )}
            <div className="lexicon-detail-tools" data-pet-safe-region="interactive">
              <button
                type="button"
                className="lexicon-detail-tool"
                data-lexicon-detail-star
                aria-pressed={detail.starred}
                aria-label={detail.starred ? `取消收藏 ${detail.word}` : `收藏 ${detail.word}`}
                onClick={() => {
                  const starred = !detail.starred;
                  if (onStar(detail.id, starred)) setNotice(starred ? `已收藏「${detail.word}」。` : `已取消收藏「${detail.word}」。`);
                  else setNotice('收藏未儲存，請確認儲存狀態。');
                }}
              >{detail.starred ? '★' : '☆'}</button>
              <button type="button" className="lexicon-detail-tool" data-lexicon-detail-speak aria-label={`朗讀 ${detail.word}`} onClick={() => { if (!speakWord(detail)) setNotice('此裝置暫不支援語音朗讀。'); }}>語</button>
              <button type="button" className="lexicon-detail-tool" data-lexicon-detail-prev aria-label="前一詞" disabled={boundedIndex === null || boundedIndex <= 0} onClick={() => step(-1)}>◀</button>
              <button type="button" className="lexicon-detail-tool" data-lexicon-detail-next aria-label="下一詞" disabled={boundedIndex === null || boundedIndex >= words.length - 1} onClick={() => step(1)}>▶</button>
            </div>
            {notice && <p className="lexicon-detail-notice" role="status">{notice}</p>}
            <p className="lexicon-detail-hint">詳情只供閱讀：不會記錄成績，也不會把單字標成已掌握。</p>
          </div>
        </MobileShellOverlay>
      )}
    </section>
  );
}
