import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { SeleneView } from '@/components/period/selene/SeleneView';
import { PeriodRecordSheet, type PeriodRecordIntent } from '@/components/period/PeriodRecordSheet';
import { buildCycleStudio } from '@/features/calendar/cycleStudioModel';
import {
  loadCyclePredictionsVisible,
  saveCyclePredictionsVisible,
} from '@/features/calendar/cycleStudioSession';
import { localDateKey } from '@/utils/date';
import { readPeriodStorageState, type PeriodRecord } from '@/utils/periodStorage';
import '@/components/period/selene/selene.css';

type EditorState = { record: PeriodRecord | null; intent: PeriodRecordIntent };

/**
 * Selene route surface. The canonical Period storage and read model remain
 * unchanged; only the presentation moves out of CalendarPanel into AppShell.
 */
export function SelenePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const requestedDate = params.get('date');
  const date = requestedDate && requestedDate <= localDateKey() ? requestedDate : localDateKey();
  const [storage, setStorage] = useState(() => readPeriodStorageState());
  const [showPredictions, setShowPredictions] = useState(loadCyclePredictionsVisible);
  const [editor, setEditor] = useState<EditorState | undefined>(undefined);
  const records = storage.records;
  const storageError = storage.status === 'corrupt';

  const loadRecords = useCallback(() => {
    setStorage(readPeriodStorageState());
  }, []);

  useEffect(() => {
    loadRecords();
    const refresh = () => loadRecords();
    window.addEventListener('period-records-updated', refresh);
    return () => window.removeEventListener('period-records-updated', refresh);
  }, [loadRecords]);

  const studio = useMemo(() => buildCycleStudio(records, localDateKey()), [records]);

  const togglePredictions = useCallback((show: boolean) => {
    saveCyclePredictionsVisible(show);
    setShowPredictions(show);
  }, []);

  const changeRecords = useCallback((next: PeriodRecord[]) => {
    setStorage({ status: 'ok', records: next });
    window.dispatchEvent(new CustomEvent('period-records-updated'));
  }, []);

  const goBack = useCallback(() => {
    if (location.key && location.key !== 'default') navigate(-1);
    else navigate('/calendar');
  }, [location.key, navigate]);

  return (
    <section id="selene-view" className="view selene-page" data-testid="selene-page">
      <SeleneView
        pageMode
        studio={studio}
        storageError={storageError}
        onRetry={loadRecords}
        showPredictions={showPredictions}
        onTogglePredictions={togglePredictions}
        onEdit={(record) => setEditor({ record, intent: 'edit' })}
        onEnd={(record) => setEditor({ record, intent: 'end' })}
        onBack={goBack}
      />
      {editor !== undefined && (
        <PeriodRecordSheet
          open
          date={date}
          record={editor.record}
          intent={editor.intent}
          onClose={() => setEditor(undefined)}
          onChanged={changeRecords}
        />
      )}
    </section>
  );
}
