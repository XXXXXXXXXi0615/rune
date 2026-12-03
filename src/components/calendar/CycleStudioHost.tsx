import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CycleStudioSheet } from '@/components/calendar/CycleStudioSheet';
import {
  closeCycleStudio,
  getCycleStudioSession,
  loadCyclePredictionsVisible,
  saveCyclePredictionsVisible,
  subscribeCycleStudioSession,
} from '@/features/calendar/cycleStudioSession';

const FALLBACK_SELECTORS = ['button.cycle-entry', '[data-testid="route-status-island"]'];

export function CycleStudioHost({ onRecordsChange }: { onRecordsChange?: () => void } = {}) {
  const session = useSyncExternalStore(subscribeCycleStudioSession, getCycleStudioSession, getCycleStudioSession);
  const [showPredictions, setShowPredictions] = useState(loadCyclePredictionsVisible);
  const anchorRef = useRef<HTMLButtonElement | null>(null);
  const fallbackRef = useRef<HTMLButtonElement | null>(null);
  anchorRef.current = session.anchor;
  fallbackRef.current = FALLBACK_SELECTORS.map(selector => document.querySelector<HTMLButtonElement>(selector)).find(node => node !== null) ?? null;

  useEffect(() => {
    const sync = () => setShowPredictions(loadCyclePredictionsVisible());
    window.addEventListener('cycle-predictions-updated', sync);
    return () => window.removeEventListener('cycle-predictions-updated', sync);
  }, []);

  if (!session.open) return null;

  return (
    <CycleStudioSheet
      open
      onClose={closeCycleStudio}
      date={session.date}
      showPredictions={showPredictions}
      onTogglePredictions={(show) => {
        saveCyclePredictionsVisible(show);
        setShowPredictions(show);
      }}
      anchorRef={anchorRef}
      fallbackAnchorRef={fallbackRef}
      onRecordsChange={() => onRecordsChange?.()}
    />
  );
}
