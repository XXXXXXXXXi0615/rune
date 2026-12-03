import { useCallback, useEffect, useState, type RefObject } from 'react';
import { CalendarPanel } from '@/components/calendar/CalendarPanel';
import { SeleneView } from '@/components/period/selene/SeleneView';
import { PeriodRecordSheet, type PeriodRecordIntent } from '@/components/period/PeriodRecordSheet';
import { buildCycleStudio } from '@/features/calendar/cycleStudioModel';
import { readPeriodStorageState, type PeriodRecord } from '@/utils/periodStorage';
import { localDateKey } from '@/utils/date';
import './CycleStudioPanel.css';

type EditorState = { record: PeriodRecord | null; intent: PeriodRecordIntent };

export function CycleStudioSheet({
  open,
  onClose,
  date,
  showPredictions,
  onTogglePredictions,
  anchorRef,
  fallbackAnchorRef,
  onRecordsChange,
  today,
}: {
  open: boolean;
  onClose: () => void;
  date: string;
  showPredictions: boolean;
  onTogglePredictions: (show: boolean) => void;
  anchorRef: RefObject<HTMLButtonElement | null>;
  fallbackAnchorRef: RefObject<HTMLButtonElement | null>;
  onRecordsChange?: (records: PeriodRecord[]) => void;
  today?: string;
}) {
  const [records, setRecords] = useState<PeriodRecord[] | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [editor, setEditor] = useState<EditorState | undefined>(undefined);
  const studioToday = today ?? localDateKey(new Date());
  const studio = records ? buildCycleStudio(records, studioToday) : null;

  const loadRecords = useCallback(() => {
    const health = readPeriodStorageState();
    setStorageError(health.status === 'corrupt');
    setRecords(health.status === 'ok' ? health.records : null);
  }, []);

  useEffect(() => {
    if (!open) {
      setEditor(undefined);
      return;
    }
    loadRecords();
  }, [open, loadRecords]);

  const handleRecordsChange = useCallback((next: PeriodRecord[]) => {
    setRecords(next);
    onRecordsChange?.(next);
  }, [onRecordsChange]);

  const requestClose = useCallback(() => {
    if (editor !== undefined) return;
    onClose();
  }, [editor, onClose]);

  if (!open) return null;

  return (
    <>
      <CalendarPanel
        title="Selene"
        onClose={requestClose}
        kind="cycle"
        surfaceClassName="selene-popover"
        anchorRef={anchorRef}
        fallbackAnchorRef={fallbackAnchorRef}
      >
        <SeleneView
          studio={studio}
          storageError={storageError}
          onRetry={loadRecords}
          showPredictions={showPredictions}
          onTogglePredictions={onTogglePredictions}
          onEdit={(record) => setEditor({ record, intent: 'edit' })}
          onEnd={(record) => setEditor({ record, intent: 'end' })}
          onBack={requestClose}
          onRecordsChange={handleRecordsChange}
        />
      </CalendarPanel>
      {editor !== undefined && (
        <PeriodRecordSheet
          open
          date={date}
          record={editor.record}
          intent={editor.intent}
          onClose={() => setEditor(undefined)}
          onChanged={handleRecordsChange}
        />
      )}
    </>
  );
}