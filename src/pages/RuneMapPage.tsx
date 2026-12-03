import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AppIcon } from '@/components/icons/AppIcon';
import { MapShortcuts } from '@/components/runeMap/MapShortcuts';
import { MapOfflineControls } from '@/components/runeMap/MapOfflineControls';
import { categories, emptyBook, parsePlaceBook, personalPlacesKey, readPlaces, updatePlaces, type Place, type PlaceBook } from '@/features/personalPlaces/repository';
import {
  emptyShortcutBook, exportShortcutBook, importShortcutBook, mapShortcutsKey, pruneShortcutBook, readShortcutBook, resolveShortcuts, writeShortcutBook, type ShortcutBook, type ShortcutRole,
} from '@/features/personalPlaces/shortcuts';
import {
  checkOfflineRegion, findOfflineRegion, inspectOfflineRegion, installOfflineRegion, isOfflineCenterInRange,
  loadOfflineRegions, offlineSettingsKey, readOfflineSettings, writeOfflineSettings, clearOfflineRegion,
  type OfflineRegion, type OfflineStatus,
} from '@/features/runeMap/offlineMap';
import { useRuneMapCanvas, type MapTarget } from './useRuneMapCanvas';
import './RuneMapPage.css';

const filters = { all: '全部', favorite: '收藏', entrance: '重要入口', circle: '熟悉區域' } as const;
const snaps = ['closed', 'half', 'full'] as const;
type Filter = keyof typeof filters;
type Snap = typeof snaps[number];
type Draft = MapTarget & { previous?: Place };
type Popover = 'more' | 'add' | 'preview';

function PlaceFilters({ value, onChange }: { value: Filter; onChange: (value: Filter) => void }) {
  return <div className="rune-map-chips" role="group" aria-label="分類篩選">
    {(Object.keys(filters) as Filter[]).map(key => <button key={key} type="button" className="rune-map-chip"
      aria-pressed={value === key} onClick={() => onChange(key)}>{filters[key]}</button>)}
  </div>;
}

function readLocalBook() {
  try {
    return { book: readPlaces(localStorage), storageError: '' };
  } catch {
    return { book: emptyBook, storageError: '無法讀取儲存資料，原始資料仍保留。' };
  }
}

function readLocalShortcuts(): { book: ShortcutBook; storageError: string } {
  try {
    return { book: readShortcutBook(localStorage), storageError: '' };
  } catch {
    return { book: emptyShortcutBook(), storageError: '快捷設定無法讀取，原始資料仍保留。' };
  }
}

const offlineStatusLabels: Record<OfflineStatus, string> = {
  idle: '尚未檢查',
  checking: '檢查中',
  available: '已安裝',
  missing: '未安裝',
  corrupt: '需要重新安裝',
  insufficient: '空間不足',
  failed: '無法讀取',
};

function formatMegabytes(bytes: number) {
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

function formatBbox(bbox: [number, number, number, number]) {
  const [west, south, east, north] = bbox.map(value => value.toFixed(4));
  return `${west}–${east}°E · ${south}–${north}°N`;
}

export default function RuneMapPage() {
  const [{ book, storageError }, setPlaceSnapshot] = useState(readLocalBook);
  const [{ book: shortcuts, storageError: shortcutError }, setShortcutSnapshot] = useState(readLocalShortcuts);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ text: string }>();
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [snap, setSnap] = useState<Snap>('closed');
  const [selected, setSelected] = useState<string>();
  const [draft, setDraft] = useState<Draft>();
  const [placing, setPlacing] = useState<Place['kind']>();
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Place>();
  const [pendingImport, setPendingImport] = useState<PlaceBook>();
  const [pendingShortcuts, setPendingShortcuts] = useState<ShortcutBook>();
  const [popover, setPopover] = useState<Popover>();
  const [offlineRegions, setOfflineRegions] = useState<OfflineRegion[]>([]);
  const [offlineStatuses, setOfflineStatuses] = useState<Record<string, OfflineStatus>>({});
  const [initialOfflineSettings] = useState(() => readOfflineSettings(localStorage));
  const [offlineEnabled, setOfflineEnabled] = useState(initialOfflineSettings.enabled);
  const [offlineReady, setOfflineReady] = useState(!initialOfflineSettings.enabled);
  const [offlineRegion, setOfflineRegion] = useState<OfflineRegion | null>(null);
  const [offlineBusy, setOfflineBusy] = useState<string | null>(null);
  const [offlineMessage, setOfflineMessage] = useState('');
  const [outsideOfflineRange, setOutsideOfflineRange] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const alive = useRef(true);
  const page = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const drawerButton = useRef<HTMLButtonElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const surfaceTitle = useRef<HTMLHeadingElement>(null);
  const listSearch = useRef<HTMLInputElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const usePoint = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ y: number; moved: boolean } | undefined>(undefined);
  const importRead = useRef(0);
  const shortcutImportRead = useRef(0);
  const previewReturn = useRef<Snap>('closed');
  const previewOptions = useRef<HTMLButtonElement>(null);
  const previewDrag = useRef<number | undefined>(undefined);
  const returnFocus = useRef<HTMLElement | null>(null);

  const currentPlace = book.places.find(place => place.id === selected);
  const primaryOfflineRegion = offlineRegion ?? offlineRegions[0] ?? null;
  const searchValue = query.trim().toLocaleLowerCase();
  const searching = searchValue !== appliedQuery;
  const visiblePlaces = useMemo(() => book.places.filter(place =>
    (filter === 'all' || (filter === 'circle' ? place.kind === 'circle' : place.category === filter))
    && [place.title, place.note].some(value => value.toLocaleLowerCase().includes(appliedQuery))),
  [book.places, filter, appliedQuery]);

  function openDraft(target: MapTarget, previous?: Place) {
    if (!previous) {
      previewReturn.current = 'closed';
      returnFocus.current = null;
    }
    setDraft({ ...target, previous });
    setSnap('closed');
    setPlacing(undefined);
    setPopover(undefined);
    setConfirmDelete(undefined);
    setError('');
    setToast(undefined);
  }

  function preview(place: Place, trigger?: HTMLElement) {
    returnFocus.current = trigger ?? null;
    previewReturn.current = snap;
    setSelected(place.id);
    setDraft(undefined);
    setPlacing(undefined);
    setConfirmDelete(undefined);
    setPopover(undefined);
    setSnap('closed');
    setError('');
    canvas.focusPlace(place, true);
  }

  const canvas = useRuneMapCanvas(viewport, {
    places: book.places, selected, target: draft, placing, offlineRegion: offlineEnabled ? offlineRegion : null, offlinePending: offlineEnabled && !offlineReady,
    onSelect: (place, trigger) => { if (!draft && !saving && !placing) preview(place, trigger); },
    onLongPress: coordinates => { if (!draft && !saving && !placing) openDraft({ kind: 'pin', coordinates }); },
  });

  useEffect(() => {
    alive.current = true;
    function reload() {
      const snapshot = readLocalBook();
      setPlaceSnapshot(previous => snapshot.storageError ? { ...previous, storageError: snapshot.storageError } : snapshot);
      setShortcutSnapshot(readLocalShortcuts());
    }
    function sync(event: StorageEvent) {
      if (event.key === personalPlacesKey || event.key === mapShortcutsKey || event.key === offlineSettingsKey || event.key === null) reload();
    }
    window.addEventListener('storage', sync);
    reload();
    return () => { alive.current = false; window.removeEventListener('storage', sync); };
  }, []);

  useEffect(() => {
    let active = true;
    const initial = readOfflineSettings(localStorage);
    void (async () => {
      try {
        const regions = await loadOfflineRegions();
        const saved = initial.regionId ? await findOfflineRegion(initial.regionId) : null;
        if (saved) setOfflineRegion(saved);
        else if (initial.enabled) writeOfflineSettings(localStorage, { version: 1, enabled: false, regionId: null });
        const checked = Object.fromEntries(await Promise.all(regions.map(async region => [region.id, await checkOfflineRegion(region)] as const)));
        if (!active) return;
        setOfflineRegions(regions);
        setOfflineStatuses(checked);
      } catch {
        if (active) {
          setOfflineEnabled(false);
          setOfflineMessage('離線地圖清單無法讀取；線上地圖仍可使用。');
        }
      } finally {
        if (active) setOfflineReady(true);
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (searchValue === appliedQuery) return;
    const timer = window.setTimeout(() => setAppliedQuery(searchValue), 180);
    return () => window.clearTimeout(timer);
  }, [searchValue, appliedQuery]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(undefined), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const region = page.current;
    const visual = window.visualViewport;
    if (!region || !visual) return;
    const sync = () => {
      const overlap = visual.scale === 1 ? Math.max(0, region.getBoundingClientRect().bottom - visual.offsetTop - visual.height) : 0;
      region.style.setProperty('--map-keyboard', `${overlap}px`);
    };
    visual.addEventListener('resize', sync);
    visual.addEventListener('scroll', sync);
    sync();
    return () => {
      visual.removeEventListener('resize', sync);
      visual.removeEventListener('scroll', sync);
    };
  }, []);

  const surface = draft ? 'draft' : currentPlace ? 'preview' : undefined;
  useEffect(() => {
    if (surface) surfaceTitle.current?.focus({ preventScroll: true });
  }, [surface, selected]);

  useEffect(() => {
    const instance = canvas.getMap();
    if (!offlineEnabled || !offlineRegion || canvas.status !== 'ready' || !instance) return;
    const sync = () => {
      const center = instance.getCenter();
      setOutsideOfflineRange(!isOfflineCenterInRange(offlineRegion, [center.lng, center.lat]));
    };
    instance.on('move', sync);
    sync();
    return () => { instance.off('move', sync); };
  }, [canvas.getMap, canvas.status, offlineEnabled, offlineRegion]);

  function changeSnap(next: Snap) {
    setSnap(next);
    setSelected(undefined);
    setDraft(undefined);
    setPlacing(undefined);
    setConfirmDelete(undefined);
    setPopover(undefined);
    setError('');
    if (next === 'full') setToast(undefined);
  }

  function openOfflineManager() {
    changeSnap('closed');
    setPopover('more');
    requestAnimationFrame(() => moreButton.current?.focus());
  }

  function closeSurface() {
    if (saving) return;
    if (draft) {
      if (!draft.previous) setSelected(undefined);
      setDraft(undefined);
      if (!draft.previous) requestAnimationFrame(() => addButton.current?.focus());
    } else {
      setSelected(undefined);
      setConfirmDelete(undefined);
      setSnap(previewReturn.current);
      requestAnimationFrame(() => {
        const trigger = returnFocus.current;
        const visibleTrigger = trigger?.isConnected && trigger.getClientRects().length ? trigger : drawerButton.current;
        visibleTrigger?.focus({ preventScroll: true });
      });
    }
    setPopover(undefined);
    setError('');
  }

  function closePopover() {
    (popover === 'more' ? moreButton : popover === 'preview' ? previewOptions : addButton).current?.focus();
    setPopover(undefined);
  }

  function startPlacement(kind: Place['kind']) {
    setSelected(undefined);
    setSnap('closed');
    setPopover(undefined);
    setError('');
    setPlacing(kind);
    requestAnimationFrame(() => usePoint.current?.focus({ preventScroll: true }));
  }

  function write(update: (current: PlaceBook) => PlaceBook) {
    try {
      const next = updatePlaces(localStorage, update);
      setPlaceSnapshot({ book: next, storageError: '' });
      setError('');
      return true;
    } catch (failure) {
      setError(failure instanceof Error && failure.message === 'map-place-conflict'
        ? '這筆地點已在其他分頁變更。請關閉並重新開啟後再試。'
        : '無法保存變更，請稍後重試。');
      return false;
    }
  }

  function assignShortcut(role: ShortcutRole, placeId: string | null) {
    try {
      const next = writeShortcutBook(localStorage, { ...shortcuts, [role]: placeId }, book.places);
      setShortcutSnapshot({ book: next, storageError: '' });
      setToast({ text: placeId ? '快捷入口已更新' : '快捷入口已解除' });
      return true;
    } catch (failure) {
      const reason = failure instanceof Error && failure.message.includes('常去')
        ? '常去快捷只能選擇「常去」地點。' : '快捷入口只能選擇仍然有效的地點。';
      setShortcutSnapshot(current => ({ ...current, storageError: reason }));
      return false;
    }
  }

  function clearDanglingShortcuts() {
    const next = pruneShortcutBook(shortcuts, book.places);
    setShortcutSnapshot({ book: writeShortcutBook(localStorage, next, book.places), storageError: '' });
    setToast({ text: '失效快捷已清除' });
  }

  function updatePlace(place: Place, previous?: Place) {
    return write(current => {
      if (previous && !current.places.some(item => item.id === previous.id && item.updatedAt === previous.updatedAt)) {
        throw new Error('map-place-conflict');
      }
      const places = previous ? current.places.map(item => item.id === place.id ? place : item) : [...current.places, place];
      return { version: 1, places };
    });
  }

  async function saveDraft(event: FormEvent<HTMLFormElement>, current: Draft) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const title = String(data.get('title')).trim();
    if (!title) {
      setError('請輸入地點名稱。');
      form.querySelector<HTMLInputElement>('input[name=title]')?.focus();
      return;
    }
    setError('');
    setSaving(true);
    // Allow the browser to paint the disabled state before the synchronous storage write.
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    if (!alive.current) return;
    const now = new Date().toISOString();
    const previous = current.previous;
    const base = {
      ...previous,
      id: previous?.id ?? crypto.randomUUID(),
      title,
      note: String(data.get('note')).trim(),
      category: String(data.get('category')) as Place['category'],
      geometry: { type: 'Point' as const, coordinates: current.coordinates },
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
    };
    const place: Place = current.kind === 'circle'
      ? { ...base, kind: 'circle', radiusMeters: Number(data.get('radius')) }
      : { ...base, kind: 'pin' };
    const saved = updatePlace(place, previous);
    setSaving(false);
    if (saved) {
      setDraft(undefined);
      setSelected(place.id);
      setToast({ text: '地點已保存' });
    }
  }

  function cancelDelete() {
    setConfirmDelete(undefined);
    requestAnimationFrame(() => previewOptions.current?.focus());
  }

  function deletePlace(place: Place) {
    if (write(current => {
      if (!current.places.some(item => item.id === place.id && item.updatedAt === place.updatedAt)) throw new Error('map-place-conflict');
      return { version: 1, places: current.places.filter(item => item.id !== place.id) };
    })) {
      changeSnap('half');
      setToast({ text: '地點已刪除' });
      requestAnimationFrame(() => drawerButton.current?.focus());
    }
  }

  function downloadJson(name: string, payload: string, message: string) {
    const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setToast({ text: message });
  }

  function exportBook() {
    downloadJson('rune-personal-places-v1.json', `${JSON.stringify(book, null, 2)}\n`, '地點備份已匯出');
    closePopover();
  }

  function exportShortcuts() {
    downloadJson('rune-map-shortcuts-v1.json', exportShortcutBook(shortcuts), '快捷設定已匯出');
    closePopover();
  }

  function importBook(incoming: PlaceBook) {
    if (write(current => {
      const existing = new Set(current.places.map(place => place.id));
      const additions = incoming.places.filter(place => !existing.has(place.id));
      return { version: 1, places: [...current.places, ...additions] };
    })) {
      setPendingImport(undefined);
      setToast({ text: '已匯入備份' });
    }
  }

  function importShortcuts(incoming: ShortcutBook) {
    try {
      setShortcutSnapshot({ book: writeShortcutBook(localStorage, incoming, book.places), storageError: '' });
      setPendingShortcuts(undefined);
      setToast({ text: '已匯入快捷設定' });
    } catch {
      setPendingShortcuts(undefined);
      setError('快捷設定與目前地點不相容。');
    }
  }

  async function installRegion(region: OfflineRegion) {
    setOfflineBusy(region.id);
    setOfflineMessage('');
    setOfflineStatuses(current => ({ ...current, [region.id]: 'checking' }));
    try {
      await installOfflineRegion(region);
      setOfflineStatuses(current => ({ ...current, [region.id]: 'available' }));
      setToast({ text: '離線地圖已安裝並通過校驗' });
    } catch (failure) {
      const insufficient = failure instanceof Error && failure.message === 'INSUFFICIENT_STORAGE';
      setOfflineStatuses(current => ({ ...current, [region.id]: insufficient ? 'insufficient' : 'corrupt' }));
      setOfflineMessage(insufficient ? '裝置儲存空間不足，離線地圖尚未完成安裝。' : '離線地圖安裝或校驗失敗，請重新安裝。');
    } finally {
      setOfflineBusy(null);
    }
  }

  async function activateRegion(region: OfflineRegion) {
    setOfflineBusy(region.id);
    setOfflineMessage('');
    try {
      const checked = await inspectOfflineRegion(region);
      setOfflineStatuses(current => ({ ...current, [region.id]: checked.status }));
      if (checked.status !== 'available') {
        setOfflineMessage(checked.status === 'corrupt' ? '離線地圖已損壞，請先重新安裝。' : '離線地圖尚未安裝完成。');
        return;
      }
      writeOfflineSettings(localStorage, { version: 1, enabled: true, regionId: region.id });
      setOfflineRegion(region);
      setOfflineEnabled(true);
      setPopover(undefined);
      setToast({ text: `已切換為${region.name}離線地圖` });
    } catch {
      setOfflineMessage('無法啟用離線地圖；已存地點不受影響。');
    } finally {
      setOfflineBusy(null);
    }
  }

  async function deactivateRegion(region: OfflineRegion) {
    writeOfflineSettings(localStorage, { version: 1, enabled: false, regionId: region.id });
    setOfflineEnabled(false);
    setOfflineRegion(null);
    setOutsideOfflineRange(false);
    setToast({ text: '已回到線上地圖' });
  }

  async function removeRegion(region: OfflineRegion) {
    setOfflineBusy(region.id);
    try {
      await clearOfflineRegion(region);
      if (offlineRegion?.id === region.id) {
        writeOfflineSettings(localStorage, { version: 1, enabled: false, regionId: null });
        setOfflineEnabled(false);
        setOfflineRegion(null);
      }
      setOfflineStatuses(current => ({ ...current, [region.id]: 'missing' }));
      setToast({ text: '離線地圖已移除' });
    } catch {
      setOfflineMessage('無法移除離線地圖快取，請再試一次。');
    } finally {
      setOfflineBusy(null);
    }
  }

  function updateSearch(value: string) {
    setQuery(value);
    if (snap !== 'full') {
      changeSnap('full');
      requestAnimationFrame(() => listSearch.current?.focus({ preventScroll: true }));
    }
  }

  function stepDrawer(direction: number) {
    changeSnap(snaps[Math.max(0, Math.min(snaps.length - 1, snaps.indexOf(snap) + direction))]);
  }

  function viewOnMap(place: Place) {
    changeSnap('closed');
    canvas.focusPlace(place, false);
    requestAnimationFrame(() => viewport.current?.querySelector('canvas')?.focus({ preventScroll: true }));
  }

  function escapeAction() {
    if (popover) closePopover();
    else if (confirmDelete) cancelDelete();
    else if (surface && !saving) closeSurface();
    else if (placing) { setPlacing(undefined); requestAnimationFrame(() => addButton.current?.focus()); }
    else if (snap !== 'closed') { changeSnap('closed'); drawerButton.current?.focus(); }
  }

  // WebKit does not move focus into a button on click, so keydown can target
  // <body> and never reach the section handler; Escape must still run the same chain.
  useEffect(() => {
    function onWindowKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      const root = page.current;
      if (root && root.contains(event.target as Node | null)) return;
      escapeAction();
    }
    window.addEventListener('keydown', onWindowKey);
    return () => window.removeEventListener('keydown', onWindowKey);
  });

  const mapStatus = canvas.status === 'loading'
    ? <><span className="rune-map-spinner" />正在載入地圖…</>
    : <>
      <span>{canvas.source === 'offline' ? '離線地圖暫時無法載入。仍可搜尋和查看已存地點。' : '底圖暫時不可用。仍可搜尋和查看已存地點。'}</span>
      <button type="button" onClick={canvas.retry}>重試</button>
    </>;
  const placeRow = (place: Place) => <li key={place.id}>
    <button className="rune-map-row" type="button" onClick={event => preview(place, event.currentTarget)}>
      <span className="rune-map-place-icon"><AppIcon name={place.kind === 'circle' ? 'orbit' : place.category === 'favorite' ? 'sparkle' : 'mapPinned'} size={18} /></span>
      <span className="rune-map-row-text"><strong>{place.title}</strong><span>{[place.kind === 'circle' ? '熟悉區域' : categories[place.category], place.note].filter(Boolean).join(' · ')}</span>
      </span>
      <span aria-hidden="true" className="rune-map-chevron">›</span>
    </button>
  </li>;

  return <section className="rune-map-page" ref={page} aria-label="Rune Map" data-surface={surface} data-map-status={canvas.status}
    data-map-fullscreen={fullscreen ? 'on' : 'off'}
    data-map-source={canvas.source} data-offline-enabled={String(offlineEnabled)} data-snap={surface || placing ? 'closed' : snap}
    onPointerDown={event => {
      if (popover && !(event.target as Element).closest('[data-map-popover]')) setPopover(undefined);
    }}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.stopPropagation(); escapeAction(); }
    }}>
    <div className="rune-map-viewport" ref={viewport} {...canvas.gestures} />
    <div className="rune-map-top" hidden={snap === 'full'}>
      <div className="rune-map-searchbar">
        <Link className="rune-map-control rune-map-icon-button" to="/" aria-label="返回首頁"><AppIcon name="arrowLeft" size={20} /></Link>
        <div className="rune-map-control rune-map-search">
          <AppIcon name="search" size={19} />
          <input type="search" aria-label="搜尋我的地點" placeholder={draft || placing ? '在地圖選取標記位置' : '搜尋我的地點與備註'} value={draft || placing ? '' : query}
            disabled={Boolean(surface || placing)} onChange={event => updateSearch(event.target.value)} />
        </div>
        <button className="rune-map-control rune-map-icon-button" type="button" aria-label="開啟我的地點"
          disabled={Boolean(surface || placing)} onClick={() => { changeSnap('full'); requestAnimationFrame(() => drawerButton.current?.focus()); }}>
          <AppIcon name="listChecks" size={21} />
        </button>
        <button className="rune-map-control rune-map-icon-button rune-map-widescreen" type="button"
          aria-pressed={fullscreen} aria-label={fullscreen ? '結束全螢幕地圖' : '全螢幕地圖'} title={fullscreen ? '結束全螢幕地圖' : '全螢幕地圖'}
          onClick={() => setFullscreen(value => !value)}>
          {fullscreen
            ? <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6" /></svg>
            : <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6" /></svg>}
        </button>
      </div>
      {!surface && !placing && <PlaceFilters value={filter} onChange={key => {
        setFilter(key);
        changeSnap('full');
        requestAnimationFrame(() => drawerButton.current?.focus({ preventScroll: true }));
      }} />}
      {!surface && !placing && <MapShortcuts
        places={book.places}
        book={shortcuts}
        onAssign={assignShortcut}
        onFocusPlace={place => canvas.focusPlace(place, false)}
      />}
      {(() => {
        const invalidCount = resolveShortcuts(shortcuts, book.places).filter(item => item.status === 'dangling' || item.status === 'invalid-category').length;
        return invalidCount > 0 && !surface && !placing ? <button type="button" className="rune-map-shortcut-prune rune-map-control" onClick={clearDanglingShortcuts}>清除 {invalidCount} 個失效快捷</button> : null;
      })()}
    </div>
    <div id="rune-map-more" className="rune-map-popover rune-map-control rune-map-options" data-map-popover hidden={popover !== 'more'}>
        <div className="rune-map-zoom" role="group" aria-label="縮放地圖">
          <button type="button" aria-label="縮小" disabled={canvas.status !== 'ready'} onClick={() => canvas.zoom(-1)}>−</button>
          <button type="button" aria-label="放大" disabled={canvas.status !== 'ready'} onClick={() => canvas.zoom(1)}>＋</button>
        </div>
        <MapOfflineControls
          regions={offlineRegions}
          statuses={offlineStatuses}
          enabled={offlineEnabled}
          busyRegionId={offlineBusy}
          message={offlineMessage}
          onInstall={region => void installRegion(region)}
          onClear={region => void removeRegion(region)}
          onToggle={region => void (offlineEnabled ? deactivateRegion(region) : activateRegion(region))}
        />
        <button type="button" disabled={Boolean(storageError)} onClick={exportBook}>匯出 JSON 備份</button>
        <label className="rune-map-import">讀取 JSON 備份<input type="file" aria-label="讀取 JSON 備份" accept=".json,application/json" onChange={async event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          const read = ++importRead.current;
          closePopover();
          changeSnap('full');
          setPendingImport(undefined);
          try {
            if (file.size > 5_000_000) throw new Error('備份過大');
            const incoming = parsePlaceBook(await file.text());
            if (read === importRead.current) setPendingImport(incoming);
          } catch {
            if (read === importRead.current) setError('備份格式不正確或檔案過大。');
          }
        }} /></label>
        <button type="button" disabled={Boolean(shortcutError)} onClick={exportShortcuts}>匯出快捷設定</button>
        <label className="rune-map-import">讀取快捷設定<input type="file" aria-label="讀取快捷設定" accept=".json,application/json" onChange={async event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          const read = ++shortcutImportRead.current;
          closePopover();
          changeSnap('full');
          setPendingShortcuts(undefined);
          try {
            if (file.size > 1_000_000) throw new Error('快捷備份過大');
            const incoming = importShortcutBook(await file.text(), book.places);
            if (read === shortcutImportRead.current) setPendingShortcuts(incoming);
          } catch {
            if (read === shortcutImportRead.current) setError('快捷設定格式不正確、與目前地點不相容或檔案過大。');
          }
        }} /></label>
    </div>

    {canvas.status !== 'ready' && snap !== 'full' && <div className="rune-map-status rune-map-control" role="status">{mapStatus}</div>}
    {canvas.source === 'offline' && outsideOfflineRange && <div className="rune-map-offline-range" role="status">
      <span>已超出「{offlineRegion?.name}」離線範圍。</span>
      <button type="button" onClick={() => {
        if (offlineRegion) canvas.centerMap(offlineRegion.center, Math.min(13, offlineRegion.maxZoom));
        setOutsideOfflineRange(false);
      }}>回到區域</button>
    </div>}

    {!surface && !placing && snap !== 'full' && <div className="rune-map-fabs" data-map-popover>
      <div id="rune-map-add" className="rune-map-popover rune-map-control" hidden={popover !== 'add'}>
        <button type="button" onClick={() => startPlacement('pin')}>插旗保存</button>
        <button type="button" onClick={() => startPlacement('circle')}>圈選區域</button>
      </div>
      <button className="rune-map-control rune-map-icon-button" type="button" ref={moreButton}
        aria-label="更多地圖選項" aria-expanded={popover === 'more'} aria-controls="rune-map-more"
        onClick={() => setPopover(popover === 'more' ? undefined : 'more')}><AppIcon name="moreHorizontal" size={22} /></button>
      <button className="rune-map-icon-button rune-map-primary" ref={addButton} type="button" aria-label="新增地點" disabled={canvas.status !== 'ready'}
        aria-expanded={popover === 'add'} aria-controls="rune-map-add" onClick={() => setPopover(popover === 'add' ? undefined : 'add')}>
        <AppIcon name="plus" size={24} />
      </button>
    </div>}

    {placing && <><span className="rune-map-crosshair" aria-hidden="true"><AppIcon name={placing === 'pin' ? 'mapPinned' : 'orbit'} size={32} /></span>
      <section className="rune-map-placement rune-map-sheet" aria-label="選擇地圖位置">
        <p>{placing === 'pin' ? '移動地圖，把插旗位置對準中心。' : '移動地圖，對準圈選中心。半徑可在保存前調整。'}</p>
        <div className="rune-map-actions"><button ref={usePoint} className="rune-map-primary" type="button" disabled={canvas.status !== 'ready'}
          onClick={() => { const coordinates = canvas.getCenter(); if (coordinates) openDraft({ kind: placing, coordinates }); }}>使用這個位置</button>
          <button type="button" onClick={() => { setPlacing(undefined); requestAnimationFrame(() => addButton.current?.focus()); }}>取消</button></div>
      </section></>}

    {!surface && snap === 'closed' && (error || storageError || shortcutError || offlineMessage) && <p className="rune-map-error rune-map-global-error rune-map-control" role="alert">
      {error || storageError || shortcutError || offlineMessage}
    </p>}

    <section className="rune-map-drawer rune-map-sheet" aria-label="我的地點清單" ref={drawer} hidden={Boolean(surface || placing)} data-snap={snap}>
      <div className="rune-map-drawer-header">
        <button ref={drawerButton} className="rune-map-handle" type="button" aria-expanded={snap !== 'closed'}
          aria-controls="rune-map-list" onClick={event => { if (event.detail === 0 || !drag.current?.moved) changeSnap(snap === 'closed' ? 'half' : 'closed'); drag.current = undefined; }}
          onKeyDown={event => {
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              event.preventDefault();
              stepDrawer(event.key === 'ArrowUp' ? 1 : -1);
            }
          }}
          onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0) return;
            drag.current = { y: event.clientY, moved: false };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={event => {
            if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const delta = drag.current.y - event.clientY;
            if (Math.abs(delta) >= 8) drawer.current?.style.setProperty('--rune-map-drag', `${delta}px`);
            else drawer.current?.style.removeProperty('--rune-map-drag');
          }}
          onPointerCancel={() => { drag.current = undefined; drawer.current?.style.removeProperty('--rune-map-drag'); }}
          onPointerUp={event => {
            if (!drag.current) return;
            const delta = event.clientY - drag.current.y;
            drawer.current?.style.removeProperty('--rune-map-drag');
            drag.current.moved = Math.abs(delta) >= 35;
            if (drag.current.moved) stepDrawer(delta < 0 ? 1 : -1);
          }}>
          <span className="rune-map-grip" aria-hidden="true" /><strong>我的地點</strong><span className="rune-map-count">{book.places.length}</span><span className="rune-map-drawer-arrow" aria-hidden="true">{snap === 'closed' ? '⌃' : '⌄'}</span>
        </button>
        <span className="rune-map-source-chip" data-source-chip={canvas.source}>
          <span className={`rune-map-source-dot rune-map-source-dot--${canvas.source}`} aria-hidden="true" />
          {canvas.source === 'offline' ? `離線 · ${offlineRegion?.name ?? '已啟用區域'}` : '線上'}
        </span>
        {snap === 'half' && <button className="rune-map-drawer-more" type="button" onClick={() => {
          changeSnap('full');
          requestAnimationFrame(() => drawerButton.current?.focus());
        }}>查看全部</button>}
        {snap === 'full' && <button type="button" data-map-popover aria-label="更多地圖選項" ref={moreButton}
          aria-expanded={popover === 'more'} aria-controls="rune-map-more"
          onClick={() => setPopover(popover === 'more' ? undefined : 'more')}><AppIcon name="moreHorizontal" size={20} /></button>}
      </div>
      <div className="rune-map-list" id="rune-map-list" hidden={snap === 'closed'} aria-busy={searching}>
        {(error || storageError || shortcutError) && <p role="alert" className="rune-map-error">{error || storageError || shortcutError}</p>}
        {snap === 'full' && canvas.status !== 'ready' && <div className="rune-map-list-status" role="status">{mapStatus}</div>}
        {snap === 'full' && <div className="rune-map-network" role="group" aria-label="地圖來源與離線封包">
          <p className="rune-map-network-title">
            <span className={`rune-map-source-dot rune-map-source-dot--${canvas.source}`} aria-hidden="true" />
            <strong>{canvas.source === 'offline' ? `離線地圖 · ${offlineRegion?.name ?? '已啟用區域'}` : '線上地圖'}</strong>
            <span className="rune-map-network-tag">{canvas.source === 'offline' ? '離線封包' : '即時網路'}</span>
          </p>
          {primaryOfflineRegion ? <>
            <p className="rune-map-network-meta">離線封包：{offlineStatusLabels[offlineStatuses[primaryOfflineRegion.id] ?? 'idle']} · {formatMegabytes(primaryOfflineRegion.totalBytes)} · 示範地區</p>
            <details className="rune-map-network-advanced">
              <summary>進階資訊</summary>
              <p className="rune-map-network-meta">座標系：WGS84</p>
              <p className="rune-map-network-meta">涵蓋範圍 {formatBbox(primaryOfflineRegion.bbox)}</p>
              <p className="rune-map-network-meta">授權：{primaryOfflineRegion.licence}</p>
            </details>
            <button type="button" className="rune-map-network-action" onClick={openOfflineManager}>管理離線地圖</button>
          </> : <p className="rune-map-network-meta">離線封包清單尚未載入。</p>}
        </div>}
        {snap === 'half' && book.places.length > 0 && <ul>{book.places.slice(0, 3).map(placeRow)}</ul>}
        {snap === 'full' && <>
          <div className="rune-map-list-filters">
            <input ref={listSearch} type="search" aria-label="搜尋清單" placeholder="搜尋名稱與備註" value={query} onChange={event => updateSearch(event.target.value)} />
            <PlaceFilters value={filter} onChange={setFilter} />
          </div>
          {pendingImport && <div className="rune-map-confirm">
            <p>備份含 {pendingImport.places.length} 筆地點。同 ID 的既有地點優先保留。</p>
            <div className="rune-map-actions"><button type="button" className="rune-map-primary" onClick={() => importBook(pendingImport)}>確認匯入</button>
              <button type="button" onClick={() => setPendingImport(undefined)}>取消</button></div>
          </div>}
          {pendingShortcuts && <div className="rune-map-confirm" data-testid="pending-map-shortcuts">
            <p>快捷備份含 {Object.values(pendingShortcuts).filter(value => typeof value === 'string').length} 個地點引用。同 ID 仍有效時才可匯入。</p>
            <div className="rune-map-actions"><button type="button" className="rune-map-primary" onClick={() => importShortcuts(pendingShortcuts)}>確認匯入快捷</button>
              <button type="button" onClick={() => setPendingShortcuts(undefined)}>取消</button></div>
          </div>}
          {searching ? <p role="status" className="rune-map-list-status"><span className="rune-map-spinner" />搜尋中…</p>
            : visiblePlaces.length > 0 ? <ul>{visiblePlaces.map(placeRow)}</ul>
              : book.places.length > 0 && <p className="rune-map-empty">沒有符合的地點。</p>}
        </>}
        {!storageError && !searching && book.places.length === 0 && <div className="rune-map-empty">
          <AppIcon name="mapPinned" size={27} /><p>還沒有收藏地點，先把家、常去的地方，或容易迷路的地方記下來。</p>
        </div>}
      </div>
    </section>

    {surface && <section className="rune-map-sheet rune-map-surface" aria-labelledby="rune-map-surface-title" key={surface}>
      <header className="rune-map-surface-header">
        {!draft && <div className="rune-map-preview-handle" aria-hidden="true"
          onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0) return;
            previewDrag.current = event.clientY;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerCancel={() => { previewDrag.current = undefined; }}
          onPointerUp={event => {
            const start = previewDrag.current;
            previewDrag.current = undefined;
            if (start !== undefined && event.clientY - start > 35) closeSurface();
          }}><span className="rune-map-grip" /></div>}
        <h2 ref={surfaceTitle} tabIndex={-1} id="rune-map-surface-title">{draft ? draft.previous ? '編輯地點' : '快速保存地點' : currentPlace?.title}</h2>
        <button type="button" disabled={saving} aria-label={draft ? '關閉快速保存' : '收合地點預覽'} onClick={closeSurface}>×</button>
      </header>
      {draft ? <form className="rune-map-form" aria-busy={saving} onSubmit={event => void saveDraft(event, draft)}>
        <fieldset disabled={saving}>
          <div className="rune-map-form-scroll">
            <label>地點名稱<input name="title" required maxLength={80} placeholder="例如：好認的東側出口" defaultValue={draft.previous?.title} /></label>
            <fieldset className="rune-map-categories"><legend>分類</legend><div>
              {Object.entries(categories).map(([key, label]) => <label key={key}>
                <input type="radio" name="category" value={key} defaultChecked={(draft.previous?.category ?? 'favorite') === key} />
                <span>{label}</span>
              </label>)}
            </div></fieldset>
            {!draft.previous && <p className="rune-map-source-note">{draft.kind === 'circle' ? '圓心來自地圖選點。' : '標記位置來自地圖選點。'}</p>}
            <details>
              <summary>更多欄位{draft.kind === 'circle' ? ' · 半徑' : ''}</summary>
              <label>認路備註<textarea name="note" rows={2} maxLength={500} defaultValue={draft.previous?.note} /></label>
              <dl className="rune-map-coordinates">
                <dt>經度</dt><dd>{draft.coordinates[0].toFixed(6)}</dd>
                <dt>緯度</dt><dd>{draft.coordinates[1].toFixed(6)}</dd>
              </dl>
              {draft.kind === 'circle' && <label>半徑（公尺）<input name="radius" type="number" min={10} max={10000} required
                onInvalid={event => {
                  const advanced = event.currentTarget.closest('details');
                  if (advanced) advanced.open = true;
                }}
                defaultValue={draft.previous?.kind === 'circle' ? draft.previous.radiusMeters : 150} /></label>}
            </details>
            {error && <p role="alert" className="rune-map-error">{error}</p>}
          </div>
          <div className="rune-map-actions rune-map-quick-actions">
            <button type="button" onClick={closeSurface}>取消</button>
            <button className="rune-map-primary" type="submit">{saving ? '保存中…' : '保存地點'}</button>
          </div>
        </fieldset>
      </form> : currentPlace && <div className="rune-map-preview">
        <div className="rune-map-meta"><span>{categories[currentPlace.category]}</span>
          <span>{currentPlace.kind === 'circle' ? `熟悉區域 · 半徑 ${currentPlace.radiusMeters} 公尺` : '已保存標記'}</span></div>
        {currentPlace.note && <p className="rune-map-note">{currentPlace.note}</p>}
        {error && <p role="alert" className="rune-map-error">{error}</p>}
        <div className="rune-map-shortcut-actions" data-testid="place-shortcut-actions">
          <button type="button" aria-pressed={shortcuts.homePlaceId === currentPlace.id} onClick={() => assignShortcut('homePlaceId', currentPlace.id)}>設為住家</button>
          <button type="button" aria-pressed={shortcuts.workOrSchoolPlaceId === currentPlace.id} onClick={() => assignShortcut('workOrSchoolPlaceId', currentPlace.id)}>設為學校</button>
          <button type="button" disabled={currentPlace.category !== 'frequent'} aria-pressed={shortcuts.frequentPlaceId === currentPlace.id} onClick={() => assignShortcut('frequentPlaceId', currentPlace.id)}>設為常去</button>
        </div>
        {confirmDelete ? <div className="rune-map-confirm" role="group" aria-label="刪除確認">
          <p>刪除「{currentPlace.title}」？此操作會從這部裝置移除地點。</p>
          <div className="rune-map-actions"><button type="button" autoFocus onClick={cancelDelete}>取消</button>
            <button className="rune-map-danger" type="button" onClick={() => deletePlace(confirmDelete)}>確認刪除</button></div>
        </div> : <div className="rune-map-actions rune-map-preview-actions">
          <button type="button" className="rune-map-primary" disabled={canvas.status !== 'ready'} onClick={() => viewOnMap(currentPlace)}>查看地圖</button>
          <button type="button" onClick={() => openDraft({ kind: currentPlace.kind, coordinates: currentPlace.geometry.coordinates }, currentPlace)}>編輯</button>
          <div className="rune-map-preview-options" data-map-popover>
            <button type="button" aria-label="更多地點操作" ref={previewOptions} aria-expanded={popover === 'preview'}
              aria-controls="rune-map-place-options" onClick={() => setPopover(popover === 'preview' ? undefined : 'preview')}>⋯</button>
            <div id="rune-map-place-options" className="rune-map-popover rune-map-control" hidden={popover !== 'preview'}>
              <button type="button" className="rune-map-danger" onClick={() => { setPopover(undefined); setConfirmDelete(currentPlace); }}>刪除</button>
            </div>
          </div>
        </div>}
      </div>}
    </section>}

    <div className="rune-map-toast-region" role="status" aria-live="polite">
      {toast && <p className="rune-map-toast rune-map-control"><AppIcon name="checkCircle" size={18} />{toast.text}</p>}
    </div>
  </section>;
}
