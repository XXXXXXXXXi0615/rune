import { useEffect, useMemo, useState } from 'react';
import { getMoonLexPersistenceStatus, useMoonLexStore } from '@/store/useMoonLexStore';
import { StageOneStudy } from './stage1/StageOneStudy';
import { filterFolderMemberships } from './stage1/shelfFilters';
import { entryDetails } from './stage1/details';
import type { StudyNavigation } from './stage1/navigation';
import type { StudyMode } from './stage1/flow';
import { createJudgmentBuffer, deriveStoreFolders, type PendingJudgment } from './moonlexAdapter';
import { useLatest } from './hooks/useLatest';
import type { VocabularyEntry } from '@/features/moonlex/types';
import './styles.css';
import './stage1/stage1.css';

interface EntryProps { navigation?: StudyNavigation; onModeChange?: (mode: StudyMode) => void; visibleEntries?: VocabularyEntry[]; filterKey?: string; readOnly: boolean; persistAction: (action: () => unknown) => boolean }
/** Inline study owns no route, modal, launcher or second persistence layer. */
export function MoonlexWordFoldersView(props: EntryProps) {
  const entries = useMoonLexStore(state => state.entries), records = useMoonLexStore(state => state.practiceRecords);
  const latest = useLatest(props);
  const [pending, setPending] = useState<PendingJudgment | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [buffer] = useState(() => createJudgmentBuffer({
    canWrite: () => !latest.current.readOnly && getMoonLexPersistenceStatus().mode !== 'blocked',
    commit: input => latest.current.persistAction(() => useMoonLexStore.getState().recordPractice(input)),
    changed: setPending,
  }));
  const folders = useMemo(() => filterFolderMemberships(deriveStoreFolders(entries, records, now), props.visibleEntries ?? entries), [props.visibleEntries, entries, records, now]);
  useEffect(() => {
    const flush = () => { buffer.flush(); };
    const clock = () => setNow(Date.now());
    window.addEventListener('pagehide', flush);
    window.addEventListener('focus', clock);
    const timer = window.setInterval(clock, 60_000);
    return () => { window.removeEventListener('pagehide', flush); window.removeEventListener('focus', clock); window.clearInterval(timer); flush(); };
  }, [buffer]);
  const details = useMemo(() => Object.fromEntries(entries.map(entry => [entry.id, entryDetails(entry)])), [entries]);
  return <div className="moonlex-word-folders-root wf-inline-view" data-moonlex-inline-folders data-pet-safe-region="interactive" onKeyDown={event => event.stopPropagation()}>
    <StageOneStudy navigation={props.navigation} scopeKey={props.filterKey} folders={folders} details={details} onModeChange={props.onModeChange}
      onNotes={(id, notes) => !props.readOnly && getMoonLexPersistenceStatus().mode !== 'blocked' && props.persistAction(() => useMoonLexStore.getState().updateEntry(id, { notes }))}
      onDelete={id => { if (props.readOnly || getMoonLexPersistenceStatus().mode === 'blocked') return false; let deleted = false; const saved = props.persistAction(() => { deleted = useMoonLexStore.getState().deleteEntry(id); }); return saved && deleted; }} readOnly={props.readOnly} undoable={pending !== null}
      onJudge={(id, result) => buffer.judge(id, result, Date.now())}
      onUndo={id => buffer.undo(id)}
      onStar={(id, starred) => {
        if (props.readOnly || getMoonLexPersistenceStatus().mode === 'blocked') return false;
        const entry = useMoonLexStore.getState().entries.find(word => word.id === id);
        if (!entry) return false;
        return entry.favorite === starred || props.persistAction(() => useMoonLexStore.getState().toggleFavorite(id));
      }}
      onBeforeClose={() => { buffer.flush(); }} onFinish={() => { buffer.flush(); }} />
    <span className="mlx-sr" role="status">{props.readOnly ? '目前為唯讀，學習寫入已暫停。' : pending ? '上一張尚未寫入，可撤回；下一次判定、完成或離開時儲存。' : ''}</span>
  </div>;
}
