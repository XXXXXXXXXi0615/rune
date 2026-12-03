import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useCheckInStore } from '@/features/tideclock/useCheckInStore';
import { useAgentActivityStore } from '@/features/agentActivity/agentActivityState';
import { useAppStore } from '@/store/useAppStore';
import { useActivityLedgerStore } from './activityLedgerStore';
import type { TerminalWallpaper } from './terminalWallpaper';
import { resolveUsageModule } from '@/types/usage';

export type TerminalActor = 'user' | 'agent';
export interface TerminalEvent {
  id: string;
  ts: number;
  actor: TerminalActor;
  type: 'open' | 'view' | 'input' | 'checkin' | 'message' | 'tool' | 'note';
  target: string;
  meta?: { heartbeat?: 'visible' | 'hidden'; note?: string };
}

const DAY = 86_400_000;
const changes = new EventTarget();
let database: Promise<IDBDatabase> | undefined;

function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rune-terminal', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('events', { keyPath: 'id' }).createIndex('ts', 'ts');
      request.result.createObjectStore('preferences');
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); database = undefined; };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }).catch(error => { database = undefined; throw error; });
  return database;
}

async function transact<T>(name: 'events' | 'preferences', mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const request = run(tx.objectStore(name));
    tx.oncomplete = () => resolve(request.error ? undefined as T : request.result);
    tx.onabort = () => reject(tx.error ?? request.error);
  });
}

async function readRetentionDays() {
  const saved = await transact<{ retentionDays?: number } | undefined>('preferences', 'readonly', store => store.get('terminal'));
  return saved?.retentionDays === 30 || saved?.retentionDays === 180 ? saved.retentionDays : 90;
}

type StoredTerminalWallpaper = {
  bytes: ArrayBuffer;
  mime: string;
  crop: TerminalWallpaper['crop'];
};

export async function readTerminalWallpaper(): Promise<TerminalWallpaper | undefined> {
  const saved = await transact<StoredTerminalWallpaper | TerminalWallpaper | undefined>(
    'preferences', 'readonly', store => store.get('wallpaper'),
  );
  if (!saved || 'original' in saved) return saved;
  return { original: new Blob([saved.bytes], { type: saved.mime }), crop: saved.crop };
}

export async function writeTerminalWallpaper(wallpaper: TerminalWallpaper) {
  // The bytes and MIME reconstruct the original Blob without WebKit's Blob
  // structured-clone dependency. Crop stays alongside the original in one record.
  const record: StoredTerminalWallpaper = {
    bytes: await wallpaper.original.arrayBuffer(),
    mime: wallpaper.original.type,
    crop: wallpaper.crop,
  };
  await transact('preferences', 'readwrite', store => store.put(record, 'wallpaper'));
}

export async function resetTerminalWallpaper() {
  await transact('preferences', 'readwrite', store => store.delete('wallpaper'));
}

async function pruneEvents(days: number, now = Date.now()) {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('events', 'readwrite');
    const request = tx.objectStore('events').index('ts').openCursor(IDBKeyRange.upperBound(now - days * DAY, true));
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) { cursor.delete(); cursor.continue(); }
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

export async function readTerminalEvents(since = 0): Promise<TerminalEvent[]> {
  const retentionDays = await readRetentionDays();
  const first = Math.max(since, Date.now() - retentionDays * DAY);
  return transact('events', 'readonly', store => store.index('ts').getAll(IDBKeyRange.lowerBound(first)));
}

export function onTerminalEventsChanged(refresh: () => void) {
  changes.addEventListener('change', refresh);
  return () => changes.removeEventListener('change', refresh);
}

let lastCleanup = 0;
async function appendEvent(event: TerminalEvent) {
  await transact('events', 'readwrite', store => {
    const request = store.add(event);
    request.onerror = error => {
      if (request.error?.name === 'ConstraintError') { error.preventDefault(); error.stopPropagation(); }
    };
    return request;
  });
  changes.dispatchEvent(new Event('change'));
  if (event.ts - lastCleanup < DAY) return;
  lastCleanup = event.ts;
  try {
    const retentionDays = await readRetentionDays();
    await pruneEvents(retentionDays, event.ts);
  } catch {
    lastCleanup = 0;
  }
}

export async function addTerminalNote(text: string) {
  const note = text.trim().slice(0, 500);
  if (!note) return;
  await appendEvent({ id: crypto.randomUUID(), ts: Date.now(), actor: 'user', type: 'note', target: 'terminal', meta: { note } });
}

export function terminalPresence(lastVisible: number | undefined, now: number) {
  if (lastVisible === undefined) return 'offline';
  const minutes = Math.max(0, now - lastVisible) / 60_000;
  if (minutes < 2) return 'online';
  if (minutes < 15) return 'idle';
  return minutes < 120 ? 'away' : 'offline';
}

function observeDomainEvents() {
  const mountedAt = Date.now();
  const append = (event: TerminalEvent) => {
    if (Number.isFinite(event.ts) && event.ts >= mountedAt) void appendEvent(event).catch(() => {});
  };
  const checkins = useCheckInStore.subscribe((state, previous) => {
    if (state.records === previous.records) return;
    const old = new Map(previous.records.map(record => [record.id, record.clockInAt]));
    for (const record of state.records) {
      if (record.kind !== 'clock_in' || !record.clockInAt || old.get(record.id) === record.clockInAt) continue;
      append({ id: `checkin:${record.id}`, ts: Date.parse(record.clockInAt), actor: 'user', type: 'checkin', target: 'daily-checkin' });
    }
  });
  const text = useActivityLedgerStore.subscribe((state, previous) => {
    if (state.pendingSemantic === previous.pendingSemantic) return;
    const known = new Set(previous.pendingSemantic.map(event => event.id));
    for (const event of state.pendingSemantic) {
      if (event.kind !== 'text_committed' || known.has(event.id)) continue;
      append({ id: `input:${event.id}`, ts: event.occurredAt, actor: 'user', type: 'input', target: event.surface === 'chat' ? 'chat' : 'stash' });
    }
  });
  const chat = useAppStore.subscribe((state, previous) => {
    if (state.conversations === previous.conversations) return;
    const old = new Map(previous.conversations.map(conversation => [conversation.id, conversation.messages]));
    for (const conversation of state.conversations) {
      const prior = old.get(conversation.id);
      if (prior === conversation.messages) continue;
      const known = new Set(prior?.filter(message => message.deliveryStatus !== 'sending' && message.deliveryStatus !== 'failed').map(message => message.id));
      for (const message of conversation.messages) {
        if (known.has(message.id) || (message.sender !== 'me' && message.sender !== 'assistant') || message.ephemeral
          || message.deliveryStatus === 'sending' || message.deliveryStatus === 'failed' || message.revoked
          || message.deletedAt || message.deletedForSelfAt || message.deletedForAllAt) continue;
        append({ id: `message:${message.id}`, ts: Date.parse(message.time), actor: message.sender === 'me' ? 'user' : 'agent', type: 'message', target: 'chat' });
      }
    }
  });
  const tools = useAgentActivityStore.subscribe((state, previous) => {
    if (state.activeToolIds === previous.activeToolIds) return;
    for (const tool of state.activeToolIds) {
      if (!previous.activeToolIds.includes(tool)) append({
        id: crypto.randomUUID(), ts: Date.now(), actor: 'agent', type: 'tool', target: 'agent',
      });
    }
  });
  return () => { checkins(); text(); chat(); tools(); };
}

/** Unlocked app only. Store module IDs, never full URLs or content. */
export function TerminalEventRecorder() {
  const { pathname } = useLocation();
  const target = pathname === '/tidewatch' ? 'terminal' : resolveUsageModule(pathname);
  const previousPath = useRef<string | undefined>(undefined);
  const routeTarget = useRef(target);
  useEffect(observeDomainEvents, []);
  useEffect(() => {
    routeTarget.current = target;
    if (previousPath.current === pathname || document.visibilityState !== 'visible') return;
    const type = previousPath.current === undefined ? 'open' : 'view';
    previousPath.current = pathname;
    void appendEvent({ id: crypto.randomUUID(), ts: Date.now(), actor: 'user', type, target }).catch(() => {});
  }, [pathname, target]);

  useEffect(() => {
    const heartbeat = () => {
      const visible = document.visibilityState === 'visible';
      void appendEvent({
        id: crypto.randomUUID(), ts: Date.now(), actor: 'user', type: 'view', target: routeTarget.current,
        meta: { heartbeat: visible ? 'visible' : 'hidden' },
      }).catch(() => {});
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') heartbeat();
    }, 30_000);
    document.addEventListener('visibilitychange', heartbeat);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', heartbeat);
    };
  }, []);
  return null;
}
