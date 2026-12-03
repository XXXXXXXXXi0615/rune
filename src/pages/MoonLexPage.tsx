import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { RuneGlassSurface } from '@/components/ui/rune/RuneGlassSurface';
import {
  getMoonLexPersistenceStatus,
  selectFavorites,
  selectFilteredDeck,
  selectTodayVocabulary,
  useMoonLexStore,
} from '@/store/useMoonLexStore';
import type {
  MoonLexLanguageFilter,
  MoonLexLibraryFilter,
  VocabularyEntry,
  VocabularyLanguage,
  VocabularyMastery,
  VocabularyPracticeResult,
} from '@/features/moonlex/types';
import '@/styles/moonlex.css';
import { filterShelfEntries, filterFolderMemberships, type ShelfDifficulty } from '@/features/moonlex/wordFolders/stage1/shelfFilters';
import { WordBookToolbar } from '@/features/moonlex/wordFolders/stage1/WordBookToolbar';
import type { StudyMode } from '@/features/moonlex/wordFolders/stage1/flow';
import { browserStudyNavigation } from '@/features/moonlex/wordFolders/stage1/navigation';
import { deriveStoreFolders } from '@/features/moonlex/wordFolders/moonlexAdapter';
import { LexiconHomeCompact } from '@/features/moonlex/wordFolders/home/LexiconHomeCompact';
import { MediaStage } from '@/features/moonlex/media/MediaStage';
import { LexiconStudySurface } from '@/features/moonlex/wordFolders/study/LexiconStudySurface';
import { useLocalMediaSession } from '@/features/moonlex/media/useLocalMediaSession';
import { MoonlexWordFoldersView } from '@/features/moonlex/wordFolders/MoonlexWordFoldersEntry';
import { DailyRecommendationSection } from '@/features/moonlex/daily/DailyRecommendationSection';
import { preferenceFromStore } from '@/features/moonlex/daily/policy';
import type { DailyWord } from '@/features/moonlex/daily/useDailyRecommendation';

// Old presentation stays available for a deliberate rollback; no hidden keyboard runtime.
const SHOW_LEGACY_DECK = false;

const MASTERY_LABEL: Record<VocabularyMastery, string> = {
  new: '新收錄', learning: '學習中', familiar: '熟悉', mastered: '已掌握',
};


function ReadingLine({ entry }: { entry: VocabularyEntry }) {
  return entry.language === 'ja' && entry.reading ? <ruby><span className="moonlex-ruby-base">{entry.term}</span><rt><span className="moonlex-ruby-reading">{entry.reading}</span></rt></ruby> : <>{entry.term}</>;
}

/** Fit long terms to the available reading width without changing vocabulary data. */
function StudyWord({ entry }: { entry: VocabularyEntry }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    let disposed = false;
    const fit = () => {
      if (disposed) return;
      const available = element.clientWidth;
      const floor = entry.language === 'ja' ? 40 : 32;
      const nominal = Math.min(56, Math.max(40, available / 6));
      const context = document.createElement('canvas').getContext('2d');
      if (context) context.font = `${getComputedStyle(element).fontWeight} ${nominal}px ${getComputedStyle(element).fontFamily}`;
      const measured = context?.measureText(entry.term).width ?? entry.term.length * nominal;
      // Fit the unscaled baseline once. CSS applies the canonical preference once;
      // large accessibility text wraps instead of cancelling the user's scale.
      element.style.setProperty('--moonlex-word-base', `${Math.max(floor, Math.min(nominal, nominal * available / Math.max(1, measured)))}px`);
    };
    let frame = 0;
    let lastWidth = -1;
    const scheduleFit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    };
    const observer = new ResizeObserver(([size]) => {
      if (size.contentRect.width === lastWidth) return;
      lastWidth = size.contentRect.width;
      scheduleFit();
    });
    observer.observe(element.parentElement!);
    window.addEventListener('resize', scheduleFit);
    document.fonts.addEventListener('loadingdone', scheduleFit);
    fit();
    void document.fonts.ready.then(() => { if (!disposed) scheduleFit(); });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', scheduleFit);
      document.fonts.removeEventListener('loadingdone', scheduleFit);
    };
  }, [entry.term, entry.reading, entry.language]);
  return <strong ref={ref} data-font-scale-exempt><ReadingLine entry={entry} /></strong>;
}

export function MoonLexPage() {
  const navigate = useNavigate();
  const [studyMode, setStudyMode] = useState<StudyMode>('shelf');
  const entries = useMoonLexStore((state) => state.entries);
  const practiceRecords = useMoonLexStore((state) => state.practiceRecords);
  const selectedEntryId = useMoonLexStore((state) => state.selectedEntryId);
  const languageFilter = useMoonLexStore((state) => state.languageFilter);
  const practiceDifficulty = useMoonLexStore((state) => state.practiceDifficulty);
  const addEntryAction = useMoonLexStore((state) => state.addEntry);
  const toggleFavoriteAction = useMoonLexStore((state) => state.toggleFavorite);
  const setSelectedEntryAction = useMoonLexStore((state) => state.setSelectedEntry);
  const setLanguageFilterAction = useMoonLexStore((state) => state.setLanguageFilter);
  const recordPracticeAction = useMoonLexStore((state) => state.recordPractice);
  const [libraryFilter, setLibraryFilter] = useState<MoonLexLibraryFilter>('today');
  const [query, setQuery] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [folderDifficulty,setFolderDifficulty]=useState<ShelfDifficulty>('all');
  const folderEntries=useMemo(()=>filterShelfEntries(entries,query,folderDifficulty),[entries,query,folderDifficulty]);
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNowTick(Date.now()), 60_000); return () => window.clearInterval(timer); }, []);
  const compactFolders = useMemo(() => filterFolderMemberships(deriveStoreFolders(entries, practiceRecords, nowTick), folderEntries), [entries, practiceRecords, nowTick, folderEntries]);
  const mediaSession = useLocalMediaSession();
  const [studyEpoch, setStudyEpoch] = useState(0);
  const [lexiconView, setLexiconView] = useState<'home' | 'study' | 'quiz'>('home');
  const [studyFolder, setStudyFolder] = useState('today');
  const [compatCollage, setCompatCollage] = useState(() => new URLSearchParams(window.location.search).get('view') === 'collage');
  const [folderOrder, setFolderOrder] = useState<string[]>([]);
  const [editMode, setEditMode] = useState(false);
  const studyOrigin = useRef<string | null>(null);
  const orderedFolders = useMemo(() => {
    if (!folderOrder.length) return compactFolders;
    const rank = (id: string) => { const index = folderOrder.indexOf(id); return index < 0 ? folderOrder.length : index; };
    return [...compactFolders].sort((a, b) => rank(a.id) - rank(b.id));
  }, [compactFolders, folderOrder]);
  const dailyPreference = useMemo(() => preferenceFromStore({ languageFilter, practiceDifficulty }), [languageFilter, practiceDifficulty]);
  const reviewCount = useMemo(() => compactFolders.find(folder => folder.id === 'review')?.words.length ?? 0, [compactFolders]);
  const newWordsToday = useMemo(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return entries.filter(entry => entry.createdAt >= start).length;
  }, [entries]);
  // Explicit adoption only: the recommendation never writes the Wordbook by itself.
  const adoptRecommendation = (word: DailyWord): 'added' | 'exists' | 'failed' => {
    if (getMoonLexPersistenceStatus().mode === 'blocked') { setPersistence(getMoonLexPersistenceStatus()); return 'failed'; }
    const existing = entries.find(entry => entry.language === word.language && entry.term.trim().toLowerCase() === word.term.trim().toLowerCase());
    if (existing) return starWord(existing.id, true) ? 'exists' : 'failed';
    const id = addEntryAction({
      language: word.language,
      term: word.term,
      reading: word.language === 'ja' ? word.reading : undefined,
      phonetic: word.language === 'en' ? word.reading : undefined,
      meanings: [...word.meanings],
      tags: ['推薦'],
      difficulty: Math.min(5, Math.max(1, word.difficulty)) as 1 | 2 | 3 | 4 | 5,
      mastery: 'new',
      favorite: true,
      source: { type: 'import', sourceId: `${word.sourceId}:${word.identity}` },
    });
    setPersistence(getMoonLexPersistenceStatus());
    return id ? 'added' : 'failed';
  };
  const moveFolder = (folderId: string, delta: number) => {
    const ids = orderedFolders.map(folder => folder.id);
    const from = ids.indexOf(folderId);
    const to = Math.max(0, Math.min(ids.length - 1, from + delta));
    if (from < 0 || from === to) return;
    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, folderId);
    setFolderOrder(next);
  };
  // Daily browsing: the learning entry opens the compact grid, not the scoring card.
  const openStudy = (folderId: string) => {
    if (!orderedFolders.some(folder => folder.id === folderId)) return;
    studyOrigin.current = folderId;
    setStudyFolder(folderId);
    setEditMode(false);
    setLexiconView('study');
  };
  // Explicit review: the untouched StageOneStudy engine, reachable only from the grid.
  const startQuiz = (folderId: string) => {
    if (!orderedFolders.some(folder => folder.id === folderId && folder.words.length > 0)) return;
    const url = browserStudyNavigation.read();
    url.searchParams.set('mode', 'review');
    url.searchParams.set('folder', folderId);
    try { browserStudyNavigation.replace(url); } catch { /* non-history environments keep the current URL */ }
    setStudyEpoch(value => value + 1);
    studyOrigin.current = folderId;
    setStudyFolder(folderId);
    setEditMode(false);
    setLexiconView('quiz');
  };
  const closeStudy = () => {
    setLexiconView('home');
  };
  // The existing study flow owns its own exit. Unmounting as soon as the return
  // begins is what keeps the legacy full-size collage from growing back into the
  // daily page; the buffer is already flushed by onBeforeClose before this frame.
  const handleStudyMode = useCallback((mode: StudyMode) => {
    setStudyMode(mode);
    if (mode === 'returning' || mode === 'shelf') setLexiconView(current => (current === 'quiz' ? 'home' : current));
  }, []);
  useEffect(() => {
    if (lexiconView !== 'home' || !studyOrigin.current) return;
    const folderId = studyOrigin.current;
    studyOrigin.current = null;
    window.requestAnimationFrame(() => pageRef.current?.querySelector<HTMLElement>(`[data-lexicon-folder="${folderId}"]`)?.focus({ preventScroll: true }));
  }, [lexiconView]);
  const exitCompatCollage = useCallback(() => {
    const url = browserStudyNavigation.read();
    url.searchParams.delete('view');
    try { browserStudyNavigation.replace(url); } catch { /* non-history environments keep the current URL */ }
    setCompatCollage(false);
    window.requestAnimationFrame(() => pageRef.current?.querySelector<HTMLElement>('[data-lexicon-edit-entry]')?.focus({ preventScroll: true }));
  }, []);
  useEffect(() => {
    const sync = () => setCompatCollage(new URLSearchParams(window.location.search).get('view') === 'collage');
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  useEffect(() => {
    if (!compatCollage) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // StageOneStudy owns Escape while a review card is open; only the shelf hands back.
      if (document.querySelector('.s1-portal') || studyMode !== 'shelf') return;
      event.preventDefault();
      exitCompatCollage();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [compatCollage, studyMode, exitCompatCollage]);
  const [persistence, setPersistence] = useState(getMoonLexPersistenceStatus);
  const pendingCardTransition = useRef<{ id: string; origin: HTMLElement | null; navigation: boolean } | null>(null);
  const readOnly = persistence.mode === 'blocked';
  const persistAction = (action: () => unknown) => {
    if (getMoonLexPersistenceStatus().mode === 'blocked') {
      setPersistence(getMoonLexPersistenceStatus());
      return false;
    }
    action();
    const status = getMoonLexPersistenceStatus();
    setPersistence(status);
    return status.mode !== 'blocked';
  };
  // Reading stars through the canonical Wordbook owner, same contract as the review card.
  const starWord = (wordId: string, starred: boolean) => {
    const entry = entries.find(word => word.id === wordId);
    if (!entry) return false;
    return entry.favorite === starred || persistAction(() => toggleFavoriteAction(wordId));
  };
  const setSelectedEntry = (id: string | null) => {
    const origin = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const transition = id && id !== selectedEntryId
      ? { id, origin, navigation: !!origin?.closest('.moonlex-card-navigation') }
      : null;
    pendingCardTransition.current = transition;
    const saved = persistAction(() => setSelectedEntryAction(id));
    if (!saved) pendingCardTransition.current = null;
    return saved;
  };
  const setLanguageFilter = (language: MoonLexLanguageFilter) => persistAction(() => setLanguageFilterAction(language));
  const toggleFavorite = (id: string) => persistAction(() => toggleFavoriteAction(id));

  const [draft, setDraft] = useState({ language: 'en' as VocabularyLanguage, term: '', reading: '', meaning: '', difficulty: 2 as 1 | 2 | 3 | 4 | 5 });

  const pageRef = useRef<HTMLElement>(null);
  const commandBarRef = useRef<HTMLDivElement>(null);
  const cardWrapperRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const toolbar = commandBarRef.current;
    const scrollport = toolbar?.closest<HTMLElement>('.app-main');
    if (!toolbar || !scrollport) return;
    const previous = scrollport.style.getPropertyValue('--moonlex-toolbar-height');
    const measure = () => { scrollport.style.setProperty('--moonlex-toolbar-height', `${toolbar.getBoundingClientRect().height}px`); const css = getComputedStyle(scrollport); const height = scrollport.clientHeight - (parseFloat(css.paddingTop) || 0) - (parseFloat(css.paddingBottom) || 0); if (height > 0) pageRef.current?.style.setProperty('--moonlex-page-height', `${height}px`); };
    const observer = new ResizeObserver(measure);
    observer.observe(toolbar);
    observer.observe(scrollport);
    measure();
    return () => {
      observer.disconnect();
      if (previous) scrollport.style.setProperty('--moonlex-toolbar-height', previous);
      else scrollport.style.removeProperty('--moonlex-toolbar-height');
    };
  }, []);

  const dataSlice = useMemo(() => ({ entries, practiceRecords, languageFilter, practiceDifficulty }), [entries, practiceRecords, languageFilter, practiceDifficulty]);
  const languageDeck = useMemo(() => selectFilteredDeck(dataSlice), [dataSlice]);
  const todayIds = useMemo(() => new Set(selectTodayVocabulary({ entries: languageDeck, practiceRecords }).map((entry) => entry.id)), [languageDeck, practiceRecords]);
  const favoriteIds = useMemo(() => new Set(selectFavorites({ entries: languageDeck }).map((entry) => entry.id)), [languageDeck]);
  const deck = useMemo(() => languageDeck
    .filter((entry) => libraryFilter === 'all'
      || (libraryFilter === 'today' && todayIds.has(entry.id))
      || (libraryFilter === 'favorites' && favoriteIds.has(entry.id))
      || (libraryFilter === 'learning' && (entry.mastery === 'new' || entry.mastery === 'learning')))
    .filter((entry) => {
      const normalized = query.trim().toLowerCase();
      return !normalized || entry.term.toLowerCase().includes(normalized) || entry.reading?.includes(normalized) || entry.meanings.some((meaning) => meaning.toLowerCase().includes(normalized));
    })
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.updatedAt - b.updatedAt), [favoriteIds, languageDeck, libraryFilter, query, todayIds]);
  const selected = entries.find((entry) => entry.id === selectedEntryId) ?? null;
  const selectedIndex = Math.max(0, deck.findIndex((entry) => entry.id === selected?.id));
  useLayoutEffect(() => {
    const transition = pendingCardTransition.current;
    if (!selected || transition?.id !== selected.id) return;
    // Only an explicit, successful selection schedules this work. Manual reading
    // scroll, favorites, font resizing and passive re-renders never recenter it.
    const owner = commandBarRef.current?.closest<HTMLElement>('.app-main');
    const started = performance.now();
    let frame = 0;
    const cancel = () => {
      if (pendingCardTransition.current === transition) pendingCardTransition.current = null;
      cancelAnimationFrame(frame);
    };
    // A new user gesture takes ownership immediately, including during layout motion.
    const inputs = ['wheel', 'pointerdown', 'touchstart', 'keydown'] as const;
    for (const input of inputs) owner?.addEventListener(input, cancel, { passive: true });
    const settle = () => {
        if (pendingCardTransition.current !== transition) return;
        const card = cardWrapperRef.current;
        const toolbar = commandBarRef.current;
        const main = toolbar?.closest<HTMLElement>('.app-main');
        const word = card?.querySelector<HTMLElement>('.moonlex-active-term strong');
        if (!card || !toolbar || !main || !word) return;
        const viewport = main.getBoundingClientRect();
        const gap = Math.max(4, parseFloat(getComputedStyle(main).getPropertyValue('--dock-content-gap')) || 8);
        const safeTop = () => Math.max(viewport.top, toolbar.getBoundingClientRect().bottom) + gap;
        const safeBottom = viewport.bottom - gap;
        const bounds = word.getBoundingClientRect();
        // Align a deliberate new card to the reading edge, even if its word was
        // barely visible: that also leaves room for the boundary focus target.
        // Scroll only the existing owner; never the document, rail, or Shell.
        const readingEdge = viewport.top + toolbar.getBoundingClientRect().height + gap;
        main.scrollTop += bounds.top - readingEdge;
        const visible = (element: HTMLElement) => {
          const box = element.getBoundingClientRect();
          return box.top >= safeTop() && box.bottom <= safeBottom
            && box.left >= viewport.left && box.right <= viewport.right;
        };
        const origin = transition.origin;
        const wasCardControl = transition.navigation
          || !!origin?.matches('.moonlex-deck-fan-card, .moonlex-card-rail button');
        if (wasCardControl && (!origin?.isConnected || origin.matches(':disabled') || !visible(origin))) {
          const candidates = card.querySelectorAll<HTMLButtonElement>('.moonlex-card-navigation button:not(:disabled), .moonlex-card-heading button:not(:disabled)');
          // Prefer an enabled navigation control when it fits alongside the term;
          // a long card can instead use the visible favorite action at its head.
          const destination = [...candidates].find(button => button.closest('.moonlex-card-navigation') && visible(button))
            ?? [...candidates].find(visible);
          if (destination && document.activeElement !== destination) destination.focus({ preventScroll: true });
        }
        // Layout projection/scroll anchoring can shift the owner after the first
        // measurement. Recheck only through the existing 300ms transition, with
        // a small frame allowance; never observe or recenter ordinary reading.
        if (performance.now() - started < 400) frame = requestAnimationFrame(settle);
        else pendingCardTransition.current = null;
    };
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(settle); });
    return () => {
      cancelAnimationFrame(frame);
      for (const input of inputs) owner?.removeEventListener(input, cancel);
    };
  }, [selected?.id]);

  function chooseEntry(entry: VocabularyEntry) {
    setSelectedEntry(entry.id);
  }

  /* ── Phase 2A: swipeable deck presentation (single canonical seam) ────── */
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; lastX: number; lastT: number; velocity: number; startedOnInteractive: boolean } | null>(null);
  const listenersRef = useRef<(() => void) | null>(null);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const reducedMotion = useMemo(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const commitSwipe = useRef<(direction: -1 | 1) => void>(() => {});
  commitSwipe.current = (direction) => {
    const target = deck[selectedIndex + direction];
    if (target) chooseEntry(target);
  };

  const canDrag = (target: EventTarget | null): boolean => {
    if (readOnly || !(target instanceof Element)) return false;
    return !target.closest('button, select, a, input, textarea, [data-pet-safe-region]');
  };

  const detachDrag = () => {
    listenersRef.current?.();
    listenersRef.current = null;
  };
  const finishDrag = (event: PointerEvent) => {
    const drag = dragRef.current;
    dragRef.current = null;
    detachDrag();
    setDragging(false);
    stageRef.current?.classList.remove('is-swipe-capturing');
    if (!drag || drag.startedOnInteractive) { setDragX(0); return; }
    const cardW = cardWidth();
    const delta = event.clientX - drag.startX;
    const threshold = Math.min(cardW * 0.22, 140);
    const fastEnough = Math.abs(drag.velocity) > 0.45;
    const direction: -1 | 1 = delta < 0 ? 1 : -1;
    if (Math.abs(delta) >= threshold || (fastEnough && Math.abs(delta) > 24)) {
      commitSwipe.current(direction);
    }
    setDragX(0);
  };
  const cancelDrag = () => {
    dragRef.current = null;
    detachDrag();
    setDragging(false);
    stageRef.current?.classList.remove('is-swipe-capturing');
    setDragX(0);
  };
  const onStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const interactive = !canDrag(event.target);
    const stage = stageRef.current;
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, lastX: event.clientX, lastT: performance.now(), velocity: 0, startedOnInteractive: interactive };
    if (interactive || !stage) return;
    setDragging(true);
    stage.classList.add('is-swipe-capturing');
    const move = (pointer: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== pointer.pointerId) return;
      const now = performance.now();
      const dt = Math.max(8, now - drag.lastT);
      const dx = pointer.clientX - drag.lastX;
      drag.velocity = dx / dt;
      drag.lastX = pointer.clientX;
      drag.lastT = now;
        const cardW = cardWidth();
        setDragX(Math.max(-cardW * 0.5, Math.min(cardW * 0.5, pointer.clientX - drag.startX)));
    };
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', cancelDrag);
    listenersRef.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', cancelDrag);
    };
  };

  // Global deck keyboard navigation — never steals keys while typing.
  useEffect(() => {
    if (!SHOW_LEGACY_DECK) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest('input, textarea, select')) return;
      if (event.key === 'ArrowLeft') { event.preventDefault(); commitSwipe.current(-1); }
      if (event.key === 'ArrowRight') { event.preventDefault(); commitSwipe.current(1); }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      detachDrag();
    };
  }, []);

  /* ── Phase 2B: fanned presentation. Pure derivation from the canonical
     entry + filtered deck + Phase 2A dragX. No second index, no second
     gesture runtime — the fan is a projection of the 2A state. ─────────── */
  const FAN_RADIUS = 2;
  const fanEntries = useMemo(() => {
    const window: Array<{ entry: VocabularyEntry; offset: number }> = [];
    for (let offset = -FAN_RADIUS; offset <= FAN_RADIUS; offset += 1) {
      const entry = deck[selectedIndex + offset];
      if (entry) window.push({ entry, offset });
    }
    return window;
  }, [deck, selectedIndex]);

  const cardWidth = () => {
    const stageW = stageRef.current?.getBoundingClientRect().width || (typeof window !== 'undefined' ? window.innerWidth : 1);
    return Math.min(620, Math.max(1, stageW - 40));
  };
  const clampPx = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  /** Continuous fan geometry: offset is a real number so the whole stack
      interpolates while dragging (offset 0 = centred active card).
      Width is the active-card wrapper, not the full stage, so side cards
      can peek into the stage gutters while the canonical card keeps its
      Phase 1 internal geometry. */
  const fanGeometry = (offset: number) => {
    const width = cardWidth();
    const magnitude = Math.abs(offset);
    const direction = Math.sign(offset);
    const near = Math.min(magnitude, 1);
    const far = Math.max(magnitude - 1, 0);
    const shiftX = width * (0.16 * near + 0.10 * far);
    const shiftY = (clampPx(width * 0.03, 12, 18) * near) + (clampPx(width * 0.026, 10, 14) * far);
    const rotate = direction * (6 * near + 3 * far);
    const scale = 1 - 0.06 * near - 0.04 * far;
    const opacity = Math.max(0.42, 1 - 0.30 * near - 0.18 * far);
    return { x: direction * shiftX, y: shiftY, rotate, scale, opacity };
  };
  const dragProgress = cardWidth() > 0 ? dragX / cardWidth() : 0;
  const fanTransform = (offset: number) => fanGeometry(offset + dragProgress);

  function rate(result: VocabularyPracticeResult) {
    if (!selected) return;
    if (!persistAction(() => recordPracticeAction({ vocabularyId: selected.id, result, mode: 'flip' }))) return;
    const next = deck[(selectedIndex + 1) % deck.length];
    if (next) setSelectedEntry(next.id);
  }

  function submitEntry(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.term.trim() || !draft.meaning.trim()) return;
    const id = addEntryAction({
      language: draft.language,
      term: draft.term,
      reading: draft.language === 'ja' ? draft.reading : undefined,
      phonetic: draft.language === 'en' ? draft.reading : undefined,
      meanings: [draft.meaning], tags: [], difficulty: draft.difficulty,
      mastery: 'new', favorite: false, source: { type: 'manual' },
    });
    setPersistence(getMoonLexPersistenceStatus());
    if (!id) return;
    setLanguageFilter(draft.language);
    setLibraryFilter('all');
    setSelectedEntry(id);
    setDraft({ language: draft.language, term: '', reading: '', meaning: '', difficulty: 2 });
    setShowAdd(false);
  }

  return (
    <section ref={pageRef} className="moonlex-page page-scrim notranslate" data-study-mode={studyMode} data-testid="moonlex-page" translate="no">

      <WordBookToolbar toolbarRef={commandBarRef} query={query} onQuery={setQuery} difficulty={folderDifficulty} onDifficulty={setFolderDifficulty} readOnly={readOnly} expanded={showFilters} onExpanded={setShowFilters} onAdd={()=>setShowAdd(value=>!value)} addOpen={showAdd} onBack={()=>navigate('/')} />
      {readOnly && <div className="moonlex-safety-notice" role="status" data-testid="moonlex-safety-notice">
        <strong>目前為唯讀</strong>
        <p>{persistence.reason === 'storage-write-failed'
          ? '儲存未完成，請重新載入確認目前資料。此頁已暫停學習操作。'
          : '資料版本、格式或儲存狀態需要確認，原始資料已保留。學習操作暫停，這不代表詞庫已被清空。'}</p>
      </div>}

      <AnimatePresence>
        {showAdd && <motion.form id="moonlex-add-form" className="moonlex-add-form" data-pet-safe-region="interactive" onSubmit={submitEntry} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
          <select id="moonlex-add-language" name="moonlex-add-language" aria-label="新增詞彙語言" value={draft.language} onChange={(event) => setDraft((value) => ({ ...value, language: event.target.value as VocabularyLanguage }))}><option value="en">English</option><option value="ja">日本語</option></select>
          <input id="moonlex-add-term" name="moonlex-add-term" aria-label="單詞" required value={draft.term} onChange={(event) => setDraft((value) => ({ ...value, term: event.target.value }))} placeholder="單詞" />
          <input id="moonlex-add-reading" name="moonlex-add-reading" aria-label="讀音或音標" value={draft.reading} onChange={(event) => setDraft((value) => ({ ...value, reading: event.target.value }))} placeholder={draft.language === 'ja' ? '讀音（不會自動偽造振假名）' : '音標'} />
          <input id="moonlex-add-meaning" name="moonlex-add-meaning" aria-label="詞義" required value={draft.meaning} onChange={(event) => setDraft((value) => ({ ...value, meaning: event.target.value }))} placeholder="詞義" />
          <select id="moonlex-add-difficulty" name="moonlex-add-difficulty" aria-label="新增詞彙難度" value={draft.difficulty} onChange={(event) => setDraft((value) => ({ ...value, difficulty: Number(event.target.value) as 1 | 2 | 3 | 4 | 5 }))}>{[1, 2, 3, 4, 5].map((level) => <option key={level} value={level}>{level} 星</option>)}</select>
          <button type="submit" disabled={readOnly}>收進詞冊</button>
        </motion.form>}
      </AnimatePresence>



      {compatCollage ? <div id="moonlex-study" className="moonlex-study-anchor" data-lexicon-view="collage">
          <button type="button" className="moonlex-organize-back" onClick={exitCompatCollage}>返回詞夾首頁</button>
          <MoonlexWordFoldersView key={studyEpoch} onModeChange={setStudyMode} visibleEntries={folderEntries} filterKey={JSON.stringify([query, folderDifficulty])} readOnly={readOnly} persistAction={persistAction} />
        </div> : lexiconView === 'quiz' ? <div id="moonlex-study" className="moonlex-study-anchor" data-lexicon-view="quiz">
          <MoonlexWordFoldersView key={studyEpoch} onModeChange={handleStudyMode} visibleEntries={folderEntries} filterKey={JSON.stringify([query, folderDifficulty])} readOnly={readOnly} persistAction={persistAction} />
        </div> : lexiconView === 'study' ? <div className="moonlex-grid-block" data-lexicon-view="study">
          <LexiconStudySurface folders={orderedFolders} folderId={studyFolder} onQuiz={startQuiz} onClose={closeStudy} onStar={starWord} />
        </div> : <div className="moonlex-home-block">
          <MediaStage session={mediaSession} entries={entries} onStar={starWord} readOnly={readOnly} />
          <DailyRecommendationSection
            preference={dailyPreference}
            entries={entries}
            reviewWords={reviewCount}
            newWordsToday={newWordsToday}
            readOnly={readOnly}
            onAdopt={adoptRecommendation}
            onToggleFavorite={starWord}
          />
          <LexiconHomeCompact folders={orderedFolders} entries={folderEntries} onStudy={openStudy} onStar={starWord} editMode={editMode} onToggleEdit={() => setEditMode(value => !value)} onMove={moveFolder} />
        </div>}

      {SHOW_LEGACY_DECK && <LayoutGroup id="moonlex-card-deck">
        <AnimatePresence mode="popLayout" initial={false}>
          {!selected ? (
            <motion.div key="overview" className="moonlex-deck-overview" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: .42, scale: .98 }}>
              <div className="moonlex-section-heading"><div><span>CARD OVERVIEW</span><h2>Interactive Card Deck</h2></div><b>{deck.length} 張</b></div>
              {deck.length ? <div className="moonlex-card-grid">{deck.map((entry, index) => (
                <button type="button" key={entry.id} disabled={readOnly} className="moonlex-overview-hitbox" onClick={() => chooseEntry(entry)}>
                  <motion.span layoutId={`moonlex-card-${entry.id}`} className="moonlex-card-paper" style={{ '--card-tilt': `${[-1.4, .8, -0.5, 1.2, -.8][index % 5]}deg` } as React.CSSProperties} transition={{ duration: .28, ease: [0.22, 1, 0.36, 1] }}>
                    <span className="moonlex-card-meta"><i>{entry.language.toUpperCase()}</i><em>{'★'.repeat(entry.difficulty)}</em></span>
                    <strong><ReadingLine entry={entry} /></strong>{entry.phonetic && <small>{entry.phonetic}</small>}
                    <span className="moonlex-card-meaning">{entry.meanings[0]}</span>
                    <span className="moonlex-card-footer"><span className={`moonlex-mastery is-${entry.mastery}`}>{MASTERY_LABEL[entry.mastery]}</span><span aria-label={entry.favorite ? '已收藏' : '未收藏'}>{entry.favorite ? '★' : '☆'}</span></span>
                  </motion.span>
                </button>
              ))}</div> : <div className="moonlex-empty">這個分類還沒有詞卡。換個篩選，或收下一個詞。</div>}
            </motion.div>
          ) : (
            <motion.div key="active" className="moonlex-active-stage" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="moonlex-active-backdrop" onClick={() => setSelectedEntry(null)} aria-hidden="true" />
              <div
                ref={stageRef}
                className={`moonlex-deck-stage${dragging ? ' is-dragging' : ''}`}
                data-testid="moonlex-deck-stage"
                onPointerDown={onStagePointerDown}
                aria-label="詞卡牌組，可左右滑動或使用方向鍵"
              >
                {fanEntries.map(({ entry, offset }) => {
                  if (offset === 0) return null;
                  const geometry = fanTransform(offset);
                  const isNeighbour = Math.abs(offset) === 1;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      disabled={readOnly}
                      className={`moonlex-deck-fan-card is-offset-${offset}${dragging ? ' is-dragging' : ''}`}
                      data-testid={`moonlex-deck-fan-${offset}`}
                      data-fan-offset={offset}
                      aria-label={`切換到 ${entry.term}`}
                      onClick={() => chooseEntry(entry)}
                      style={{
                        zIndex: 10 - Math.abs(offset),
                        transform: `translate3d(${geometry.x}px, ${geometry.y}px, 0) rotate(${reducedMotion ? 0 : geometry.rotate}deg) scale(${geometry.scale})`,
                        opacity: geometry.opacity,
                        transition: dragging ? 'none' : `transform ${reducedMotion ? 120 : 300}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${reducedMotion ? 120 : 300}ms cubic-bezier(0.22, 1, 0.36, 1)`,
                      }}
                    >
                      {/* One text value keeps React from deleting a conditional Text node
                          that a translator or extension may have reparented. */}
                      <small>{`${entry.language.toUpperCase()}${isNeighbour ? '' : ' ·'}`}</small>
                      <strong>{entry.term}</strong>
                      <span>{entry.meanings[0]}</span>
                    </button>
                  );
                })}
                <div className="moonlex-active-card-wrapper" ref={cardWrapperRef}>
                  <motion.article
                    layoutId={`moonlex-card-${selected.id}`}
                    className="moonlex-active-card"
                    data-fan-offset="0"
                    initial={false}
                    style={{ zIndex: 20, x: dragging ? dragX : reducedMotion ? 0 : dragX, rotate: reducedMotion ? 0 : dragX / 90, scale: dragging ? 0.985 : 1 }}
                    transition={dragging ? { duration: 0 } : { duration: reducedMotion ? 0.12 : 0.3, ease: [0.22, 1, 0.36, 1] }}
                  >
                  <RuneGlassSurface variant="moon" scrim="local" className="moonlex-card-glass">
                  <div className="moonlex-card-content">
                  <div className="moonlex-card-heading" data-long-word={selected.term.length > (selected.language === 'ja' ? 6 : 10) || undefined}>
                    <div className="moonlex-active-term"><StudyWord entry={selected} />{selected.phonetic && <small>{selected.phonetic}</small>}{selected.language === 'ja' && selected.reading && <small>{selected.reading}</small>}</div>
                    <header data-pet-safe-region="interactive"><span aria-label={`第 ${selectedIndex + 1} 张，共 ${Math.max(deck.length, 1)} 张`}>{selectedIndex + 1}/{Math.max(deck.length, 1)}</span><button type="button" disabled={readOnly} onClick={() => toggleFavorite(selected.id)} aria-pressed={selected.favorite} title={selected.favorite ? '取消收藏' : '收藏'} aria-label={selected.favorite ? '取消收藏' : '收藏'}>{selected.favorite ? '★' : '☆'}</button></header>
                  </div>
                  <div className="moonlex-active-meaning">{selected.meanings.join(' · ')}</div>
                  {selected.example && <q>{selected.example}</q>}{selected.exampleTranslation && <p>{selected.exampleTranslation}</p>}

                  <nav className="moonlex-card-navigation" aria-label="翻閱詞卡" data-pet-safe-region="interactive">
                    <button type="button" tabIndex={0} disabled={readOnly || selectedIndex <= 0} onClick={() => chooseEntry(deck[selectedIndex - 1])}>上一個</button>
                    <button type="button" tabIndex={0} disabled={readOnly || selectedIndex >= deck.length - 1} onClick={() => chooseEntry(deck[selectedIndex + 1])}>下一個</button>
                  </nav>
                  </div>
                  </RuneGlassSurface>
                  </motion.article>
                </div>
              </div>
              <div className="moonlex-practice-actions" data-pet-safe-region="interactive"><button type="button" tabIndex={0} disabled={readOnly} onClick={() => rate('again')}>再看</button><button type="button" tabIndex={0} disabled={readOnly} onClick={() => rate('hard')}>模糊</button><button type="button" tabIndex={0} disabled={readOnly} onClick={() => rate('good')}>記得</button></div>
              <div className="moonlex-card-rail" aria-label="牌組選擇">{deck.slice(0, 8).map((entry) => <button key={entry.id} type="button" tabIndex={0} disabled={readOnly} className={entry.id === selected.id ? 'is-selected' : ''} onClick={() => chooseEntry(entry)}><span>{entry.term}</span><small>{entry.meanings[0]}</small></button>)}</div>
            </motion.div>
          )}
        </AnimatePresence>
      </LayoutGroup>}


    </section>
  );
}
