import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AvatarImage } from '@/components/ui/AvatarImage';
import { BoardEditor } from '@/components/home/HomeCompanionBoard';
import { MobileShellOverlay } from '@/components/layout/MobileShellOverlay';
import { useCompanionBoardStore, type BoardItem, type BoardItemType } from '@/store/useCompanionBoardStore';
import { CURRENT_USER_MOMENT_AUTHOR_ID } from '@/features/moments/domain';
import { relativeTime } from '@/utils/relativeTime';
import { useMomentAuthor } from './useMomentAuthor';

const summary = (item: BoardItem) => `${item.imageUrl ? '▧ ' : ''}${(item.note || item.title).trim() || '圖片留言'}`;
function MemoHistory({ items, onOpen, onClose }: { items: BoardItem[]; onOpen: (item: BoardItem, trigger: HTMLElement) => void; onClose: () => void }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => { ref.current?.querySelector<HTMLButtonElement>('button')?.focus(); }, []);
  return <MobileShellOverlay variant="dialog" onClose={onClose} className="memo-history-overlay">
    <section className="memo-history" ref={ref} role="dialog" aria-modal="true" aria-labelledby="memo-history-title" onKeyDown={event => {
      if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
      if (event.key === 'Tab') {
        const nodes = [...ref.current!.querySelectorAll<HTMLButtonElement>('button')];
        const index = nodes.indexOf(document.activeElement as HTMLButtonElement);
        if (event.shiftKey && index <= 0) { event.preventDefault(); nodes.at(-1)?.focus(); }
        else if (!event.shiftKey && index === nodes.length - 1) { event.preventDefault(); nodes[0]?.focus(); }
      }
    }}>
      <header><h2 id="memo-history-title">全部留言</h2><button type="button" onClick={onClose} aria-label="關閉全部留言">×</button></header>
      <div className="memo-history-body">
        {!items.length && <p>還沒有留言。</p>}
        {items.map(item => <article key={item.id} data-board-item-id={item.id}>
          <button type="button" data-memo-history-id={item.id} onClick={event => onOpen(item, event.currentTarget)}><strong>{item.title || '未命名留言'}</strong><span>{summary(item)}</span><small>{new Date(item.createdAt).toLocaleDateString()} · 編輯留言</small></button>
        </article>)}
      </div>
    </section>
  </MobileShellOverlay>;
}

export function CoverMemoStream() {
  const items = useCompanionBoardStore(state => state.boardItems);
  const identity = useMomentAuthor(CURRENT_USER_MOMENT_AUTHOR_ID);
  const entries = useMemo(() => items.slice(0, 12), [items]);
  const rail = useRef<HTMLDivElement>(null);
  const cards = useRef(new Map<string, HTMLButtonElement>());
  const [flippedId, setFlippedId] = useState<string>();
  const [history, setHistory] = useState(false);
  const [editor, setEditor] = useState<{ type: BoardItemType; item?: BoardItem; fromHistory?: boolean }>();
  const trigger = useRef<HTMLElement | null>(null);
  const historyTrigger = useRef<HTMLElement | null>(null);
  const restoreRaf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(restoreRaf.current), []);
  useEffect(() => {
    if (!editor) return;
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const nodes = [...document.querySelectorAll<HTMLElement>('.companion-board-editor button:not([disabled]), .companion-board-editor input:not([type="file"]), .companion-board-editor textarea')];
      if (!nodes.length) return;
      const index = nodes.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && index <= 0) { event.preventDefault(); nodes.at(-1)?.focus(); }
      else if (!event.shiftKey && index === nodes.length - 1) { event.preventDefault(); nodes[0].focus(); }
    };
    window.addEventListener('keydown', trap);
    return () => window.removeEventListener('keydown', trap);
  }, [editor]);
  const restore = useCallback((target?: HTMLElement | null, id?: string) => {
    cancelAnimationFrame(restoreRaf.current);
    restoreRaf.current = requestAnimationFrame(() => {
      const node = target?.isConnected ? target : id ? document.querySelector<HTMLElement>(`[data-memo-history-id="${CSS.escape(id)}"]`) : null;
      node?.focus();
    });
  }, []);
  const closeEditor = useCallback(() => {
    const previous = editor;
    setEditor(undefined);
    if (previous?.fromHistory) { setHistory(true); restore(null, previous.item?.id); }
    else restore(trigger.current);
  }, [editor, restore]);
  const open = (item: BoardItem, target: HTMLElement, fromHistory = false) => {
    trigger.current = target; if (fromHistory) setHistory(false);
    setEditor({ type: item.type, item, fromHistory });
  };
  const focusCard = (index: number) => {
    const target = entries[(index + entries.length) % entries.length];
    const node = target ? cards.current.get(target.id) : undefined;
    node?.focus(); node?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  };
  return <div className="cover-memo" data-testid="cover-memo" data-mode="guestbook">
    <div className="cover-memo-actions is-text">
      <button type="button" data-testid="moments-board-add" aria-label="寫封面留言" title="在封面上寫一則留言，不是發動態" onClick={event => { trigger.current = event.currentTarget; setEditor({ type: 'mixed' }); }}>寫封面留言</button>
      <button type="button" data-testid="moments-board-history" aria-label="查看封面留言" title="查看全部封面留言" onClick={event => { historyTrigger.current = event.currentTarget; setHistory(true); }}>{entries.length > 0 ? `封面留言 ${entries.length}` : '查看封面留言'}</button>
    </div>
    {entries.length > 0 && <div className="cover-memo-area" ref={rail} role="list" aria-label="封面留言">
      {entries.map((item, index) => {
        const flipped = flippedId === item.id;
        const fullText = [item.title, item.note].map(value => value.trim()).filter(Boolean).join('\n') || '圖片留言';
        return <article className={`guestbook-card${flipped ? ' is-flipped' : ''}`} role="listitem" key={item.id} data-memo-id={item.id}>
          <button
            ref={node => { if (node) cards.current.set(item.id, node); else cards.current.delete(item.id); }}
            type="button"
            className="guestbook-card-toggle"
            aria-label={`${flipped ? '返回留言摘要' : '查看完整留言'}：${item.title || fullText}`}
            aria-pressed={flipped}
            onClick={() => setFlippedId(flipped ? undefined : item.id)}
            onKeyDown={event => {
              if (event.key === 'Escape' && flipped) { event.preventDefault(); setFlippedId(undefined); }
              if (event.key === 'ArrowRight') { event.preventDefault(); focusCard(index + 1); }
              if (event.key === 'ArrowLeft') { event.preventDefault(); focusCard(index - 1); }
              if (event.key === 'Home') { event.preventDefault(); focusCard(0); }
              if (event.key === 'End') { event.preventDefault(); focusCard(entries.length - 1); }
            }}
          >
            <span className="guestbook-card-inner">
              <span className="guestbook-card-face guestbook-card-front">
                <span className="guestbook-card-author">
                  <AvatarImage avatarConfig={identity.avatarImage} fallbackStyle="initial" fallbackInitial={identity.initial} initial={identity.initial} color={identity.color} size={34} label="" frameFor="user" />
                  <strong>{identity.displayName}</strong>
                </span>
                <span className="guestbook-card-summary">{fullText}</span>
                <time dateTime={new Date(item.createdAt).toISOString()}>{relativeTime(item.createdAt)}</time>
              </span>
              <span className="guestbook-card-face guestbook-card-back">
                <strong>{identity.displayName}</strong>
                <span className="guestbook-card-full">{fullText}</span>
                <time dateTime={new Date(item.updatedAt || item.createdAt).toISOString()}>{new Date(item.updatedAt || item.createdAt).toLocaleString()}</time>
              </span>
            </span>
          </button>
          {flipped && <button type="button" className="guestbook-card-edit" onClick={event => open(item, event.currentTarget)} aria-label={`編輯留言：${item.title || fullText}`}>編輯</button>}
        </article>;
      })}
    </div>}
    {history && <MemoHistory items={items} onOpen={(item, target) => open(item, target, true)} onClose={() => { setHistory(false); restore(historyTrigger.current); }} />}
    {editor && <BoardEditor key={editor.item?.id || 'new'} type={editor.type} item={editor.item} onClose={closeEditor} />}
  </div>;
}
