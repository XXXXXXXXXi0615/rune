/** Read-only telemetry domain. Transport/source protocols do not belong here. */
export type AgentConnection = 'disconnected' | 'ready' | 'running' | 'completed';
export interface AgentProviderCapabilities {
  readonly liveStatus: boolean;
  readonly commandActivity: boolean;
  readonly fileActivity: boolean;
  readonly historicalSessions: boolean;
  readonly testMetrics: boolean;
  readonly approvals: boolean;
  readonly modelIdentity: boolean;
}
export interface AgentProviderDescriptor {
  readonly providerId: string;
  readonly displayName: string;
  readonly capabilities: AgentProviderCapabilities;
}
export interface AgentRuntimeSnapshot {
  providerId: string;
  instanceId: string;
  connection: AgentConnection;
  sessionId?: string;
  turnId?: string;
  startedAt?: number;
  updatedAt: number;
  completedAt?: number;
  activity?: { commandCount?: number; changedFileCount?: number };
  historical: boolean;
}
export interface AgentHistoricalRecord extends AgentRuntimeSnapshot {
  historical: true;
  connection: 'completed';
  sessionId: string;
  turnId: string;
  observedAt: number;
}
export type AgentTelemetryEvent =
  | { kind: 'heartbeat' }
  | { kind: 'disconnect' }
  | { kind: 'snapshot'; snapshot: AgentRuntimeSnapshot }
  | { kind: 'history'; record: AgentHistoricalRecord }
  | { kind: 'invalid-connection' };
export interface AgentTelemetryAdapter {
  decode(input: unknown): AgentTelemetryEvent | null;
}
export const telemetryId = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9._:-]{1,96}$/.test(v);
export const telemetryStamp = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
export const telemetryCount = (v: unknown): v is number => telemetryStamp(v) && Number.isSafeInteger(v);
