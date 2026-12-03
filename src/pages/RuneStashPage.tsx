import { useUsageStore } from '@/store/useUsageStore';
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AppIcon } from '@/components/icons/AppIcon';
import { SettingsAccordionGroup } from '@/components/settings/SettingsAccordion';
import { Icon } from '@/components/ui/Icon';
import { RuneInlineDelete } from '@/components/ui/rune';
import { ColorLab } from '@/components/stash/ColorLab';
import { ColorCollectionDetail, ColorCollectionEditor, ColorCollectionImportDialog, ColorCollectionPreview } from '@/components/stash/ColorCollectionBoard';
import { useToastStore } from '@/store/useToastStore';
import { createChatThemeDraftSeed, type StashChatThemeNavigationState } from '@/features/stash/chatThemeDraftBridge';
import {
  mixHexColors,
  suggestStashType,
  useRuneStashStore,
  type RuneStashDraft,
  type RuneStashColorCollectionItem,
  type RuneStashItem,
  type RuneStashPaletteItem,
  type StashItemType,
} from '@/features/stash/useRuneStashStore';
import { CursorStudio } from '@/components/stash/CursorStudio';
import { AvatarFrameStudio } from '@/components/stash/AvatarFrameStudio';
import { CursorLibrary } from '@/components/stash/CursorLibrary';
import { PromptLibrary, type PromptLibraryHandle } from '@/components/stash/PromptLibrary';
import { ChatThemeStudio } from '@/components/chat/ChatThemeStudio';
import { readStashChatThemeNavigationState, type ChatThemeDraftSeed } from '@/features/stash/chatThemeDraftBridge';
import { STASH_TOOLS_GROUP_KEY } from '@/features/settings/settingsRegistry';
import './RuneStashPage.css';

type StashPrimaryFilter = 'kaomoji' | 'cursor' | 'prompt' | 'theme';
type StashView = StashPrimaryFilter | 'color';
type KaomojiFilter = 'all' | 'favorites';
// Accept old history entries, including the former workshop landing view.
export function readStashCategory(state: unknown, search: string): StashView | null {
  const value = (state as { stashHubView?: { section: 'library' | 'workshop'; category: StashView | null } } | null)?.stashHubView;
  if (value && (value.section === 'library' || value.section === 'workshop') &&
      (value.category === null || ['kaomoji', 'cursor', 'prompt', 'theme', 'color'].includes(value.category))) {
    return value.section === 'library' ? value.category : null;
  }
  if (new URLSearchParams(search).get('studio') === 'chat') return 'theme';
  if ((state as { stashContext?: { filter?: string } } | null)?.stashContext?.filter === 'color') return 'color';
  return null;
}

function withoutStudio(search: string) {
  const params = new URLSearchParams(search);
  if (!params.has('studio')) return search;
  params.delete('studio');
  return params.toString();
}

const TABS: { id: StashPrimaryFilter; label: string }[] = [
  { id: 'kaomoji', label: '顏文字' },
  { id: 'cursor', label: '指針' },
  { id: 'prompt', label: 'Prompt' },
  { id: 'theme', label: '聊天外觀' },
];
const HUB_CATEGORIES = TABS.filter(tab => tab.id === 'kaomoji' || tab.id === 'prompt');
const KAOMOJI_GROUPS = [{id:'Happy',label:'開心'},{id:'Cry',label:'哭泣'},{id:'Sad',label:'難過'},{id:'Angry',label:'生氣'},{id:'Embarrassed',label:'害羞'},{id:'Love',label:'喜愛'},{id:'Confused',label:'困惑'},{id:'Shock',label:'震驚'}];
const TYPES: { id: StashItemType; label: string }[] = [
  { id: 'color', label: '顏色' }, { id: 'kaomoji', label: '顏文字' }, { id: 'symbol', label: '特殊符號' },
  { id: 'text', label: '短文字' }, { id: 'palette', label: '已存配色' },
];

const isHex = (value: string) => /^#[0-9A-F]{6}$/i.test(value.trim());
const tagsFromInput = (value: string) => value.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean);

async function copyText(value: string) {
  await navigator.clipboard.writeText(value);
}

function ItemActions({ item, onEdit, onDelete, onAddToPalette, onMix, onDesignBubble, onDesignTheme }: {
  item: RuneStashItem;
  onEdit: () => void;
  onDelete: () => void;
  onAddToPalette?: () => void;
  onMix?: () => void;
  onDesignBubble?: () => void;
  onDesignTheme?: () => void;
}) {
  const toggleFavorite = useRuneStashStore((state) => state.toggleFavorite);
  const [open, setOpen] = useState(false);
  return <div className={`stash-item-actions${open ? ' is-open' : ''}`} onClick={(event) => event.stopPropagation()} data-pet-safe-region="stash-actions">
    <button type="button" className="stash-overflow-trigger" onClick={() => setOpen(true)} aria-label="更多操作" aria-haspopup="menu" aria-expanded={open}>•••</button>
    {open && <div className="stash-action-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <div className="stash-action-menu" role="menu" aria-label={(item.title || item.value) + ' 操作'} data-pet-safe-region="stash-context-menu">
        <div className="stash-action-menu-head"><strong>{item.title || item.value}</strong><button type="button" onClick={() => setOpen(false)} aria-label="關閉操作選單">×</button></div>
        <button type="button" role="menuitem" onClick={() => { toggleFavorite(item.id); setOpen(false); }}>{item.favorite ? '取消收藏' : '加入收藏'}</button>
        <button type="button" role="menuitem" onClick={() => { onEdit(); setOpen(false); }}>編輯</button>
        {onAddToPalette && <button type="button" role="menuitem" onClick={() => { onAddToPalette(); setOpen(false); }}>加入已存配色</button>}
        {onMix && <button type="button" role="menuitem" onClick={() => { onMix(); setOpen(false); }}>加入混色器</button>}
        {onDesignBubble && <button type="button" role="menuitem" onClick={() => { onDesignBubble(); setOpen(false); }}>設計聊天氣泡</button>}
        {onDesignTheme && <button type="button" role="menuitem" onClick={() => { onDesignTheme(); setOpen(false); }}>設計聊天主題</button>}
        <RuneInlineDelete label="刪除" confirmLabel="確認" triggerRole="menuitem" onConfirm={() => { onDelete(); setOpen(false); }} />
      </div>
    </div>}
  </div>;
}

function StashDialog({ editing, initialType, colors, lockType = false, onClose }: {
  editing: RuneStashItem | null;
  initialType?: StashItemType;
  colors: RuneStashItem[];
  lockType?: boolean;
  onClose: () => void;
}) {
  const addItem = useRuneStashStore((state) => state.addItem);
  const updateItem = useRuneStashStore((state) => state.updateItem);
  const initialPaletteIds = editing?.type === 'palette' ? editing.colorIds : [];
  const [type, setType] = useState<StashItemType>(editing?.type || initialType || 'text');
  const [value, setValue] = useState(editing?.value || '');
  const [title, setTitle] = useState(editing?.title || '');
  const [tags, setTags] = useState(editing?.tags.join(', ') || '');
  const [note, setNote] = useState(editing?.note || '');
  const [colorIds, setColorIds] = useState<string[]>(initialPaletteIds);
  const [detailsOpen, setDetailsOpen] = useState(Boolean(editing?.title || editing?.tags.length || editing?.note));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useUsageStore(s => s.boundaryOperations);
  const workRef = useRef<string | null>(null);
  useEffect(() => {
    workRef.current = useUsageStore.getState().beginBoundaryOperation('stash-draft');
    return () => { if (workRef.current) useUsageStore.getState().finishBoundaryOperation(workRef.current); };
  }, []);
  const valid = type === 'palette' ? Boolean((title || value).trim() && colorIds.length) : Boolean(value.trim()) && (type !== 'color' || isHex(value));
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid || !useUsageStore.getState().allowsBoundaryAction('save', workRef.current ?? undefined)) return;
    const draft: RuneStashDraft = { type, value: type === 'palette' ? (title || value) : value, title, tags: tagsFromInput(tags), note, colorIds };
    if (editing) updateItem(editing.id, draft, true); else addItem(draft, true);
    onClose();
  };

  return <div className="stash-dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <form className="stash-dialog stash-quick-float" role="dialog" aria-modal="true" aria-labelledby="stash-dialog-title" onSubmit={submit} data-boundary-action="save" data-boundary-operation={workRef.current ?? undefined} data-pet-safe-region="stash-quick-float">
      <header><div><span className="stash-eyebrow">RUNE STASH</span><h2 id="stash-dialog-title">{editing ? '編輯素材' : '快速新增'}</h2></div><button type="button" className="stash-close" data-boundary-action="close" onClick={onClose} aria-label="關閉">×</button></header>
      <div className="stash-float-body">
        <label>{type === 'palette' ? '名稱' : type === 'color' ? 'HEX' : '內容'}
          <input ref={inputRef} value={type === 'palette' ? title : value} onChange={(event) => {
            const next = event.target.value;
            if (type === 'palette') setTitle(next); else {
              setValue(next);
              if (!editing && type === 'text') { const suggested = suggestStashType(next); setType(suggested === 'color' ? 'text' : suggested); }
            }
          }} placeholder={type === 'color' ? '#F4E9DC' : type === 'palette' ? '月光' : '保存一小段素材'} />
        </label>
        {!lockType && <label>類型<select value={type} onChange={(event) => setType(event.target.value as StashItemType)} disabled={Boolean(editing)}>{TYPES.filter((option) => option.id !== 'color' || editing?.type === 'color').map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>}
        {type === 'color' && <div className="stash-type-preview stash-type-preview--color"><input aria-label="選擇顏色" type="color" value={isHex(value) ? value : '#F4E9DC'} onChange={(event) => setValue(event.target.value.toUpperCase())} /><span style={{ background: isHex(value) ? value : '#F4E9DC' }} /><code>{isHex(value) ? value.toUpperCase() : 'HEX 預覽'}</code></div>}
        {(type === 'kaomoji' || type === 'symbol') && <output className={'stash-type-preview stash-type-preview--' + type} aria-label={type + ' preview'}>{value || (type === 'kaomoji' ? '( ˶ˆᗜˆ˵ )' : '✦')}</output>}
        {type === 'palette' && <fieldset><legend>顏色</legend><div className="stash-color-picker">{colors.map((color) => <label key={color.id}><input type="checkbox" checked={colorIds.includes(color.id)} onChange={() => setColorIds((ids) => ids.includes(color.id) ? ids.filter((id) => id !== color.id) : [...ids, color.id])} /><span style={{ background: color.value }} /><b>{color.title || color.value}</b></label>)}</div>{!colors.length && <p>先儲存至少一個顏色。</p>}</fieldset>}
        <button type="button" className="stash-more-details" onClick={() => setDetailsOpen((open) => !open)} aria-expanded={detailsOpen}>{detailsOpen ? '收起詳細資料' : '更多詳細資料'}<span aria-hidden="true">⌄</span></button>
        {detailsOpen && <div className="stash-extra-fields">
          {type !== 'palette' && <label>名稱 <small>選填</small><input value={title} onChange={(event) => setTitle(event.target.value)} /></label>}
          <label>標籤 <small>選填，逗號分隔</small><input value={tags} onChange={(event) => setTags(event.target.value)} /></label>
          <label>備註 <small>選填</small><textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} /></label>
        </div>}
        {type === 'color' && value && !isHex(value) && <p className="stash-field-error">請輸入完整 HEX，例如 #F4E9DC。</p>}
      </div>
      <footer><button type="button" data-boundary-action="close" onClick={onClose}>取消</button><button data-boundary-action="save" data-boundary-operation={workRef.current ?? undefined} type="submit" className="is-primary" disabled={!valid}>儲存</button></footer>
    </form>
  </div>;
}

function MixerDialog({ colors, seed, onClose }: { colors: RuneStashItem[]; seed?: string; onClose: () => void }) {
  const addItem = useRuneStashStore((state) => state.addItem);
  const [a, setA] = useState(seed && isHex(seed) ? seed : colors[0]?.value || '#F4E9DC');
  const [b, setB] = useState(colors[1]?.value || '#8DB8D8');
  const [ratio, setRatio] = useState(50);
  const result = mixHexColors(a, b, ratio / 100);
  return <div className="stash-dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="stash-dialog stash-mixer" role="dialog" aria-modal="true" aria-labelledby="stash-mixer-title" data-pet-safe-region="stash-mixer">
    <header><div><span className="stash-eyebrow">雙色工具</span><h2 id="stash-mixer-title">混色</h2></div><button type="button" className="stash-close" onClick={onClose} aria-label="關閉">×</button></header>
    <div className="stash-mixer-inputs"><label>顏色 A<input type="color" value={a} onChange={(e) => setA(e.target.value.toUpperCase())} /><code>{a}</code></label><label>顏色 B<input type="color" value={b} onChange={(e) => setB(e.target.value.toUpperCase())} /><code>{b}</code></label></div>
    <label>比例 · {ratio}%<input type="range" min="0" max="100" value={ratio} onChange={(e) => setRatio(Number(e.target.value))} /></label>
    <div className="stash-mix-result"><span style={{ background: result }} /><div><small>結果</small><strong>{result}</strong></div></div>
    <footer><button type="button" onClick={onClose}>取消</button><button type="button" className="is-primary" onClick={() => { addItem({ type: 'color', value: result, title: '混合色', tags: ['mixed'] }); onClose(); }}>儲存顏色</button></footer>
  </section></div>;
}

function PaletteCard({ item, colorMap, onCopy, onEdit, onDelete, onDesignTheme }: { item: RuneStashPaletteItem; colorMap: Map<string, RuneStashItem>; onCopy: (value: string, id: string) => void; onEdit: () => void; onDelete: () => void; onDesignTheme: () => void }) {
  const reorder = useRuneStashStore((state) => state.reorderPalette);
  const hexes = item.colorIds.map((id) => colorMap.get(id)?.value).filter(Boolean) as string[];
  return <article className="stash-palette-card" data-stash-id={item.id} data-pet-safe-region="stash-card">
    <div className="stash-palette-strip">{hexes.map((hex, index) => <span key={`${hex}-${index}`} style={{ background: hex }} title={hex} />)}</div>
    <h3>{item.title || item.value}</h3><p>{hexes.join(' · ') || '尚未加入顏色'}</p>
    <div className="stash-palette-buttons"><button onClick={() => onCopy(hexes.join(' '), item.id)}>複製 HEX 清單</button><button onClick={() => onCopy(hexes.map((hex, i) => `--stash-color-${i + 1}: ${hex};`).join('\n'), item.id)}>複製 CSS 變數</button></div>
    <div className="stash-palette-order">{hexes.map((hex, index) => <span key={`${hex}-move`}><button disabled={index === 0} onClick={() => reorder(item.id, index, index - 1)}>←</button><i style={{ background: hex }} /><button disabled={index === hexes.length - 1} onClick={() => reorder(item.id, index, index + 1)}>→</button></span>)}</div>
    <ItemActions item={item} onEdit={onEdit} onDelete={onDelete} onDesignTheme={onDesignTheme} />
  </article>;
}

function StashHubEntryLabel({ icon, label, subtitle }: { icon: ReactNode; label: string; subtitle?: string }) {
  return <>
    <span className="ios-row-icon" aria-hidden="true">{icon}</span>
    <span className="settings-inset-copy"><strong>{label}</strong>{subtitle && <small>{subtitle}</small>}</span>
    <span className="settings-inset-chevron" aria-hidden="true"><Icon name="chevron-right" size={17} /></span>
  </>;
}

export function SettingsStashWorkspace({ open, onToggle, scrollContainer }: {
  open: boolean;
  onToggle: (next: boolean) => void;
  scrollContainer: RefObject<HTMLDivElement | null>;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const returnedContext = (location.state as { stashContext?: StashChatThemeNavigationState['stashContext'] } | null)?.stashContext;
  const [themeOpen, setThemeOpen] = useState(() => new URLSearchParams(location.search).get('studio') === 'chat');
  const [themeSeed, setThemeSeed] = useState<ChatThemeDraftSeed | null>(() => readStashChatThemeNavigationState(location.state)?.chatThemeDraftSeed ?? null);
  const [themeMapping, setThemeMapping] = useState(() => readStashChatThemeNavigationState(location.state)?.openPaletteMapping ?? false);
  const themeTrigger = useRef<HTMLButtonElement>(null);
  const toolOpener = useRef<HTMLButtonElement | null>(null);
  const hubCategory = readStashCategory(location.state, location.search);
  const contentOpen = hubCategory !== null;
  const [leavingPrompt, setLeavingPrompt] = useState(false);
  const [pendingTransition, setPendingTransition] = useState<(() => void) | null>(null);
  const viewScroll = useRef(new Map<string, number>());
  const previousCategory = useRef<StashView | null | undefined>(undefined);
  const navigationRestoring = useRef(false);
  const contentHeading = useRef<HTMLHeadingElement>(null);
  const [cursorStudioOpen, setCursorStudioOpen] = useState(false);
  const [avatarFrameOpen, setAvatarFrameOpen] = useState(false);
  const hubIndex = useRef<HTMLDivElement>(null);
  const closeTheme = () => {
    setThemeOpen(false); setThemeSeed(null); setThemeMapping(false);
    if (new URLSearchParams(location.search).get('studio') === 'chat') {
      navigate({ pathname: location.pathname, search: withoutStudio(location.search), hash: location.hash }, {
        replace: true,
        state: { ...location.state, stashHubView: { section: 'library', category: 'theme' } },
      });
    }
    requestAnimationFrame(() => (toolOpener.current?.isConnected ? toolOpener.current : themeTrigger.current ?? contentHeading.current)?.focus({ preventScroll: true }));
  };
  const items = useRuneStashStore((state) => state.items);
  const deleteItem = useRuneStashStore((state) => state.deleteItem);
  const showToast = useToastStore((state) => state.showToast);
  const filter: StashView = hubCategory ?? 'kaomoji';
  const [kaomojiFilter, setKaomojiFilter] = useState<KaomojiFilter>('all');
  const [initialColorWorkspace] = useState<'lab' | 'library' | 'palettes'>(() => returnedContext ? (returnedContext.workspaceTab === 'palettes' ? 'palettes' : 'library') : 'lab');
  const [group, setGroup] = useState<string>('');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<RuneStashItem | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerType, setComposerType] = useState<StashItemType | undefined>();
  const [mixerSeed, setMixerSeed] = useState<string | null>(null);
  const [collectionEditor, setCollectionEditor] = useState<RuneStashColorCollectionItem | null | undefined>(undefined);
  const [openCollectionId, setOpenCollectionId] = useState<string | null>(null);
  const [collectionImportOpen, setCollectionImportOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [colorFocusSignal] = useState(0);
  const copyTimer = useRef<number | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const promptLibraryRef = useRef<PromptLibraryHandle>(null);
  const colors = useMemo(() => items.filter((item) => item.type === 'color'), [items]);
  const colorMap = useMemo(() => new Map(colors.map((color) => [color.id, color])), [colors]);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filtered = useMemo(() => items.filter((item) => {
    if (item.type !== 'kaomoji') return false;
    if (kaomojiFilter === 'favorites' && !item.favorite) return false;
    if (group && !item.tags.some((tag) => tag.toLocaleLowerCase() === group.toLocaleLowerCase())) return false;
    if (!normalizedQuery) return true;
    return [item.value, item.title, item.note, item.tags.join(' ')].join(' ').toLocaleLowerCase().includes(normalizedQuery);
  }), [group, items, kaomojiFilter, normalizedQuery]);

  useEffect(() => () => { if (copyTimer.current !== null) window.clearTimeout(copyTimer.current); }, []);
  useEffect(() => {
    const next = hubCategory;
    const previous = previousCategory.current;
    previousCategory.current = next;
    navigationRestoring.current = true;
    const frame = requestAnimationFrame(() => {
      const savedScroll = viewScroll.current.get(next ?? 'hub');
      if (scrollContainer.current && (next !== null || (previous && savedScroll !== undefined))) {
        scrollContainer.current.scrollTop = savedScroll ?? 0;
      }
      navigationRestoring.current = false;
      if (previous === undefined) return;
      if (next !== null) contentHeading.current?.focus({ preventScroll: true });
      else if (previous !== null) {
        const index = HUB_CATEGORIES.findIndex(tab => tab.id === previous);
        const row = tabRefs.current[index];
        const target = row && !row.closest('[inert]') ? row : hubIndex.current?.querySelector<HTMLButtonElement>('.settings-acc-trigger');
        if (savedScroll === undefined || target !== row) target?.scrollIntoView({ block: 'nearest' });
        target?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [hubCategory, location.key, scrollContainer]);
  useEffect(() => {
    if (!returnedContext) return;
    viewScroll.current.set('color', returnedContext.scrollY);
    navigate({ pathname: location.pathname, search: withoutStudio(location.search), hash: location.hash }, {
      replace: true,
      state: { ...location.state, stashContext: undefined, stashHubView: { section: 'library', category: 'color' } },
    });
  }, [navigate, returnedContext, location.pathname, location.search, location.hash, location.state]);
  useEffect(() => {
    const scroller = scrollContainer.current;
    const key = hubCategory ?? 'hub';
    const remember = () => { if (scroller && !navigationRestoring.current) viewScroll.current.set(key, scroller.scrollTop); };
    // Observe only: snapshot before Router replaces the long domain with the short Hub.
    // Never block POP; Prompt's existing canonical guard remains the sole blocker.
    const beforePop = () => { remember(); navigationRestoring.current = true; };
    scroller?.addEventListener('scroll', remember, { passive: true });
    window.addEventListener('popstate', beforePop, true);
    return () => { scroller?.removeEventListener('scroll', remember); window.removeEventListener('popstate', beforePop, true); };
  }, [hubCategory, scrollContainer]);
  // Execute only after the old Prompt tree and its canonical route guard have torn down.
  // This avoids a second confirmation from navigator.push after confirmed discard.
  useEffect(() => {
    if (!pendingTransition) return;
    const frame = requestAnimationFrame(() => { pendingTransition(); setPendingTransition(null); setLeavingPrompt(false); });
    return () => cancelAnimationFrame(frame);
  }, [pendingTransition]);
  const handleCopy = async (value: string, id: string) => {
    try {
      await copyText(value);
      setCopiedId(id);
      showToast('✓ 已複製');
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopiedId(null), 850);
    } catch { showToast('複製失敗'); }
  };
  const deleteStashItem = (item: RuneStashItem) => deleteItem(item.id);
  const confirmColorDelete = (item: RuneStashItem) => {
    if (window.confirm(`刪除 ${item.title || item.value}？`)) deleteItem(item.id);
  };
  const openAdd = (type?: StashItemType) => { setComposerType(type); setComposerOpen(true); };
  // Every parent navigation seam passes through the existing canonical Prompt guard.
  const requestNavigation = (commit: () => void) => {
    if (contentOpen && filter === 'prompt' && promptLibraryRef.current) {
      promptLibraryRef.current.requestLeave(() => { setLeavingPrompt(true); setPendingTransition(() => commit); });
    } else commit();
  };
  const setFilter = (category: StashView | null) => requestNavigation(() => {
    const scroller = scrollContainer.current;
    if (scroller) viewScroll.current.set(hubCategory ?? 'hub', scroller.scrollTop);
    navigationRestoring.current = true;
    navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, {
      state: { ...location.state, stashHubView: { section: 'library', category } },
    });
  });
  const openTool = (tool: 'cursor' | 'chat' | 'avatar-frame', trigger: HTMLButtonElement) => {
    toolOpener.current = trigger;
    if (tool === 'cursor') setCursorStudioOpen(true);
    else if (tool === 'avatar-frame') setAvatarFrameOpen(true);
    else { setThemeSeed(null); setThemeMapping(false); setThemeOpen(true); }
  };

  const activateAdd = () => openAdd('kaomoji');

  const addColorToPalette = (color: RuneStashItem) => { const palette = items.find((item): item is RuneStashPaletteItem => item.type === 'palette'); if (!palette) { openAdd('palette'); return; } useRuneStashStore.getState().updateItem(palette.id, { colorIds: [...palette.colorIds, color.id] }); showToast('已加入已存配色'); };
  const openChatThemeDraft = (hexes: string[], workspaceTab: 'library' | 'palettes', openPaletteMapping = false) => {
    const chatThemeDraftSeed = createChatThemeDraftSeed(hexes);
    if (!chatThemeDraftSeed) { showToast('沒有可帶入的有效色彩'); return; }
    void workspaceTab;
    setThemeSeed(chatThemeDraftSeed); setThemeMapping(openPaletteMapping); setThemeOpen(true);
  };
  return <>
    {!contentOpen && <div className="stash-hub-index" ref={hubIndex}>
      <SettingsAccordionGroup groupKey={STASH_TOOLS_GROUP_KEY} title="素材與工具" icon={<AppIcon name="archiveBox" size={20} />} open={open} onToggle={onToggle}>
        <nav className="stash-tabs" aria-label="素材與工具">
          <section className="stash-tool-section" aria-labelledby="stash-tool-section-daily">
            <h3 id="stash-tool-section-daily">日常收藏</h3>
            {HUB_CATEGORIES.map((tab, index) => <button ref={node => { tabRefs.current[index] = node; }} type="button" className="settings-inset-row" key={tab.id} onClick={() => setFilter(tab.id)}>
              <StashHubEntryLabel icon={<AppIcon name={tab.id === 'kaomoji' ? 'sparkle' : 'diary'} />} label={tab.label} />
            </button>)}
          </section>
          <section className="stash-tool-section" aria-labelledby="stash-tool-section-appearance">
            <h3 id="stash-tool-section-appearance">外觀創作</h3>
            <button type="button" className="settings-inset-row" data-stash-tool="cursor" aria-haspopup="dialog" onClick={event => openTool('cursor', event.currentTarget)}>
              <StashHubEntryLabel icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round"><path d="m5 3 14 10-6 1.5-3 5.5L5 3Z" /></svg>} label="指針模擬器" />
            </button>
            <button type="button" className="settings-inset-row" data-stash-tool="chat" aria-haspopup="dialog" onClick={event => openTool('chat', event.currentTarget)}>
              <StashHubEntryLabel icon={<AppIcon name="chat" />} label="聊天外觀工作台" />
            </button>
            <button type="button" className="settings-inset-row" data-stash-tool="avatar-frame" aria-haspopup="dialog" onClick={event => openTool('avatar-frame', event.currentTarget)}>
              <StashHubEntryLabel icon={<AppIcon name="user" />} label="頭像框工作台" subtitle="本機合成、Project JSON 與 PNG" />
            </button>
          </section>
          <p className="stash-tool-local-note">頭像框工作台會在應用內開啟；關閉即可返回設定。匯入內容不會自動上傳。</p>
        </nav>
      </SettingsAccordionGroup>
    </div>}
    {contentOpen && <div className="stash-page stash-hub stash-settings-detail">
    <section className="stash-hub-library">
    {!leavingPrompt && <div className="stash-domain" data-stash-domain={filter}>
    <button type="button" className="stash-hub-return stash-domain-back" onClick={() => setFilter(null)}>返回素材與工具</button>
    <h1 ref={contentHeading} tabIndex={-1} className="stash-domain-heading">{filter === 'color' ? '色彩相容工作區' : TABS.find(tab => tab.id === filter)?.label}</h1>
    {filter === 'kaomoji' && <div className="stash-domain-actions"><button type="button" className="stash-add" onClick={activateAdd} aria-label="新增顏文字"><span>＋</span><b>新增</b></button></div>}
    {(filter === 'kaomoji' || filter === 'color') && <div className="stash-toolbar"><label className="stash-search"><span className="sr-only">搜尋</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜尋內容、名稱或標籤" /></label></div>}

    {filter === 'kaomoji' && <><div className="stash-kaomoji-filters" role="group" aria-label="顏文字顯示範圍"><button type="button" className={kaomojiFilter === 'all' ? 'is-active' : ''} aria-pressed={kaomojiFilter === 'all'} onClick={() => setKaomojiFilter('all')}>全部</button><button type="button" className={kaomojiFilter === 'favorites' ? 'is-active' : ''} aria-pressed={kaomojiFilter === 'favorites'} onClick={() => setKaomojiFilter('favorites')}>收藏</button></div><div className="stash-groups" aria-label="顏文字分類"><button className={!group ? 'is-active' : ''} onClick={() => setGroup('')}>全部心情</button>{KAOMOJI_GROUPS.map(({id,label}) => <button key={id} className={group === id ? 'is-active' : ''} onClick={() => setGroup(id)}>{label}</button>)}</div></>}
    {filter === 'cursor' ? <CursorLibrary /> : filter === 'prompt' ? <PromptLibrary ref={promptLibraryRef} /> : filter === 'theme' ? null : filter === 'color' ? <><div className="stash-compatibility-notice" role="status"><div><strong>色彩相容工作區</strong><span>保留既有 Chat Theme 返回流程；色彩資料未移動或刪除。</span></div><button type="button" onClick={() => setFilter('kaomoji')}>返回顏文字</button></div><ColorLab onCreatePalette={() => setCollectionEditor(null)} onImportPalette={() => setCollectionImportOpen(true)} colors={colors as import('@/features/stash/useRuneStashStore').RuneStashColorItem[]} palettes={items.filter((item): item is RuneStashPaletteItem => item.type === 'palette')} collections={items.filter((item): item is RuneStashColorCollectionItem => item.type === 'color_collection')} query={query} onClearSearch={() => setQuery('')} focusSignal={colorFocusSignal} initialTab={initialColorWorkspace} onCopy={handleCopy} onEdit={setEditing} onDelete={confirmColorDelete} onAddToPalette={addColorToPalette} onDesignBubble={(selected) => openChatThemeDraft(selected.map((item) => item.value), 'library')} onDesignPalette={(palette) => openChatThemeDraft(palette.colorIds.map((id) => colorMap.get(id)?.value || ''), 'palettes', true)} onOpenCollection={(item) => setOpenCollectionId(item.id)} onEditCollection={setCollectionEditor} onDeleteCollection={deleteStashItem} /></> : !filtered.length ? normalizedQuery ? <section className="stash-empty"><h2>找不到符合的顏文字</h2><p>沒有符合「{query.trim()}」的結果。</p><button type="button" onClick={() => setQuery('')}>清除搜尋</button></section> : kaomojiFilter === 'favorites' ? <section className="stash-empty"><h2>還沒有收藏的顏文字</h2><p>從顏文字的更多操作加入收藏。</p><button type="button" onClick={() => setKaomojiFilter('all')}>查看全部</button></section> : <section className="stash-empty"><AppIcon name="archiveBox" size={32} /><h2>還沒有顏文字</h2><p>先保存第一個常用顏文字。</p><button type="button" onClick={activateAdd}>新增顏文字</button></section>
      : <section className="stash-collection stash-collection--kaomoji" aria-live="polite">
        {filtered.map((item) => {
          if (item.type === 'color_collection') return <ColorCollectionPreview key={item.id} item={item} onOpen={() => setOpenCollectionId(item.id)} onEdit={() => setCollectionEditor(item)} onDelete={() => deleteStashItem(item)} />;
          if (item.type === 'palette') return <PaletteCard key={item.id} item={item} colorMap={colorMap} onCopy={handleCopy} onEdit={() => setEditing(item)} onDelete={() => deleteStashItem(item)} onDesignTheme={() => openChatThemeDraft(item.colorIds.map((id) => colorMap.get(id)?.value || ''), 'palettes', true)} />;
          const isColor = item.type === 'color';
          return <article key={item.id} className={`stash-item stash-item--${item.type}${copiedId === item.id ? ' is-copied' : ''}`} data-stash-id={item.id} data-pet-safe-region="stash-card" role="button" tabIndex={0} aria-label={`複製 ${item.title || item.value}`} onClick={() => handleCopy(item.value, item.id)} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); handleCopy(item.value, item.id); } }}>
            {isColor && <span className="stash-swatch" style={{ background: item.value }} />}
            <div className="stash-item-copy">{item.title && <strong>{item.title}</strong>}<span className={item.type === 'kaomoji' ? 'stash-kaomoji' : item.type === 'symbol' ? 'stash-symbol' : ''}>{item.value}</span>{item.tags.length > 0 && <small>{item.tags.map((tag) => `#${tag}`).join(' ')}</small>}</div>
            <span className="stash-copy-state" aria-live="polite">{copiedId === item.id ? '✓ 已複製' : isColor ? item.value : '複製'}</span>
            <ItemActions item={item} onEdit={() => setEditing(item)} onDelete={() => deleteStashItem(item)} onAddToPalette={isColor ? () => openAdd('palette') : undefined} onMix={isColor ? () => setMixerSeed(item.value) : undefined} onDesignBubble={isColor ? () => openChatThemeDraft([item.value], 'library') : undefined} />
          </article>;
        })}
      </section>}
    {filter === 'theme' && <section className="stash-theme-panel" aria-label="聊天外觀分類"><span>聊天氣泡與背景</span><h2>聊天外觀工作台</h2><p>調整我的氣泡、對方氣泡與聊天背景；沿用聊天主題，在對話中使用。</p><button ref={themeTrigger} type="button" onClick={event => openTool('chat', event.currentTarget)}>開啟聊天氣泡工作台</button></section>}
    </div>}
    </section>
    {(composerOpen || editing) && <StashDialog editing={editing} initialType={composerType} colors={colors} lockType={filter === 'kaomoji' && !editing} onClose={() => { setEditing(null); setComposerOpen(false); setComposerType(undefined); }} />}
    {mixerSeed !== null && <MixerDialog colors={colors} seed={mixerSeed} onClose={() => setMixerSeed(null)} />}
    {collectionEditor !== undefined && <ColorCollectionEditor item={collectionEditor} onClose={() => setCollectionEditor(undefined)} />}
    {collectionImportOpen && <ColorCollectionImportDialog onClose={() => setCollectionImportOpen(false)} onSaved={(id) => { setCollectionImportOpen(false); setFilter('color'); setOpenCollectionId(id); showToast('已完成匯入'); }} />}
    {openCollectionId && (() => { const collection = items.find((item): item is RuneStashColorCollectionItem => item.id === openCollectionId && item.type === 'color_collection'); return collection ? <ColorCollectionDetail item={collection} onClose={() => setOpenCollectionId(null)} onEdit={() => { setOpenCollectionId(null); setCollectionEditor(collection); }} /> : null; })()}
    </div>}
    {cursorStudioOpen && <CursorStudio onClose={() => { setCursorStudioOpen(false); requestAnimationFrame(() => toolOpener.current?.focus({ preventScroll: true })); }} />}
    {avatarFrameOpen && <AvatarFrameStudio onClose={() => { setAvatarFrameOpen(false); requestAnimationFrame(() => toolOpener.current?.focus({ preventScroll: true })); }} />}
    <ChatThemeStudio open={themeOpen} onClose={closeTheme} seed={themeSeed} openPaletteMapping={themeMapping} />
  </>;
}
