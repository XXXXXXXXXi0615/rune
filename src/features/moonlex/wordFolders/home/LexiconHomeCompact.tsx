import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { VocabularyEntry } from '@/features/moonlex/types';
import type { Folder, Word } from '../types';
import { FolderArtwork } from '../components/WordFolders/FolderArtwork';
import { speakWord } from '../stage1/speech';
import './LexiconHomeCompact.css';

export interface LexiconHomeCompactProps {
  folders: readonly Folder[];
  entries: readonly VocabularyEntry[];
  onStudy: (folderId: string) => void;
  onStar: (wordId: string, starred: boolean) => boolean;
  editMode: boolean;
  onToggleEdit: () => void;
  onMove: (folderId: string, delta: number) => void;
}

const motionMs = () => (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260);

/** Frozen L0.1 form: six mini folders with an in-flow reveal slot that never covers folder names. */
export function LexiconHomeCompact({ folders, entries, onStudy, onStar, editMode, onToggleEdit, onMove }: LexiconHomeCompactProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [readIndex, setReadIndex] = useState(0);
  const [notice, setNotice] = useState('');
  const [settled, setSettled] = useState(false);
  const [opened, setOpened] = useState(false);
  const busy = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const origin = useRef<HTMLButtonElement | null>(null);
  const section = useRef<HTMLElement>(null);
  const slot = useRef<HTMLDivElement>(null);

  const recent = useMemo(() => [...entries].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3), [entries]);

  const openFolder = folders.find(folder => folder.id === openId);
  const readWords = openFolder?.words ?? [];
  const readWord: Word | undefined = readWords[Math.min(readIndex, Math.max(0, readWords.length - 1))];
  const readPosition = readWords.length ? Math.min(readIndex + 1, readWords.length) : 0;
  const openIndex = openId ? folders.findIndex(folder => folder.id === openId) : -1;
  const rowEnd = openId ? Math.min(folders.length - 1, (Math.floor(Math.max(0, openIndex) / 3) + 1) * 3 - 1) : -1;

  function step(delta: number) {
    const count = openFolder?.words.length ?? 0;
    if (!count) return;
    setReadIndex(current => Math.max(0, Math.min(count - 1, current + delta)));
    setNotice('');
  }

  function jump(to: 'first' | 'last') {
    const count = openFolder?.words.length ?? 0;
    if (!count) return;
    setReadIndex(to === 'first' ? 0 : count - 1);
    setNotice('');
  }

  useEffect(() => {
    if (!openId) return;
    const node = slot.current;
    if (!node) return;
    node.style.height = '0px';
    const frame = requestAnimationFrame(() => { node.style.height = `${node.scrollHeight}px`; });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (slot.current) slot.current.style.height = 'auto';
      setOpened(true);
      setSettled(true);
      busy.current = false;
    }, motionMs() + 40);
    return () => cancelAnimationFrame(frame);
  }, [openId]);

  const close = useCallback((focus = true, force = false) => {
    if (!openId || (busy.current && !force)) return;
    window.clearTimeout(timer.current);
    const node = slot.current;
    busy.current = true;
    setOpened(false);
    setSettled(false);
    const finish = () => {
      setOpenId(null);
      busy.current = false;
      if (focus) origin.current?.focus({ preventScroll: true });
    };
    if (!node) { finish(); return; }
    node.style.height = `${node.scrollHeight}px`;
    void node.offsetHeight;
    node.style.height = '0px';
    timer.current = window.setTimeout(finish, motionMs() + 40);
  }, [openId]);

  const moved = useRef<string | null>(null);

  useEffect(() => {
    if (editMode) close(false, true);
  }, [editMode, close]);

  useEffect(() => {
    if (!editMode || !moved.current) return;
    const id = moved.current;
    moved.current = null;
    window.requestAnimationFrame(() => section.current?.querySelector<HTMLElement>(`[data-lexicon-folder="${id}"]`)?.focus({ preventScroll: true }));
  }, [editMode, folders]);

  useEffect(() => {
    if (!openId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close(true, true);
      if (origin.current) window.requestAnimationFrame(() => origin.current?.focus({ preventScroll: true }));
    };
    const onDown = (event: PointerEvent) => {
      if (!section.current?.contains(event.target as Node)) close(false, true);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown); };
  }, [openId, close]);

  useEffect(() => {
    if (!editMode) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      onToggleEdit();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editMode, onToggleEdit]);

  useEffect(() => () => { window.clearTimeout(timer.current); busy.current = false; }, []);

  function open(id: string, trigger: HTMLButtonElement) {
    if (busy.current || openId === id) return;
    window.clearTimeout(timer.current);
    origin.current = trigger;
    busy.current = true;
    setOpened(false);
    setSettled(false);
    setReadIndex(0);
    setNotice('');
    setOpenId(id);
  }

  return (
    <section ref={section} className="lxc-home" aria-labelledby="lxc-title" data-testid="lexicon-home-compact">
      <div className="lxc-sec-head">
        <h2 id="lxc-title" className="lxc-sec-title">我的詞夾</h2>
        <button type="button" className={`lxc-edit${editMode ? ' is-on' : ''}`} data-lexicon-edit-entry aria-pressed={editMode} onClick={onToggleEdit}>
          {editMode ? '完成' : '編輯排列'}
        </button>
      </div>
      {editMode && <p className="lxc-edit-note" role="status">編輯排列中：用「前移／後移」或左右方向鍵調整順序，Escape 完成。整理時不會開啟詞卡。</p>}

      <div className="lxc-grid" role="list" aria-label="六個詞夾" data-lxc-edit={editMode ? 'on' : undefined}>
        {folders.map((folder, index) => (
          <Fragment key={folder.id}>
            <div className={`lxc-item${openId === folder.id ? ' is-open' : ''}`} role="listitem">
              <button
                type="button"
                className="lxc-trigger"
                data-lexicon-folder={folder.id}
                aria-expanded={editMode ? undefined : openId === folder.id}
                aria-controls={editMode ? undefined : 'lxc-slot'}
                aria-label={editMode ? `${folder.label}，${folder.words.length} 個詞彙，第 ${index + 1} 個，共 ${folders.length} 個` : `${folder.label}，${folder.words.length} 個詞彙，開啟詞夾`}
                onClick={event => {
                  if (editMode) { moved.current = folder.id; event.currentTarget.focus({ preventScroll: true }); return; }
                  if (openId === folder.id) close(); else open(folder.id, event.currentTarget);
                }}
                onKeyDown={event => {
                  if (!editMode) return;
                  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                    event.preventDefault();
                    moved.current = folder.id;
                    onMove(folder.id, event.key === 'ArrowLeft' ? -1 : 1);
                  }
                }}
              >
                <span className="lxc-art" aria-hidden="true"><FolderArtwork compact words={folder.words} /></span>
                <span className="lxc-name">{folder.label}</span>
                <span className="lxc-count">{folder.words.length} 詞</span>
              </button>
              {editMode && <div className="lxc-moves">
                <button type="button" className="lxc-move" data-lxc-move="prev" aria-label={`${folder.label} 往前移`} disabled={index === 0} onClick={() => { moved.current = folder.id; onMove(folder.id, -1); }}>◀</button>
                <button type="button" className="lxc-move" data-lxc-move="next" aria-label={`${folder.label} 往後移`} disabled={index === folders.length - 1} onClick={() => { moved.current = folder.id; onMove(folder.id, 1); }}>▶</button>
              </div>}
            </div>
            {openId && index === rowEnd && (
              <div
                id="lxc-slot"
                ref={slot}
                className={`lxc-slot${opened ? ' is-open' : ''}${settled ? ' is-settled' : ''}`}
                role="region"
                aria-label={`${openFolder?.label ?? ''}詞夾卡片`}
              >
                <div className="lxc-inner" style={{ '--lxc-motion': `${motionMs()}ms` } as CSSProperties}>
                  <div
                    className={`lxc-card${readWord ? ' lxc-read' : ''}`}
                    tabIndex={readWord ? 0 : undefined}
                    aria-roledescription={readWord ? '單詞閱讀卡' : undefined}
                    onKeyDown={event => {
                      if (!readWord || editMode) return;
                      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); step(event.key === 'ArrowLeft' ? -1 : 1); }
                      else if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); jump(event.key === 'Home' ? 'first' : 'last'); }
                    }}
                  >
                    {readWord ? (
                      <>
                        <div className="lxc-read-head">
                          <span className="lxc-kicker">{openFolder?.label} · 閱讀</span>
                          <span className="lxc-progress" role="progressbar" aria-label="閱讀進度" aria-valuemin={1} aria-valuemax={readWords.length} aria-valuenow={readPosition}>{readPosition} / {readWords.length}</span>
                        </div>
                        <strong>{readWord.word}</strong>
                        {(readWord.phonetic || readWord.reading) && <span className="lxc-reading">{readWord.phonetic || readWord.reading}</span>}
                        <span className="lxc-meaning">{readWord.meaning}</span>
                        {readWord.example && <blockquote className="lxc-example">{readWord.example}{readWord.exampleZh && <p>{readWord.exampleZh}</p>}</blockquote>}
                        <div className="lxc-read-tools">
                          <button
                            type="button"
                            className="lxc-tool"
                            data-lxc-star
                            aria-pressed={readWord.starred}
                            aria-label={readWord.starred ? `取消收藏 ${readWord.word}` : `收藏 ${readWord.word}`}
                            onClick={() => {
                              const starred = !readWord.starred;
                              if (onStar(readWord.id, starred)) setNotice(starred ? `已收藏「${readWord.word}」。` : `已取消收藏「${readWord.word}」。`);
                              else setNotice('收藏未儲存，請確認儲存狀態。');
                            }}
                          >{readWord.starred ? '★' : '☆'}</button>
                          <button type="button" className="lxc-tool" data-lxc-speak aria-label={`朗讀 ${readWord.word}`} onClick={() => { if (!speakWord(readWord)) setNotice('此裝置暫不支援語音朗讀。'); }}>語</button>
                          <button type="button" className="lxc-tool" data-lxc-prev aria-label="上一張" disabled={readPosition <= 1} onClick={() => step(-1)}>◀</button>
                          <button type="button" className="lxc-tool" data-lxc-next aria-label="下一張" disabled={readPosition >= readWords.length} onClick={() => step(1)}>▶</button>
                        </div>
                        <button type="button" className="lxc-cta" onClick={() => openFolder && onStudy(openFolder.id)}>開始複習「{openFolder?.label}」</button>
                        {notice && <p className="lxc-notice" role="status">{notice}</p>}
                      </>
                    ) : (
                      <p className="lxc-empty">「{openFolder?.label}」目前沒有詞彙。收下一個詞後，這裡就會出現第一張卡。</p>
                    )}
                    <button type="button" className="lxc-close" aria-label="收回詞卡" onClick={() => close()}>×</button>
                  </div>
                </div>
              </div>
            )}
          </Fragment>
        ))}
      </div>

      <section className="lxc-recent" aria-label="最近收錄">
        <div className="lxc-recent-head"><h2>最近收錄</h2><small>依更新時間</small></div>
        {recent.length ? recent.map(entry => (
          <div className="lxc-recent-row" key={entry.id}>
            <b>{entry.term}</b><span>{entry.meanings[0]}</span><i>{entry.language.toUpperCase()}</i>
          </div>
        )) : <p className="lxc-empty-recent">還沒有收錄任何詞彙。</p>}
      </section>
    </section>
  );
}