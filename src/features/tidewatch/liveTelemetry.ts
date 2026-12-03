// Sole read-only production owner. Source protocol decoding stays in the adapter.
import type { AgentConnection, AgentHistoricalRecord, AgentRuntimeSnapshot, AgentTelemetryEvent } from './agentRuntimeTelemetry';
import { telemetryId as id, telemetryStamp as stamp, telemetryCount as count } from './agentRuntimeTelemetry';
import { defaultAgentProvider } from './agentProviderRegistry';
export type LiveConnection = AgentConnection;
export type LiveSnapshot = AgentRuntimeSnapshot;
export type HistoricalRecord = AgentHistoricalRecord;
interface TelemetryState { providerId: string; connection: LiveConnection; current: LiveSnapshot | null; history: HistoricalRecord[] }
const identityKey = (s: AgentRuntimeSnapshot) => JSON.stringify([s.providerId, s.instanceId, s.sessionId, s.turnId]);
function cleanSnapshot(v: AgentRuntimeSnapshot): AgentRuntimeSnapshot | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  if (!id(v.providerId) || !id(v.instanceId) || !stamp(v.updatedAt) || !['disconnected','ready','running','completed'].includes(v.connection)) return null;
  if (v.sessionId !== undefined && !id(v.sessionId) || v.turnId !== undefined && !id(v.turnId)) return null;
  if (v.startedAt !== undefined && !stamp(v.startedAt) || v.completedAt !== undefined && !stamp(v.completedAt)) return null;
  const a = v.activity;
  if (a && (a.commandCount !== undefined && !count(a.commandCount) || a.changedFileCount !== undefined && !count(a.changedFileCount))) return null;
  const next: AgentRuntimeSnapshot = { providerId: v.providerId, instanceId: v.instanceId, connection: v.connection, updatedAt: v.updatedAt, historical: v.historical };
  if (id(v.sessionId)) next.sessionId = v.sessionId;
  if (id(v.turnId)) next.turnId = v.turnId;
  if (stamp(v.startedAt)) next.startedAt = v.startedAt;
  if (stamp(v.completedAt)) next.completedAt = v.completedAt;
  if (a) { next.activity = {}; if (count(a.commandCount)) next.activity.commandCount = a.commandCount; if (count(a.changedFileCount)) next.activity.changedFileCount = a.changedFileCount; }
  return next;
}
export function createTelemetryOwner() {
  let state: TelemetryState = { providerId: defaultAgentProvider.descriptor.providerId, connection: 'disconnected', current: null, history: [] };
  let sourceLost = false;
  const retired = new Set<string>();
  const listeners = new Set<() => void>();
  const publish = (next: TelemetryState) => { state = next; listeners.forEach(fn => fn()); };
  const retire = (key: string) => { retired.add(key); if (retired.size > 200) retired.delete(retired.values().next().value!); };
  return {
    getSnapshot: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    disconnect() { publish({ ...state, connection: 'disconnected' }); },
    receive(input: unknown): boolean {
      const event = defaultAgentProvider.adapter.decode(input);
      return event ? this.receiveNormalized(event) : false;
    },
    receiveNormalized(event: AgentTelemetryEvent): boolean {
      if (event.kind === 'heartbeat') return true;
      if (event.kind === 'disconnect') { this.disconnect(); return true; }
      if (event.kind === 'invalid-connection') { this.disconnect(); return false; }
      if (event.kind === 'history') {
        const v = event.record;
        const clean = cleanSnapshot(v);
        if (!clean || v.historical !== true || v.connection !== 'completed' || !id(v.sessionId) || !id(v.turnId) || !stamp(v.observedAt)) return false;
        const record: AgentHistoricalRecord = { ...clean, historical: true, connection: 'completed', sessionId: v.sessionId, turnId: v.turnId, observedAt: v.observedAt };
        publish({ ...state, history: [...state.history.filter(r => identityKey(r) !== identityKey(record)), record].slice(-50) }); return true;
      }
      const next = cleanSnapshot(event.snapshot);
      if (!next || next.historical !== false) return false;
      const old = state.current;
      const key = identityKey(next);
      if (retired.has(key) || old && next.updatedAt < old.updatedAt) return true;
      if (sourceLost && next.connection !== 'ready' && next.connection !== 'disconnected') return true;
      if (old?.connection === 'completed' && identityKey(old) === key && next.connection === 'running') return true;
      if (old?.turnId && identityKey(old) !== key) retire(identityKey(old));
      sourceLost = next.connection === 'disconnected';
      publish({ ...state, providerId: next.providerId, connection: next.connection, current: next }); return true;
    },
  };
}
export const liveTelemetry = createTelemetryOwner();
let stream: EventSource | null = null, users = 0;
let watchdog: ReturnType<typeof setInterval> | undefined, reconnect: ReturnType<typeof setTimeout> | undefined;
let documentLeaving = false;
function closeStream() {
  const current = stream;
  stream = null;
  clearInterval(watchdog);
  clearTimeout(reconnect);
  current?.close();
  liveTelemetry.disconnect();
}
function leaveDocument() {
  documentLeaving = true;
  closeStream();
}
function resumeDocument() {
  documentLeaving = false;
  openStream();
}
function openStream() {
  if (!users || documentLeaving || stream || typeof EventSource === 'undefined') return;
  let lastReceipt = Date.now();
  const current = stream = new EventSource('http://127.0.0.1:47832/events');
  const lost = () => {
    if (stream !== current || documentLeaving) return;
    current.close(); stream=null; clearInterval(watchdog); liveTelemetry.disconnect();
    clearTimeout(reconnect); reconnect=setTimeout(openStream,2000);
  };
  current.addEventListener('telemetry', event => {
    if (stream !== current || documentLeaving) return;
    try { if (liveTelemetry.receive(JSON.parse((event as MessageEvent).data))) lastReceipt=Date.now(); else lost(); }
    catch { lost(); }
  });
  current.onerror=lost;
  watchdog=setInterval(() => { if(Date.now()-lastReceipt>15000) lost(); },5000);
}
export function connectLiveTelemetry() {
  if (users++ === 0) {
    documentLeaving = false;
    window.addEventListener('beforeunload', leaveDocument);
    window.addEventListener('pagehide', leaveDocument);
    window.addEventListener('pageshow', resumeDocument);
  }
  openStream();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--users === 0) {
      window.removeEventListener('beforeunload', leaveDocument);
      window.removeEventListener('pagehide', leaveDocument);
      window.removeEventListener('pageshow', resumeDocument);
      closeStream();
    }
  };
}
