import { useEffect, useRef } from 'react';
import { useUsageStore } from '@/store/useUsageStore';
/** Reference to a canonical transient operation; no copied enforcement state. */
export function useBoundaryWork(kind: string) {
  useUsageStore(s => s.boundaryOperations);
  const id = useRef<string | null>(null);
  useEffect(() => {
    id.current = useUsageStore.getState().beginBoundaryOperation(kind);
    return () => { if (id.current) useUsageStore.getState().finishBoundaryOperation(id.current); };
  }, [kind]);
  return { id: id.current ?? undefined, canSave: () => useUsageStore.getState().allowsBoundaryAction('save', id.current ?? undefined) };
}
