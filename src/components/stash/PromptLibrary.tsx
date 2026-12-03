import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { AppIcon } from '@/components/icons/AppIcon';
import { useDailyLogLeaveGuard } from '@/components/journal/useDailyLogLeaveGuard';
import { useToastStore } from '@/store/useToastStore';
import {
  INSPIRATION_STORAGE_KEY,
  INSPIRATION_UPDATED_EVENT,
  PROMPT_CATEGORIES,
  createInspirationItem,
  deleteInspirationItem,
  loadInspirationItems,
  resolvePromptCategory,
  saveInspirationItems,
  togglePinInspirationItem,
  updateInspirationItem,
  type InspirationItem,
  type PromptCategory,
} from '@/utils/inspirationStorage';
import { renderPromptMarkdown } from '@/utils/markdown';
import './PromptLibrary.css';
import { PromptMarkdownEditor } from './PromptMarkdownEditor';

export interface PromptLibraryHandle {
  requestLeave: (leave: () => void) => void;
}

type PromptDraft = {
  content: string;
  promptCategory: PromptCategory;
};

const EMPTY_DRAFT: PromptDraft = {
  content: '', promptCategory: 'other',
};

const markdownSummary = (value: string) => value
  .replace(/```[\s\S]*?```/g, (block) => block.replace(/^```[^\n]*\n?|```$/g, ''))
  .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/^\s{0,3}(#{1,6}|>|[-+*]|\d+[.)])\s+/gm, '')
  .replace(/(`{1,2}|\*{1,2}|_{1,2}|~~)/g, '')
  .replace(/\s+/g, ' ')
  .trim();

const compactTitle = (value: string) => Array.from(markdownSummary(value)).slice(0, 72).join('').trim();

function derivePromptTitle(markdown: string) {
  const lines = markdown.split(/\r?\n/);
  let fence: '`' | '~' | null = null;
  let setextCandidate = '';
  const body: string[] = [];

  for (const line of lines) {
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0] as '`' | '~';
      if (!fence) fence = marker;
      else if (fence === marker) fence = null;
      setextCandidate = '';
      continue;
    }
    if (fence) continue;
    const heading = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const title = compactTitle(heading[1]);
      if (title) return title;
    }
    if (/^\s{0,3}(?:=+|-+)\s*$/.test(line) && setextCandidate) {
      const title = compactTitle(setextCandidate);
      if (title) return title;
    }
    setextCandidate = line.trim() ? line : '';
  }

  fence = null;
  let collecting = false;
  for (const line of lines) {
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0] as '`' | '~';
      if (!fence) fence = marker;
      else if (fence === marker) fence = null;
      continue;
    }
    if (fence) continue;
    if (!line.trim()) {
      if (collecting) break;
      continue;
    }
    if (/^\s{0,3}#{1,6}\s+/.test(line)) continue;
    collecting = true;
    body.push(line);
  }
  return compactTitle(body.join(' ')) || '未命名 Prompt';
}

function detailBlockText(element: Element) {
  const probe = element.cloneNode(true) as HTMLElement;
  probe.querySelectorAll('br').forEach((lineBreak) => lineBreak.replaceWith(' '));
  return (probe.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function renderPromptDetailMarkdown(item: InspirationItem) {
  const html = renderPromptMarkdown(item.content);
  if (derivePromptTitle(item.content) !== item.title || typeof document === 'undefined') return html;

  const template = document.createElement('template');
  template.innerHTML = html;
  const blocks = [...template.content.children];
  const duplicate = blocks.find((element) => {
    const text = detailBlockText(element);
    if (!text) return false;
    if (element.matches('h1, h2, h3, h4, h5, h6')) return compactTitle(text) === item.title;
    // A paragraph only duplicates the header when its entire, untruncated text is
    // the title. Comparing truncated text would erase a one-paragraph prompt.
    return element.matches('p') && text === item.title;
  });
  const keepsContent = blocks.some((element) => element !== duplicate && detailBlockText(element));
  if (duplicate && keepsContent) duplicate.remove();
  return template.innerHTML;
}

function FavoriteIcon({ filled }: { filled: boolean }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.75 5.57 6.15.9-4.45 4.33 1.05 6.12L12 17.03l-5.5 2.89 1.05-6.12L3.1 9.47l6.15-.9L12 3Z" fill={filled ? 'currentColor' : 'none'} /></svg>;
}

const draftFromItem = (item: InspirationItem): PromptDraft => ({
  content: item.content,
  promptCategory: resolvePromptCategory(item.promptCategory),
});

function normalizedDraft(draft: PromptDraft) {
  return JSON.stringify({
    ...draft,
    promptCategory: resolvePromptCategory(draft.promptCategory),
  });
}

function PromptEditor({ item, onSaved, onRequestClose, onClosed, onDirtyChange }: {
  item: InspirationItem | null;
  onSaved: (item: InspirationItem) => void;
  onRequestClose: (close: () => void) => void;
  onClosed: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const initial = useMemo(() => item ? draftFromItem(item) : EMPTY_DRAFT, [item]);
  const [draft, setDraft] = useState<PromptDraft>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({ content: '' });
  const [snap, setSnap] = useState<'expanded' | 'peek'>('expanded');
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLFormElement>(null);
  const animationRef = useRef<ReturnType<typeof animate> | null>(null);
  const hiddenRef = useRef(900);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const committedRef = useRef(false);
  const suppressHandleClickRef = useRef(false);
  const gestureRef = useRef<{
    id: number;
    startY: number;
    origin: number;
    lastY: number;
    lastTime: number;
    velocity: number;
    moved: boolean;
  } | null>(null);
  const reducedMotion = useReducedMotion();
  const y = useMotionValue(typeof window === 'undefined' ? 900 : window.innerHeight);
  const scrimOpacity = useTransform(y, (value) => Math.max(0, Math.min(1, 1 - value / Math.max(1, hiddenRef.current))));
  const callbacksRef = useRef({ onSaved, onRequestClose, onClosed, onDirtyChange });

  useLayoutEffect(() => {
    callbacksRef.current = { onSaved, onRequestClose, onClosed, onDirtyChange };
  }, [onClosed, onDirtyChange, onRequestClose, onSaved]);

  const peekOffset = useCallback(() => Math.min(230, Math.round((sheetRef.current?.offsetHeight ?? 680) * .34)), []);
  const settle = useCallback((target: number, velocity = 0, onComplete?: () => void) => {
    animationRef.current?.stop();
    if (target !== hiddenRef.current) setSnap(target > 70 ? 'peek' : 'expanded');
    if (reducedMotion) {
      y.set(target);
      onComplete?.();
      return;
    }
    animationRef.current = animate(y, target, {
      type: 'spring', stiffness: 390, damping: 38, mass: 1, velocity,
      restDelta: .55, restSpeed: 7, onComplete,
    });
  }, [reducedMotion, y]);

  const finishClose = useCallback((done: () => void, velocity = 0) => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    settle(hiddenRef.current, Math.max(0, velocity), done);
  }, [settle]);

  const closeWithoutSaving = useCallback((velocity = 0) => {
    if (closingRef.current) return;
    settle(0);
    callbacksRef.current.onRequestClose(() => finishClose(() => callbacksRef.current.onClosed(), velocity));
  }, [finishClose, settle]);

  const changeDraft = (patch: Partial<PromptDraft>) => {
    const next = { ...draft, ...patch };
    callbacksRef.current.onDirtyChange?.(normalizedDraft(next) !== normalizedDraft(initial));
    setDraft(next);
    if ('content' in patch) setFieldErrors((current) => ({ ...current, content: '' }));
  };

  useLayoutEffect(() => {
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    const measure = () => {
      hiddenRef.current = (sheetRef.current?.offsetHeight ?? window.innerHeight) + 42;
    };
    measure();
    y.set(hiddenRef.current);
    const resizeObserver = new ResizeObserver(measure);
    if (sheetRef.current) resizeObserver.observe(sheetRef.current);
    const frame = requestAnimationFrame(() => settle(0, 0, () => contentRef.current?.focus({ preventScroll: true })));
    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      animationRef.current?.stop();
    };
  }, [settle, y]);

  useEffect(() => {
    callbacksRef.current.onDirtyChange?.(normalizedDraft(draft) !== normalizedDraft(initial));
  }, [draft, initial]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        closeWithoutSaving();
        return;
      }
      if (event.key !== 'Tab' || !sheetRef.current) return;
      const focusable = [...sheetRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter((node) => node.tabIndex >= 0 && node.getClientRects().length > 0);
      if (!focusable.length) return;
      // Safari's default Tab policy skips buttons; traverse the modal explicitly.
      const index = focusable.indexOf(document.activeElement as HTMLElement);
      const next = event.shiftKey
        ? (index <= 0 ? focusable.length - 1 : index - 1)
        : (index + 1) % focusable.length;
      event.preventDefault();
      focusable[next].focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (!committedRef.current) previousFocusRef.current?.focus?.({ preventScroll: true });
    };
  }, [closeWithoutSaving]);

  const save = () => {
    if (saving || closing) return;
    const nextErrors = {
      content: draft.content.trim() ? '' : '請填寫 Markdown 原文',
    };
    setFieldErrors(nextErrors);
    if (nextErrors.content) {
      settle(0);
      const target = contentRef.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
      return;
    }
    setSaving(true);
    setError('');
    try {
      const items = loadInspirationItems();
      const patch = {
        type: 'prompt' as const,
        title: item ? item.title : derivePromptTitle(draft.content),
        // Canonical Prompt content is intentionally not trimmed.
        content: draft.content,
        tags: item ? item.tags : [],
        pinned: item ? item.pinned : false,
        promptCategory: draft.promptCategory,
        source: item?.source,
      };
      let saved: InspirationItem;
      let next: InspirationItem[];
      if (item) {
        next = updateInspirationItem(items, item.id, patch);
        saved = next.find((entry) => entry.id === item.id)!;
      } else {
        saved = createInspirationItem(patch);
        next = [saved, ...items];
      }
      saveInspirationItems(next);
      callbacksRef.current.onDirtyChange?.(false);
      committedRef.current = true;
      finishClose(() => callbacksRef.current.onSaved(saved));
    } catch {
      setError('儲存失敗。草稿仍保留在編輯器中。');
      setSaving(false);
    }
  };

  const finishDrag = (event: ReactPointerEvent<HTMLButtonElement>, cancelled = false) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    gestureRef.current = null;
    suppressHandleClickRef.current = gesture.moved;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!gesture.moved || cancelled) {
      settle(cancelled ? 0 : y.get());
      return;
    }
    const velocity = performance.now() - gesture.lastTime > 100 ? 0 : gesture.velocity;
    const projected = y.get() + velocity * .13;
    if (projected > hiddenRef.current * .72) {
      closeWithoutSaving(velocity);
      return;
    }
    settle(projected > peekOffset() * .53 ? peekOffset() : 0, velocity);
  };

  return <div className="prompt-modal-backdrop" role="presentation" data-closing={closing || undefined}>
    <motion.div className="prompt-modal-scrim" style={{ opacity: scrimOpacity }} onMouseDown={(event) => event.target === event.currentTarget && closeWithoutSaving()} />
    <motion.section ref={sheetRef} style={{ y }} className="prompt-editor" role="dialog" aria-modal="true" aria-labelledby="prompt-editor-title" data-snap={snap} data-closing={closing || undefined}>
      <header>
        <button type="button" className="prompt-drag-handle" aria-label="拖動調整 Prompt 編輯器高度；按 Enter 切換大小" aria-expanded={snap === 'expanded'} disabled={closing}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0 || closing) return;
            animationRef.current?.stop();
            suppressHandleClickRef.current = false;
            event.currentTarget.setPointerCapture(event.pointerId);
            gestureRef.current = { id: event.pointerId, startY: event.clientY, origin: y.get(), lastY: event.clientY, lastTime: performance.now(), velocity: 0, moved: false };
          }}
          onPointerMove={(event) => {
            const gesture = gestureRef.current;
            if (!gesture || gesture.id !== event.pointerId) return;
            const now = performance.now();
            const dy = event.clientY - gesture.startY;
            if (!gesture.moved && Math.abs(dy) > 5) gesture.moved = true;
            let next = gesture.origin + dy;
            if (next < 0) next *= .2;
            if (next > hiddenRef.current) next = hiddenRef.current + (next - hiddenRef.current) * .18;
            y.set(next);
            gesture.velocity = (event.clientY - gesture.lastY) / Math.max(1, now - gesture.lastTime) * 1000;
            gesture.lastY = event.clientY;
            gesture.lastTime = now;
          }}
          onPointerUp={(event) => finishDrag(event)} onPointerCancel={(event) => finishDrag(event, true)}
          onLostPointerCapture={(event) => { if (gestureRef.current) finishDrag(event, true); }}
          onClick={() => {
            if (suppressHandleClickRef.current) { suppressHandleClickRef.current = false; return; }
            settle(snap === 'expanded' ? peekOffset() : 0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') { event.preventDefault(); settle(peekOffset()); }
            if (event.key === 'ArrowUp') { event.preventDefault(); settle(0); }
          }}><span /></button>
        <div className="prompt-editor-title-row"><div><span>RUNE STASH</span><h2 id="prompt-editor-title">{item ? '編輯 Prompt' : '新增 Prompt'}</h2></div>
        <button type="button" onClick={() => closeWithoutSaving()} aria-label="關閉 Prompt 編輯器" disabled={closing}>×</button></div>
      </header>
      <form ref={bodyRef} id="prompt-editor-form" className="prompt-editor-body" noValidate onSubmit={(event) => { event.preventDefault(); save(); }}>
        <fieldset><legend>主分類</legend><div className="prompt-category-picker">{PROMPT_CATEGORIES.map((category) => <button key={category.value} type="button" aria-pressed={draft.promptCategory === category.value} onClick={() => changeDraft({ promptCategory: category.value })}>{draft.promptCategory === category.value && <motion.span className="prompt-category-selection" layoutId="prompt-editor-category-selection" transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 430, damping: 34 }} />}<span>{category.label}</span></button>)}</div></fieldset>
        <PromptMarkdownEditor value={draft.content} onChange={(content) => changeDraft({ content })} contentRef={contentRef} error={fieldErrors.content} />
        {error && <p className="prompt-error" role="alert">{error}</p>}
      </form>
      <footer>
        <button type="button" onClick={() => closeWithoutSaving()} disabled={closing}>取消</button>
        <button type="submit" form="prompt-editor-form" className="is-primary" disabled={saving || closing} aria-busy={saving}>{saving ? '儲存中…' : '儲存'}</button>
      </footer>
    </motion.section>
  </div>;
}

export const PromptLibrary = forwardRef<PromptLibraryHandle>(function PromptLibrary(_props, ref) {
  const reducedMotion = useReducedMotion();
  const [items, setItems] = useState(() => loadInspirationItems());
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<PromptCategory | 'all'>('all');
  const [editing, setEditing] = useState<InspirationItem | null | undefined>(undefined);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const [copyingId, setCopyingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [moreId, setMoreId] = useState<string | null>(null);
  const [filtersOverflow, setFiltersOverflow] = useState(false);
  const [filtersAtEnd, setFiltersAtEnd] = useState(false);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const filtersRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const moreButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const copyResetRef = useRef<number | null>(null);
  const showToast = useToastStore((state) => state.showToast);

  const reload = useCallback(() => setItems(loadInspirationItems()), []);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => { if (event.key === INSPIRATION_STORAGE_KEY) reload(); };
    window.addEventListener('storage', onStorage);
    window.addEventListener(INSPIRATION_UPDATED_EVENT, reload);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(INSPIRATION_UPDATED_EVENT, reload);
    };
  }, [reload]);

  useEffect(() => { dirtyRef.current = dirty; }, [dirty]);

  useEffect(() => () => {
    if (copyResetRef.current !== null) window.clearTimeout(copyResetRef.current);
  }, []);

  useLayoutEffect(() => {
    const node = filtersRef.current;
    if (!node) return;
    const update = () => {
      setFiltersOverflow(node.scrollWidth > node.clientWidth + 2);
      setFiltersAtEnd(node.scrollLeft + node.clientWidth >= node.scrollWidth - 2);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    node.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      node.removeEventListener('scroll', update);
    };
  }, []);

  useEffect(() => {
    if (!moreId) return;
    const close = (returnFocus = false) => {
      const current = moreId;
      setMoreId(null);
      if (returnFocus) requestAnimationFrame(() => moreButtonRefs.current.get(current)?.focus());
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moreId]);

  const requestLeave = useCallback((leave: () => void) => {
    if (!dirtyRef.current) { leave(); return; }
    setPendingLeave(() => leave);
  }, []);
  useImperativeHandle(ref, () => ({ requestLeave }), [requestLeave]);
  useDailyLogLeaveGuard(editing !== undefined && dirty, requestLeave);

  const promptItems = useMemo(() => items.filter((item) => item.type === 'prompt'), [items]);
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return promptItems.filter((item) => {
      const resolvedCategory = resolvePromptCategory(item.promptCategory);
      if (category !== 'all' && resolvedCategory !== category) return false;
      if (!q) return true;
      const categoryLabel = PROMPT_CATEGORIES.find((entry) => entry.value === resolvedCategory)?.label ?? '';
      return [item.title, item.content, item.source ?? '', item.tags.join(' '), categoryLabel].join(' ').toLocaleLowerCase().includes(q);
    }).sort((a, b) => Number(b.pinned) - Number(a.pinned) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }, [category, promptItems, query]);
  const detail = detailId ? promptItems.find((item) => item.id === detailId) ?? null : null;

  const persist = (next: InspirationItem[]) => {
    saveInspirationItems(next);
    setItems(next);
  };
  const toggleFavorite = (id: string) => {
    try { persist(togglePinInspirationItem(loadInspirationItems(), id)); }
    catch { showToast('收藏狀態儲存失敗'); }
  };
  const copyRaw = async (item: InspirationItem) => {
    setCopyingId(item.id);
    try {
      await navigator.clipboard.writeText(item.content);
      setCopiedId(item.id);
      if (copyResetRef.current !== null) window.clearTimeout(copyResetRef.current);
      copyResetRef.current = window.setTimeout(() => {
        setCopiedId((current) => current === item.id ? null : current);
        copyResetRef.current = null;
      }, 1400);
      showToast('已複製 Prompt 原文');
    } catch { showToast('複製失敗'); }
    finally { setCopyingId(null); }
  };
  const confirmDelete = () => {
    if (!deleteId) return;
    try {
      persist(deleteInspirationItem(loadInspirationItems(), deleteId));
      if (detailId === deleteId) setDetailId(null);
      setDeleteId(null);
      showToast('已刪除 Prompt');
    } catch { showToast('刪除失敗，原資料仍保留'); }
  };

  return <section className="prompt-library" aria-labelledby="prompt-library-title">
    <div className="prompt-library-head">
      <h2 id="prompt-library-title" className="sr-only">Prompt Library</h2>
      <p>搜尋、篩選與管理已保存的 Prompt。</p>
      {promptItems.length > 0 && <button type="button" className="prompt-add" aria-label="新增 Prompt" onClick={() => setEditing(null)}>＋ 新增</button>}
    </div>
    <label className="prompt-search"><span className="sr-only">搜尋 Prompt</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜尋標題、內容、來源或標籤" /></label>
    <div className="prompt-filters-wrap" data-scroll-end={filtersAtEnd || undefined}>
      <div ref={filtersRef} className="prompt-filters" aria-label="Prompt 篩選" tabIndex={0}>
        {([{ value: 'all', label: '全部' }, ...PROMPT_CATEGORIES] as const).map((entry) => <button key={entry.value} type="button" aria-pressed={category === entry.value} onFocus={(event) => event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })} onClick={() => setCategory(entry.value)}>{category === entry.value && <motion.span className="prompt-filter-selection" layoutId="prompt-filter-selection" />}<span>{entry.label}</span></button>)}
        <span className="prompt-filter-end" aria-hidden="true" />
      </div>
      {filtersOverflow && !filtersAtEnd && <button type="button" className="prompt-filter-scroll-cue" aria-label="向右捲動分類" onClick={() => filtersRef.current?.scrollBy({ left: Math.max(140, filtersRef.current.clientWidth * .55), behavior: reducedMotion ? 'auto' : 'smooth' })}>›</button>}
    </div>
    {!filtered.length ? <div className="prompt-empty"><h3>{query.trim() ? '找不到符合的 Prompt' : '还没有 Prompt'}</h3><p>{query.trim() ? '调整搜索内容或分类筛选。' : '建立第一条可重复使用的 Prompt。'}</p>{promptItems.length === 0 && !query.trim() && <button type="button" onClick={() => setEditing(null)}>新增 Prompt</button>}</div>
      : <div className="prompt-grid">{filtered.map((item) => <motion.article layout className="prompt-card" key={item.id} data-prompt-id={item.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 360, damping: 31 }}>
        <button type="button" className="prompt-card-main" aria-label={`開啟 Prompt：${item.title}`} onClick={() => setDetailId(item.id)}><span>{PROMPT_CATEGORIES.find((entry) => entry.value === resolvePromptCategory(item.promptCategory))?.label}</span><h3>{item.title}</h3></button>
        <div className="prompt-card-actions"><button type="button" className="prompt-favorite-button" aria-label={item.pinned ? '取消收藏' : '加入收藏'} aria-pressed={item.pinned} onClick={() => toggleFavorite(item.id)}><FavoriteIcon filled={item.pinned} /></button><button type="button" className="prompt-copy-button" aria-label="複製 Prompt 原文" data-copy-state={copiedId === item.id ? 'copied' : copyingId === item.id ? 'copying' : 'idle'} onClick={() => void copyRaw(item)} disabled={copyingId === item.id}><AppIcon name={copiedId === item.id ? 'check' : 'copy'} size={18} /></button><div ref={moreId === item.id ? menuRef : undefined} className="prompt-card-more-shell"><button ref={(node) => { if (node) moreButtonRefs.current.set(item.id, node); else moreButtonRefs.current.delete(item.id); }} type="button" className="prompt-more-button" aria-label={`更多：${item.title}`} aria-haspopup="menu" aria-expanded={moreId === item.id} onClick={() => setMoreId((current) => current === item.id ? null : item.id)}><AppIcon name="moreHorizontal" size={19} /></button>{moreId === item.id && <div className="prompt-card-menu" role="menu" aria-label={`${item.title} 操作`}><button type="button" role="menuitem" onClick={() => { setMoreId(null); setEditing(item); }}>编辑</button><button type="button" role="menuitem" className="is-danger" onClick={() => { setMoreId(null); setDeleteId(item.id); }}>删除</button></div>}</div></div>
      </motion.article>)}</div>}

    {detail && <div className="prompt-modal-backdrop"><div className="prompt-modal-scrim" /><article className="prompt-detail" role="dialog" aria-modal="true" aria-labelledby="prompt-detail-title">
      <header><div><span>{PROMPT_CATEGORIES.find((entry) => entry.value === resolvePromptCategory(detail.promptCategory))?.label}</span><h2 id="prompt-detail-title">{detail.title}</h2></div><button type="button" onClick={() => setDetailId(null)} aria-label="关闭 Prompt 详情">×</button></header>
      {detail.source && <p className="prompt-detail-source">来源：{detail.source}</p>}
      {detail.tags.length > 0 && <div className="prompt-detail-tags">{detail.tags.map((tag) => <span key={tag}>#{tag}</span>)}</div>}
      <div className="prompt-markdown" dangerouslySetInnerHTML={{ __html: renderPromptDetailMarkdown(detail) }} />
      <footer><button type="button" onClick={() => toggleFavorite(detail.id)}>{detail.pinned ? '取消收藏' : '加入收藏'}</button><button type="button" onClick={() => void copyRaw(detail)}>复制原文</button><button type="button" className="is-primary" onClick={() => { setDetailId(null); setEditing(detail); }}>编辑</button></footer>
    </article></div>}
    {editing !== undefined && <PromptEditor item={editing} onDirtyChange={(next) => { dirtyRef.current = next; setDirty(next); }} onRequestClose={requestLeave} onClosed={() => setEditing(undefined)} onSaved={(saved) => { dirtyRef.current = false; setDirty(false); reload(); setEditing(undefined); setDetailId(saved.id); showToast('Prompt 已儲存'); }} />}
    {pendingLeave && <div className="prompt-confirm-backdrop"><section className="prompt-confirm" role="alertdialog" aria-modal="true" aria-labelledby="prompt-dirty-title"><h2 id="prompt-dirty-title">尚未保存变更</h2><p>继续编辑，或舍弃这次修改。</p><div><button type="button" autoFocus onClick={() => setPendingLeave(null)}>继续编辑</button><button type="button" className="is-danger" onClick={() => { const leave = pendingLeave; dirtyRef.current = false; setDirty(false); setPendingLeave(null); leave(); }}>舍弃</button></div></section></div>}
    {deleteId && <div className="prompt-confirm-backdrop"><section className="prompt-confirm" role="alertdialog" aria-modal="true" aria-labelledby="prompt-delete-title"><h2 id="prompt-delete-title">删除 Prompt？</h2><p>这只会删除该 Prompt，不影响 Chat、Journal 或其他素材。</p><div><button type="button" autoFocus onClick={() => setDeleteId(null)}>取消</button><button type="button" className="is-danger" onClick={confirmDelete}>确认删除</button></div></section></div>}
  </section>;
});
