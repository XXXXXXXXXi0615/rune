import { useEffect } from 'react';
import { flushSemanticActivity, useActivityLedgerStore } from './activityLedgerStore';
import { liveTelemetry } from './liveTelemetry';

/** One read-only bridge. No EventSource, transport control or history promotion. */
export function connectActivityLedgerBridge(): () => void {
  let active = true;
  const observe = () => {
    const state = liveTelemetry.getSnapshot();
    const snapshot = state.current;
    if (!snapshot || snapshot.historical || state.connection !== snapshot.connection || !snapshot.sessionId || !snapshot.turnId) return;
    if (snapshot.connection !== 'running' && snapshot.connection !== 'completed') return;
    const completed = snapshot.connection === 'completed';
    const occurredAt = completed ? snapshot.completedAt : snapshot.startedAt;
    if (occurredAt === undefined || snapshot.startedAt === undefined || occurredAt < snapshot.startedAt) return;
    const identity = JSON.stringify([snapshot.providerId, snapshot.instanceId, snapshot.sessionId, snapshot.turnId]);
    // SHA-256 of the exact source tuple is a stable ID, never UI copy/content.
    void crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity)).then(buffer => {
      if (!active) return;
      const sourceId = Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');
      useActivityLedgerStore.getState().recordSemantic({
        actor: 'agent', surface: 'agent', kind: completed ? 'agent_completed' : 'agent_started',
        sourceId, occurredAt,
        ...(completed ? { durationMs: occurredAt - snapshot.startedAt!, counts: { ...snapshot.activity } } : {}),
      });
    }).catch(() => { /* Optional presentation telemetry never breaks the source owner. */ });
  };
  const unsubscribe = liveTelemetry.subscribe(observe);
  observe();
  return () => { active = false; unsubscribe(); };
}

export function useActivityLedgerLifecycle() {
  useEffect(() => {
    void useActivityLedgerStore.getState().hydrate();
    void flushSemanticActivity();
    const disconnectBridge = connectActivityLedgerBridge();
    const flush = () => { void flushSemanticActivity(); };
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', flush);
    return () => { disconnectBridge(); window.removeEventListener('online', flush); document.removeEventListener('visibilitychange', flush); };
  }, []);
}
