import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MobileShellOverlay } from '@/components/layout/MobileShellOverlay';
import { requiresRuneAuthGate } from '@/features/auth/authContract';
import { lookupDailyLog } from '@/features/journal/dailyLog';
import { dailyLogIsDurable } from '@/features/journal/dailyLogDurability';
import { projectDailyLogLibrary } from '@/features/journal/dailyLogLibrary';
import { useAppStore } from '@/store/useAppStore';
import { isLocalDateKey, toLocalDateString } from '@/utils/date';
import { DailyLogAccessGate } from './DailyLogAccessGate';
import { DailyLogEditor } from './DailyLogEditor';
import { JournalDatePicker } from './JournalDatePicker';
import { JournalLibrary } from './JournalLibrary';

type JournalAuth = ReturnType<typeof useAppStore.getState>['auth'];
type EditorTarget = { date: string; id?: string; status: string; editable: boolean };
type PickerState = { value: string; returnTarget: EditorTarget | null };

export function DailyLogEntry({ renderNavigation }: { renderNavigation?: (title: string) => ReactNode }) {
  const displayName = useAppStore(state => state.profile.displayName);
  const userName = useAppStore(state => state.userName);
  const name = displayName?.trim() || userName?.trim() || '';
  const entries = useAppStore(state => state.journalWorkspaceEntries);
  const auth = useAppStore(state => state.auth);
  const [today, setToday] = useState(() => toLocalDateString());
  const [selected, setSelected] = useState<string | null>(null);
  const [gateAuth, setGateAuth] = useState<JournalAuth | null>(null);
  const [workspaceGrant, setWorkspaceGrant] = useState<JournalAuth | null>(null);
  const [editorTarget, setEditorTarget] = useState<EditorTarget | null>(null);
  const [datePicker, setDatePicker] = useState<PickerState | null>(null);
  const [recentlySaved, setRecentlySaved] = useState<{ id: string; date: string } | null>(null);
  const [libraryFocusId, setLibraryFocusId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  const validGrant = workspaceGrant === auth && workspaceGrant !== null && !requiresRuneAuthGate(auth);
  const editorLookup = editorTarget ? lookupDailyLog(entries, editorTarget.date) : null;
  const targetMatches = !editorTarget || (editorLookup?.status === editorTarget.status
    && (editorLookup && 'primary' in editorLookup ? editorLookup.primary.id : undefined) === editorTarget.id);
  const workspaceReady = validGrant && targetMatches;
  const journalTitle = workspaceReady ? (name ? `${name} 的日記` : '我的日記') : '日記';
  const welcome = name ? `歡迎回來，${name}。` : '歡迎回來。';
  const projection = useMemo(
    () => workspaceReady ? projectDailyLogLibrary(entries, today) : { rows: [], anomalyCount: 0 },
    [entries, today, workspaceReady],
  );

  const lockWorkspace = () => {
    returnFocus.current = true;
    setWorkspaceGrant(null);
    setGateAuth(null);
    setEditorTarget(null);
    setDatePicker(null);
    setRecentlySaved(null);
    setLibraryFocusId(null);
    setError('');
  };

  useEffect(() => {
    const refresh = () => setToday(toLocalDateString());
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  useEffect(() => {
    if (!gateAuth || (gateAuth === auth && !requiresRuneAuthGate(auth))) return;
    const frame = requestAnimationFrame(() => {
      returnFocus.current = true;
      setGateAuth(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [auth, gateAuth]);

  useEffect(() => {
    if (!workspaceGrant || workspaceReady) return;
    const frame = requestAnimationFrame(() => lockWorkspace());
    return () => cancelAnimationFrame(frame);
  }, [workspaceReady, workspaceGrant]);

  useEffect(() => {
    if (gateAuth || workspaceReady || datePicker || editorTarget || !returnFocus.current) return;
    returnFocus.current = false;
    const frame = requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [datePicker, editorTarget, gateAuth, workspaceReady]);

  const openDate = (next: string, expectedId?: string) => {
    if (!validGrant || !isLocalDateKey(next) || next > toLocalDateString()) return;
    const current = lookupDailyLog(useAppStore.getState().journalWorkspaceEntries, next);
    const id = 'primary' in current ? current.primary.id : undefined;
    if (expectedId && expectedId !== id) {
      setError('札記索引已變更，請重新確認。');
      return;
    }
    setSelected(next);
    setRecentlySaved(null);
    setLibraryFocusId(null);
    setError('');
    setEditorTarget({
      date: next,
      id,
      status: current.status,
      editable: current.status === 'active' || (current.status === 'missing' && next === toLocalDateString()),
    });
  };

  const returnToLibrary = () => {
    setLibraryFocusId(editorTarget?.id ?? null);
    setRecentlySaved(null);
    setEditorTarget(null);
    setError('');
  };

  const chooseDateFromEditor = () => {
    if (!editorTarget) return;
    setDatePicker({ value: editorTarget.date, returnTarget: editorTarget });
    setEditorTarget(null);
  };

  const closeDatePicker = () => {
    const returnTarget = datePicker?.returnTarget ?? null;
    setDatePicker(null);
    if (returnTarget) setEditorTarget(returnTarget);
  };

  const confirmDate = (next: string) => {
    if (!datePicker || !validGrant || !isLocalDateKey(next) || next > toLocalDateString()) return;
    setDatePicker(null);
    openDate(next);
  };

  const handleSaved = (saved: { id: string; date: string }): boolean => {
    if (!validGrant || workspaceGrant !== useAppStore.getState().auth) return false;
    const current = lookupDailyLog(useAppStore.getState().journalWorkspaceEntries, saved.date);
    if (current.status !== 'active' || current.primary.id !== saved.id) return false;
    setSelected(saved.date);
    setRecentlySaved(saved);
    setLibraryFocusId(saved.id);
    setEditorTarget(null);
    setError('');
    return true;
  };

  const restore = () => {
    if (!validGrant || !editorTarget) return;
    const found = lookupDailyLog(useAppStore.getState().journalWorkspaceEntries, editorTarget.date);
    if (found.status !== 'restore-required' || found.primary.id !== editorTarget.id || editorTarget.date > today) return;
    setError('');
    try {
      useAppStore.getState().restoreJournalEntries([found.primary.id]);
      if (!dailyLogIsDurable(found.primary.id, editorTarget.date, found.primary.content)) {
        setError('尚未確認還原至此裝置。請保留原有資料並重試。');
      } else {
        setEditorTarget({ ...editorTarget, status: 'active', editable: true });
      }
    } catch {
      setError('還原失敗，沒有建立新的札記。');
    }
  };

  return <>{renderNavigation?.(journalTitle)}<section className={`daily-log-entry ${workspaceReady ? 'daily-log-workspace' : 'daily-log-cover'}`} data-testid="daily-log-entry" aria-label={journalTitle}>
    {!workspaceReady && <>
      <svg className="daily-log-cover-orbit" width="80" height="80" viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <ellipse cx="40" cy="40" rx="32" ry="18" transform="rotate(-20 40 40)" stroke="currentColor" opacity=".3"/>
        <path d="M40 26l2 12 12 2-12 2-2 12-2-12-12-2 12-2z" fill="currentColor"/>
        <circle cx="64" cy="34" r="3" fill="currentColor"/><circle cx="17" cy="44" r="2" fill="currentColor" opacity=".4"/>
      </svg>
      {!gateAuth && <button className="daily-log-cover-lock" ref={trigger} type="button" aria-label="解鎖札記" onClick={event => {
        event.currentTarget.focus();
        setGateAuth(useAppStore.getState().auth);
      }}>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg><span>解鎖札記</span>
      </button>}
      {gateAuth && <svg className="daily-log-cover-lock-mark" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg>}
      <h2 id="daily-log-cover-title">日記</h2>
      <p className="daily-log-cover-description">留一頁給自己。<br />使用 Rune Access Key 開啟日記。</p>
      {gateAuth && <DailyLogAccessGate
        isCurrent={() => gateAuth === useAppStore.getState().auth && !requiresRuneAuthGate(useAppStore.getState().auth)}
        onClose={() => { returnFocus.current = true; setGateAuth(null); }}
        onVerified={() => { setWorkspaceGrant(gateAuth); setGateAuth(null); }}
      />}
    </>}

    {workspaceReady && !editorTarget && <JournalLibrary
      titleText={journalTitle}
      welcome={welcome}
      rows={projection.rows}
      today={today}
      recentlySaved={recentlySaved}
      focusId={libraryFocusId}
      anomalyCount={projection.anomalyCount}
      onOpen={openDate}
      onWriteToday={() => openDate(today)}
      onChooseDate={() => setDatePicker({ value: selected ?? today, returnTarget: null })}
      onLock={lockWorkspace}
    />}

    {datePicker && workspaceReady && <JournalDatePicker value={datePicker.value} onCancel={closeDatePicker} onConfirm={confirmDate}/>}

    {workspaceReady && editorTarget?.editable && <DailyLogEditor
      date={editorTarget.date}
      entry={editorTarget.id ? entries.find(entry => entry.id === editorTarget.id) : undefined}
      onClose={returnToLibrary}
      onChooseDate={chooseDateFromEditor}
      onSaved={handleSaved}
    />}

    {workspaceReady && editorTarget && !editorTarget.editable && <MobileShellOverlay variant="sheet" className="daily-log-overlay" onClose={returnToLibrary}>
      <section className="daily-log-editor" role="dialog" aria-modal="true" aria-label="札記存取" onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); returnToLibrary(); }
        if (event.key === 'Tab') {
          event.preventDefault();
          const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
          const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
          buttons[(index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
        }
      }}>
        <h2>{journalTitle}</h2>
        <button type="button" aria-label="札記日期" aria-haspopup="dialog" onClick={() => setDatePicker({ value: editorTarget.date, returnTarget: editorTarget })}>{editorTarget.date}</button>
        <p>{editorTarget.status === 'restore-required' ? '這天的札記已刪除，可明確還原原紀錄。' : '這天沒有可編輯的札記，不提供補寫或建立未來札記。'}</p>
        {error && <p role="alert">{error}</p>}
        <footer>{editorTarget.status === 'restore-required' && editorTarget.date <= today && <button type="button" onClick={restore}>還原札記</button>}<button autoFocus type="button" onClick={returnToLibrary}>返回索引</button></footer>
      </section>
    </MobileShellOverlay>}
  </section></>;
}
