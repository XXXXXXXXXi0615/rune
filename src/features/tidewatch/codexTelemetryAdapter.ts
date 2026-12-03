import type { AgentHistoricalRecord, AgentProviderDescriptor, AgentRuntimeSnapshot, AgentTelemetryAdapter } from './agentRuntimeTelemetry';
import { telemetryId as id, telemetryStamp as stamp, telemetryCount as count } from './agentRuntimeTelemetry';

export const codexProvider: AgentProviderDescriptor = Object.freeze({
  providerId: 'builtin:codex', displayName: 'Codex',
  capabilities: Object.freeze({ liveStatus: true, commandActivity: true,
    // Counts only completed fileChange paths reported by the existing relay.
    fileActivity: true, historicalSessions: true,
    testMetrics: false, approvals: false, modelIdentity: false }),
});
// One configured local relay; sessionId identifies its actual source session.
const identity = { providerId: codexProvider.providerId, instanceId: 'local:codex-relay' };
export const codexTelemetryAdapter: AgentTelemetryAdapter = Object.freeze({
  decode(input: unknown) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    const v = input as Record<string, unknown>;
    if (v.kind === 'heartbeat' && v.version === 1 && stamp(v.updatedAt)) return { kind: 'heartbeat' } as const;
    if (v.version === 1 && v.kind === 'connection' && v.observation === 'persisted-history-only') return { kind: 'disconnect' } as const;
    if (v.historical === true) {
      if (v.provenance !== 'codex-app-server-thread-read' || v.recordStatus !== 'completed' || !id(v.sessionId) || !id(v.turnId) || !stamp(v.observedAt) || !count(v.commandCount) || !count(v.changedFileCount)) return null;
      const record: AgentHistoricalRecord = { ...identity, historical: true, connection: 'completed', sessionId: v.sessionId, turnId: v.turnId, observedAt: v.observedAt, updatedAt: v.observedAt, activity: { commandCount: v.commandCount, changedFileCount: v.changedFileCount } };
      return { kind: 'history', record } as const;
    }
    if (v.source !== 'codex-app-server' || v.ownership !== 'relay-owned' || v.historical !== false || !stamp(v.updatedAt)) return null;
    if (!['ready','running','completed','disconnected'].includes(String(v.connection))) return { kind: 'invalid-connection' } as const;
    if (v.threadId !== undefined && !id(v.threadId) || v.turnId !== undefined && !id(v.turnId)) return null;
    if (v.connection !== 'disconnected' && !id(v.threadId)) return null;
    if (['running','completed'].includes(String(v.connection)) && (!id(v.turnId) || !stamp(v.startedAt))) return null;
    if (v.connection === 'completed' && (!stamp(v.completedAt) || Number(v.completedAt) < Number(v.startedAt))) return null;
    const a = v.activity as Record<string, unknown> | undefined;
    if (a && (typeof a !== 'object' || (a.commandCount !== undefined && !count(a.commandCount)) || (a.changedFileCount !== undefined && !count(a.changedFileCount)))) return null;
    const snapshot: AgentRuntimeSnapshot = { ...identity, historical: false, connection: v.connection as AgentRuntimeSnapshot['connection'], updatedAt: v.updatedAt };
    if (id(v.threadId)) snapshot.sessionId = v.threadId;
    if (id(v.turnId)) snapshot.turnId = v.turnId;
    if (stamp(v.startedAt)) snapshot.startedAt = v.startedAt;
    if (stamp(v.completedAt)) snapshot.completedAt = v.completedAt;
    if (a && (count(a.commandCount) || count(a.changedFileCount))) {
      snapshot.activity = {};
      if (count(a.commandCount)) snapshot.activity.commandCount = a.commandCount;
      if (count(a.changedFileCount)) snapshot.activity.changedFileCount = a.changedFileCount;
    }
    return { kind: 'snapshot', snapshot } as const;
  },
});
