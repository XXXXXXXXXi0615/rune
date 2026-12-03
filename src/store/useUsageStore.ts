import { deriveEnforcement, permitsBoundaryAction, type BoundaryOperation, type BoundaryCapability } from '@/features/usage/usageEnforcement';
import { create } from 'zustand';
import { persist, type PersistStorage } from 'zustand/middleware';
import type { UsageSession, DailyUsageRecord, UsageLockSettings, UsageModuleId, TemporaryExtensionGrantResult, UsageEvent } from '@/types/usage';
import { resolveUsageModule } from '@/types/usage';
import { toLocalDateString, isLocalDateKey } from '@/utils/date';
import { makeId, splitSessionAcrossMidnight, projectUsageRecords } from '@/utils/usageSplit';
import { initialBoundary, validBoundary, validRules, object, lockPresentation, reconcileBoundary, changeRules, boundaryDecision, localMidnightAfter, EXTENSION_REASONS, type BoundaryState, type BoundaryRuleInput, type ExtensionReason } from '@/features/usage/usageBoundary';

type Durability = 'ready' | 'failed' | 'corrupt' | 'unsupported' | 'unavailable';
interface UsagePrivateState {
  currentSession: UsageSession | null; isTracking: boolean;
  sessions: UsageSession[]; dailyRecords: DailyUsageRecord[];
  /** Compatibility presentation derived exclusively from boundary.rules; not persisted. */
  lockSettings: UsageLockSettings;
  temporaryExtensionMinutes: number; extensionExpiresAt: number; extensionGrantedDateKey?: string; passwordBypassExpiresAt: number;
  usageEvents: UsageEvent[]; eventHistoryStartedAt: number; lockEpisodeActive: boolean;
  boundary: BoundaryState; durability: Durability; boundaryOperations: BoundaryOperation[];
}
interface UsageActions {
  getEnforcement: () => ReturnType<typeof deriveEnforcement>;
  beginBoundaryOperation: (kind: string, phase?: BoundaryOperation['phase']) => string | null;
  finishBoundaryOperation: (id: string) => void;
  allowsBoundaryAction: (capability: BoundaryCapability, id?: string) => boolean;
  startSession: (moduleId: UsageModuleId) => string; pauseSession: () => void; resumeSession: () => string; closeSession: () => void;
  switchModule: (moduleId: UsageModuleId) => void; stopTracking: () => void; startTracking: () => void;
  checkpointUsage: () => void; reconcileUsage: () => void;
  requestBoundaryRules: (rules: BoundaryRuleInput) => boolean; cancelPendingRuleChange: () => boolean;
  beginEmergencyExtension: (reason: ExtensionReason) => string | null;
  confirmEmergencyExtension: (requestId: string) => Promise<TemporaryExtensionGrantResult>;
  setLockSettings: (patch: Partial<UsageLockSettings>) => void;
  grantTemporaryExtension: () => Promise<TemporaryExtensionGrantResult>;
  grantPasswordBypass: () => void; clearExtension: () => void;
  getTodayTotalMs: () => number; getTodayRecord: () => DailyUsageRecord | undefined;
  getBoundaryDecision: () => ReturnType<typeof boundaryDecision> | 'durability-unavailable';
  isLocked: () => boolean; recordLockTriggered: () => Promise<boolean>;
}
export type UsageStore = UsagePrivateState & UsageActions;
interface UsagePersisted {
  sessions: UsageSession[]; dailyRecords: DailyUsageRecord[]; usageEvents: UsageEvent[]; eventHistoryStartedAt: number; lockEpisodeActive: boolean; boundary: BoundaryState;
}
const safeMs = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
function validHistory(s: Record<string, any>) {
  return (s.sessions === undefined || Array.isArray(s.sessions) && s.sessions.every((v: any) => object(v) && typeof v.id === 'string' && typeof v.moduleId === 'string' && safeMs(v.startedAt) && safeMs(v.endedAt) && v.endedAt >= v.startedAt && isLocalDateKey(v.dateKey)))
    && (s.dailyRecords === undefined || Array.isArray(s.dailyRecords) && s.dailyRecords.every((v: any) => object(v) && isLocalDateKey(v.dateKey) && safeMs(v.totalDurationMs) && object(v.moduleDurationsMs) && Object.values(v.moduleDurationsMs).every(safeMs)))
    && (s.usageEvents === undefined || Array.isArray(s.usageEvents) && s.usageEvents.every((v: any) => object(v) && typeof v.id === 'string' && ['lock_triggered', 'extension_granted'].includes(v.type) && safeMs(v.occurredAt) && isLocalDateKey(v.dateKey)));
}
export function migrateUsageState(persisted: unknown, now = Date.now()): UsagePersisted {
  if (!object(persisted) || !validHistory(persisted)) throw new Error('Invalid Usage history');
  const state = persisted;
  let boundary: BoundaryState;
  if (state.boundary !== undefined) {
    if (!validBoundary(state.boundary)) throw new Error('Invalid Boundary state');
    boundary = state.boundary;
  } else {
    const settings = state.lockSettings;
    if (settings !== undefined && (!object(settings) || typeof settings.enabled !== 'boolean' || !Number.isInteger(settings.dailyLimitMinutes) || settings.dailyLimitMinutes < 1 || settings.dailyLimitMinutes > 1440 || typeof settings.allowTemporaryExtension !== 'boolean')) throw new Error('Invalid legacy rules');
    boundary = initialBoundary(now, settings);
    // Archive exact legacy fields, never re-label a 10-minute grant as a new grant.
    const legacy: Record<string, unknown> = { disposition: 'expired-on-v2-migration', migratedAt: now };
    for (const key of ['lockSettings', 'temporaryExtensionMinutes', 'extensionExpiresAt', 'extensionGrantedDateKey', 'passwordBypassExpiresAt']) if (key in state) legacy[key] = state[key];
    boundary.legacy = legacy;
    const today = toLocalDateString(new Date(now));
    const activeLegacy = (safeMs(state.extensionExpiresAt) && state.extensionExpiresAt > now) || (safeMs(state.passwordBypassExpiresAt) && state.passwordBypassExpiresAt > now);
    const day = activeLegacy ? today : isLocalDateKey(state.extensionGrantedDateKey) ? state.extensionGrantedDateKey : null;
    if (day) {
      boundary.extension = { dateKey: day, grantedAt: null, expiresAt: safeMs(state.extensionExpiresAt) ? state.extensionExpiresAt : 0, reason: null, source: 'legacy-retired', used: true };
      boundary.extensionHistory = [boundary.extension];
    }
  }
  return { sessions: state.sessions ?? [], dailyRecords: state.dailyRecords ?? [], usageEvents: state.usageEvents ?? [], eventHistoryStartedAt: safeMs(state.eventHistoryStartedAt) ? state.eventHistoryStartedAt : now, lockEpisodeActive: state.lockEpisodeActive === true, boundary };
}
function compatibility(boundary: BoundaryState) {
  const ext = boundary.extension;
  return { lockSettings: lockPresentation(boundary.rules), temporaryExtensionMinutes: ext?.source === 'boundary' ? 15 : 0,
    extensionExpiresAt: ext?.source === 'boundary' ? ext.expiresAt : 0, extensionGrantedDateKey: ext?.dateKey, passwordBypassExpiresAt: 0 };
}
interface UsageEnvironment { storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>; now?: () => number; monotonic?: () => number }
/** Factory supplies isolated tests; production exports exactly one canonical instance. */
export function createUsageStore(environment: UsageEnvironment = {}) {
  const now = environment.now ?? (() => Date.now());
  const monotonic = environment.monotonic ?? (() => performance.now());
  const initial = initialBoundary(now());
  let storageStatus: Durability = 'ready';
  let storageWritable = true;
  let store: ReturnType<typeof build> | undefined;
  let sample: { wall: number; mono: number } | null = null;
  const rawStorage = () => environment.storage ?? localStorage;
  const status = (value: Durability) => {
    storageStatus = value;
    if (store && store.getState().durability !== value) store.setState({ durability: value });
  };
  const storage: PersistStorage<UsagePersisted> = {
    getItem(key) {
      try {
        const raw = rawStorage().getItem(key);
        if (raw === null) return null;
        let envelope: unknown;
        try { envelope = JSON.parse(raw); } catch { storageWritable = false; status('corrupt'); return null; }
        if (!object(envelope) || !object(envelope.state)) { storageWritable = false; status('corrupt'); return null; }
        if (![0, 1, 2].includes(envelope.version ?? 0)) { storageWritable = false; status('unsupported'); return null; }
        if (envelope.version === 2 && (!validBoundary(envelope.state.boundary) || !Array.isArray(envelope.state.sessions) || !Array.isArray(envelope.state.dailyRecords))) { storageWritable = false; status('corrupt'); return null; }
        try { migrateUsageState(envelope.state, now()); } catch { storageWritable = false; status('corrupt'); return null; }
        return { state: envelope.state as UsagePersisted, version: envelope.version ?? 0 };
      } catch { storageWritable = false; status('unavailable'); return null; }
    },
    setItem(key, value) {
      if (!storageWritable || store && !store.getState().isTracking) return;
      try { rawStorage().setItem(key, JSON.stringify(value)); }
      catch { status('failed'); }
    },
    // No destructive reset API is offered for quarantined data.
    removeItem() {},
  };
  function build() { return create<UsageStore>()(persist((set, get) => {
    const commitBoundary = (boundary: BoundaryState, extra: Partial<UsagePrivateState> = {}) => {
      const before = get().boundary.transitions;
      set({ boundary, ...compatibility(boundary), ...extra });
      if (get().durability !== 'ready' || boundary.clock.integrity !== 'ok') return;
      for (const channel of ['daily', 'continuous'] as const) {
        const previous = before[channel], next = boundary.transitions[channel];
        if (!next || next.level === 0) continue;
        const oldLevel = previous?.key === next.key ? previous.level : 0;
        for (const level of [50, 75, 90, 100]) if (oldLevel < level && next.level >= level && typeof window !== 'undefined')
          window.dispatchEvent(new CustomEvent('rune:boundary-transition', { detail: { channel, identity: next.key, level } }));
      }
    };
    const todayTotal = (at = now()) => projectUsageRecords(get().dailyRecords, get().currentSession, at).find(r => r.dateKey === toLocalDateString(new Date(at)))?.totalDurationMs ?? 0;
    const reconcile = () => {
      if (!get().isTracking) return;
      const s = get(); const time = now();
      const boundary = reconcileBoundary(s.boundary, time, todayTotal(Math.max(time, s.boundary.clock.lastAcceptedAt)));
      commitBoundary(boundary);
    };
    const confirmInterval = (keepActive: boolean) => {
      const s = get(), time = now(), mono = monotonic(), session = s.currentSession;
      if (!s.isTracking && !session) return;
      const anomaly = time < s.boundary.clock.lastAcceptedAt || sample && Math.abs((time - sample.wall) - (mono - sample.mono)) > 2000;
      if (anomaly) {
        sample = null;
        commitBoundary({ ...s.boundary, clock: { ...s.boundary.clock, integrity: 'clock-anomaly' }, episode: { ...s.boundary.episode, activeSince: null },
          checkpoint: { ...s.boundary.checkpoint, active: false, unknownInterval: session ? { since: session.startedAt, observedAt: Math.max(time, s.boundary.clock.lastAcceptedAt) } : s.boundary.checkpoint.unknownInterval } }, { currentSession: null });
        return;
      }
      let records = s.dailyRecords, sessions = s.sessions;
      if (session && time > session.startedAt) {
        records = projectUsageRecords(records, session, time);
        const parts = splitSessionAcrossMidnight([], session, session.startedAt, time);
        const previous = sessions.at(-1), first = parts[0];
        if (previous && first && previous.id === first.id && previous.endedAt === first.startedAt && previous.dateKey === first.dateKey) {
          sessions = [...sessions.slice(0, -1), { ...previous, endedAt: first.endedAt }, ...parts.slice(1)];
        } else sessions = [...sessions, ...parts];
      }
      const episode = { ...s.boundary.episode, accruedMs: s.boundary.episode.accruedMs + (s.boundary.episode.activeSince === null ? 0 : Math.max(0, time - s.boundary.episode.activeSince)), activeSince: null };
      let boundary = reconcileBoundary({ ...s.boundary, episode, checkpoint: { ...s.boundary.checkpoint, confirmedAt: time, active: false } }, time, records.find(r => r.dateKey === toLocalDateString(new Date(time)))?.totalDurationMs ?? 0);
      const active = keepActive && !!session && boundaryDecision(boundary, todayTotal(time), time) === 'eligible';
      boundary = { ...boundary, episode: { ...boundary.episode, activeSince: active ? time : null }, checkpoint: { ...boundary.checkpoint, active } };
      sample = active ? { wall: time, mono } : null;
      commitBoundary(boundary, { sessions, dailyRecords: records, currentSession: active ? { ...session!, id: session!.id, startedAt: time, dateKey: toLocalDateString(new Date(time)) } : null });
    };
    const safeMutation = () => {
      if (!get().isTracking || get().durability !== 'ready') return false;
      if (get().currentSession) confirmInterval(true);
      else reconcile();
      return get().boundary.clock.integrity === 'ok' && get().durability === 'ready';
    };
    return {
      currentSession: null, isTracking: false, sessions: [], dailyRecords: [], usageEvents: [], eventHistoryStartedAt: now(), lockEpisodeActive: false,
      boundary: initial, durability: storageStatus, boundaryOperations: [], ...compatibility(initial),
      getEnforcement: () => {
        const s = get(), time = now(), day = s.boundary.clock.localDate;
        const confirmed = s.dailyRecords.find(r => r.dateKey === day)?.totalDurationMs ?? 0;
        return deriveEnforcement(s.boundary, confirmed, time, s.durability, s.boundaryOperations);
      },
      beginBoundaryOperation(kind, phase = 'draft') {
        if (!get().allowsBoundaryAction('new-work')) return null;
        const id = makeId(); set({ boundaryOperations: [...get().boundaryOperations, { id, kind, phase }] }); return id;
      },
      finishBoundaryOperation(id) { set({ boundaryOperations: get().boundaryOperations.filter(o => o.id !== id) }); },
      allowsBoundaryAction: (capability, id) => permitsBoundaryAction(get().getEnforcement(), capability, get().boundaryOperations.find(o => o.id === id)),
      checkpointUsage: () => { if (get().currentSession) confirmInterval(true); else reconcile(); },
      reconcileUsage: reconcile,
      startSession(moduleId) {
        if (!get().isTracking) return '';
        if (get().currentSession) confirmInterval(false);
        reconcile();
        if (get().getBoundaryDecision() !== 'eligible') return '';
        const time = now(), id = makeId(), s = get();
        sample = { wall: time, mono: monotonic() };
        commitBoundary({ ...s.boundary, episode: { ...s.boundary.episode, activeSince: time }, checkpoint: { ...s.boundary.checkpoint, confirmedAt: time, active: true } }, { currentSession: { id, moduleId, startedAt: time, dateKey: toLocalDateString(new Date(time)) } });
        return id;
      },
      pauseSession: () => confirmInterval(false), closeSession: () => confirmInterval(false),
      resumeSession() { if (!get().isTracking) return ''; return get().currentSession?.id ?? get().startSession(resolveUsageModule(window.location.pathname)); },
      switchModule(moduleId) { if (!get().isTracking) return; confirmInterval(false); get().startSession(moduleId); },
      stopTracking() { confirmInterval(false); set({ isTracking: false }); },
      startTracking() { if (get().isTracking) return; set({ isTracking: true }); if (document.visibilityState === 'visible' && document.hasFocus()) get().startSession(resolveUsageModule(window.location.pathname)); },
      requestBoundaryRules(rules) { if (!validRules(rules) || !safeMutation()) return false; const changed = changeRules(get().boundary, rules, now()); commitBoundary(reconcileBoundary(changed, now(), todayTotal())); if (get().getBoundaryDecision() !== 'eligible') confirmInterval(false); return get().durability === 'ready'; },
      cancelPendingRuleChange() { if (!safeMutation()) return false; commitBoundary({ ...get().boundary, pendingRuleChange: null }); return get().durability === 'ready'; },
      setLockSettings(patch) {
        const s = get(); const mapped = { ...s.lockSettings, ...patch };
        get().requestBoundaryRules({ ...s.boundary.rules, dailyLimitMinutes: mapped.enabled ? mapped.dailyLimitMinutes : null, emergencyExtensionPolicy: { ...s.boundary.rules.emergencyExtensionPolicy, enabled: mapped.allowTemporaryExtension } });
      },
      beginEmergencyExtension(reason) {
        if (!EXTENSION_REASONS.includes(reason) || !safeMutation()) return null;
        const s = get(), time = now(), dateKey = toLocalDateString(new Date(time));
        if (!s.boundary.rules.emergencyExtensionPolicy.enabled || s.boundary.extension?.dateKey === dateKey || s.getBoundaryDecision() !== 'daily-limit') return null;
        if (s.boundary.extensionRequest?.dateKey === dateKey) return s.boundary.extensionRequest.id;
        const id = makeId(); commitBoundary({ ...s.boundary, extensionRequest: { id, dateKey, requestedAt: time, confirmAfter: time + 30_000, reason } }); return get().durability === 'ready' ? id : null;
      },
      async confirmEmergencyExtension(requestId) {
        const grant = async (): Promise<TemporaryExtensionGrantResult> => {
          if (!get().isTracking) return { ok: false, reason: 'integrity-unavailable' };
          if (!safeMutation()) return { ok: false, reason: 'integrity-unavailable' };
          const s = get(), time = now(), day = toLocalDateString(new Date(time)), req = s.boundary.extensionRequest;
          if (!s.boundary.rules.emergencyExtensionPolicy.enabled) return { ok: false, reason: 'not-allowed' };
          if (s.boundary.extension?.dateKey === day) return { ok: false, reason: 'already-used-today' };
          if (!req || req.id !== requestId || req.dateKey !== day || time < req.confirmAfter) return { ok: false, reason: 'confirmation-required' };
          if (s.getBoundaryDecision() !== 'daily-limit') return { ok: false, reason: 'not-at-limit' };
          const expiresAt = Math.min(time + 900_000, localMidnightAfter(day));
          const ext = { dateKey: day, grantedAt: time, expiresAt, reason: req.reason, source: 'boundary' as const, used: true as const };
          commitBoundary({ ...s.boundary, extension: ext, extensionRequest: null, extensionHistory: [...s.boundary.extensionHistory, ext] }, { lockEpisodeActive: false, usageEvents: [...s.usageEvents, { id: makeId(), type: 'extension_granted', occurredAt: time, dateKey: day, extensionMinutes: 15 }] });
          return get().durability === 'ready' ? { ok: true, expiresAt } : { ok: false, reason: 'integrity-unavailable' };
        };
        return typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('lunartide-usage-extension-grant-v1', { mode: 'exclusive' }, grant) : grant();
      },
      grantTemporaryExtension: async () => ({ ok: false, reason: 'confirmation-required' }),
      grantPasswordBypass() { /* Retired compatibility call: never changes rules or grants. */ },
      clearExtension() { if (!safeMutation()) return; const s = get(); if (s.boundary.extension?.source === 'boundary') commitBoundary({ ...s.boundary, extension: { ...s.boundary.extension, expiresAt: now() } }); },
      getTodayTotalMs: () => todayTotal(Math.max(now(), get().boundary.clock.lastAcceptedAt)),
      getTodayRecord: () => { const time = Math.max(now(), get().boundary.clock.lastAcceptedAt); return projectUsageRecords(get().dailyRecords, get().currentSession, time).find(r => r.dateKey === toLocalDateString(new Date(time))); },
      getBoundaryDecision: () => get().durability !== 'ready' ? 'durability-unavailable' : now() < get().boundary.clock.lastAcceptedAt ? 'integrity-unavailable' : boundaryDecision(get().boundary, get().getTodayTotalMs(), now()),
      // The pre-existing gate remains a daily-only compatibility surface, not final Guard UI.
      isLocked: () => get().getEnforcement().reason === 'dailyLimitReached',
      async recordLockTriggered() {
        const s = get(); if (!s.isTracking || !s.isLocked()) return false;
        const day = toLocalDateString(new Date(now())); const latest = [...s.usageEvents].reverse().find(e => e.type === 'lock_triggered');
        if (s.lockEpisodeActive && latest?.dateKey === day) return false;
        set({ lockEpisodeActive: true, usageEvents: [...s.usageEvents, { id: makeId(), type: 'lock_triggered', occurredAt: now(), dateKey: day, dailyUsageMs: s.getTodayTotalMs(), dailyLimitMinutes: s.lockSettings.dailyLimitMinutes }] }); return true;
      },
    };
  }, {
    name: 'lunartide-usage', version: 2, storage,
    migrate: persisted => migrateUsageState(persisted, now()),
    merge(persisted, current) {
      if (!persisted) return { ...current, durability: storageStatus };
      const loaded = migrateUsageState(persisted, now());
      const sameActive = !!current.currentSession && current.boundary.checkpoint.confirmedAt === loaded.boundary.checkpoint.confirmedAt;
      let boundary = loaded.boundary;
      if (sameActive) boundary = { ...boundary, episode: current.boundary.episode };
      else {
        if (boundary.checkpoint.active) boundary = { ...boundary, episode: { ...boundary.episode, activeSince: null }, checkpoint: { ...boundary.checkpoint, active: false, unknownInterval: { since: boundary.checkpoint.confirmedAt, observedAt: Math.max(now(), boundary.clock.lastAcceptedAt) } } };
        boundary = reconcileBoundary(boundary, now(), loaded.dailyRecords.find(r => r.dateKey === toLocalDateString(new Date(Math.max(now(), boundary.clock.lastAcceptedAt))))?.totalDurationMs ?? 0);
      }
      return { ...current, ...loaded, boundary, ...compatibility(boundary), durability: storageStatus, currentSession: sameActive ? current.currentSession : null };
    },
    partialize: s => ({ sessions: s.sessions, dailyRecords: s.dailyRecords, usageEvents: s.usageEvents, eventHistoryStartedAt: s.eventHistoryStartedAt, lockEpisodeActive: s.lockEpisodeActive,
      boundary: { ...s.boundary, episode: { ...s.boundary.episode, activeSince: null } } }),
  })); }
  store = build();
  return store;
}
export const useUsageStore = createUsageStore();
