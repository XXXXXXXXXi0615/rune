import { DEFAULT_AGENT_ID } from '@/store/agentIdentity';
import { BUILTIN_LUNARIS_ID } from '@/store/useCharacterStore';
import { BUILTIN_FRAME_LABEL, INITIAL_AVATAR_FRAME_SETTINGS, sanitizeSettings, type AvatarFrameSettings } from './avatarFrameMath';

export const AVATAR_FRAME_APPLY_KEY = 'rune.avatarFrameApply.v1';
export const AVATAR_FRAME_APPLY_VERSION = 1;
export const BUILTIN_LIGHTNING_FRAME_ID = 'builtin:lightning';
export const AVATAR_FRAME_APPLY_MAX_JSON = 2_500_000;

export type AvatarFrameSubject = 'user' | { characterId: string };

export interface AvatarFrameOpening {
  maskX: number;
  maskY: number;
  maskRX: number;
  maskRY: number;
}

export interface StoredFrameImage {
  name: string;
  mime: string;
  width: number;
  height: number;
  dataUrl: string;
}

export type StoredAvatarFrame =
  | { id: string; kind: 'builtin'; name: string; opening: AvatarFrameOpening }
  | { id: string; kind: 'custom'; name: string; opening: AvatarFrameOpening; image: StoredFrameImage };

export interface AvatarFrameApplyState {
  version: typeof AVATAR_FRAME_APPLY_VERSION;
  updatedAt: string;
  frames: Record<string, StoredAvatarFrame>;
  assignments: {
    user?: string;
    characters: Record<string, string>;
  };
}

export type ApplySaveResult = 'ok' | 'failed';

const listeners = new Set<() => void>();
let snapshot: AvatarFrameApplyState = emptyState();
let loaded = false;

export function emptyState(updatedAt = ''): AvatarFrameApplyState {
  return { version: AVATAR_FRAME_APPLY_VERSION, updatedAt, frames: {}, assignments: { characters: {} } };
}

export function openingFromSettings(settings: Partial<AvatarFrameSettings> | null | undefined): AvatarFrameOpening {
  const sanitized = sanitizeSettings(settings);
  return { maskX: sanitized.maskX, maskY: sanitized.maskY, maskRX: sanitized.maskRX, maskRY: sanitized.maskRY };
}

export function parseAvatarFrameApply(raw: unknown): AvatarFrameApplyState {
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) as unknown : raw;
    if (!data || typeof data !== 'object') return emptyState();
    const rec = data as Partial<AvatarFrameApplyState>;
    if (rec.version !== AVATAR_FRAME_APPLY_VERSION) return emptyState();
    const frames: Record<string, StoredAvatarFrame> = {};
    if (rec.frames && typeof rec.frames === 'object') {
      for (const [id, value] of Object.entries(rec.frames)) {
        const frame = parseFrame(id, value);
        if (frame) frames[frame.id] = frame;
      }
    }
    const characters: Record<string, string> = {};
    const source = rec.assignments && typeof rec.assignments === 'object' ? rec.assignments : { characters: {} };
    if (source.characters && typeof source.characters === 'object') {
      for (const [characterId, frameId] of Object.entries(source.characters)) {
        if (typeof characterId === 'string' && characterId && typeof frameId === 'string' && frames[frameId]) {
          characters[characterId] = frameId;
        }
      }
    }
    const user = typeof source.user === 'string' && frames[source.user] ? source.user : undefined;
    return {
      version: AVATAR_FRAME_APPLY_VERSION,
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : '',
      frames,
      assignments: { user, characters },
    };
  } catch {
    return emptyState();
  }
}

function parseFrame(fallbackId: string, value: unknown): StoredAvatarFrame | null {
  if (!value || typeof value !== 'object') return null;
  const rec = value as Partial<StoredAvatarFrame> & { image?: unknown };
  const id = typeof rec.id === 'string' && rec.id ? rec.id : fallbackId;
  const name = typeof rec.name === 'string' && rec.name ? rec.name.slice(0, 200) : id;
  const opening = openingFromSettings(rec.opening as Partial<AvatarFrameSettings> | undefined);
  if (rec.kind === 'builtin' || id === BUILTIN_LIGHTNING_FRAME_ID) {
    return { id: BUILTIN_LIGHTNING_FRAME_ID, kind: 'builtin', name: name || '內建閃電頭像框', opening };
  }
  if (rec.kind !== 'custom') return null;
  const image = parseImage(rec.image);
  if (!image) return null;
  return { id, kind: 'custom', name, opening, image };
}

function parseImage(value: unknown): StoredFrameImage | null {
  if (!value || typeof value !== 'object') return null;
  const image = value as Partial<StoredFrameImage>;
  if (typeof image.dataUrl !== 'string' || !image.dataUrl.startsWith('data:image/')) return null;
  if (image.dataUrl.length > AVATAR_FRAME_APPLY_MAX_JSON) return null;
  const mime = image.mime === 'image/webp' || image.mime === 'image/png' ? image.mime : 'image/png';
  return {
    name: String(image.name || 'frame').slice(0, 200),
    mime,
    width: Number.isFinite(Number(image.width)) ? Number(image.width) : 0,
    height: Number.isFinite(Number(image.height)) ? Number(image.height) : 0,
    dataUrl: image.dataUrl,
  };
}

export function loadAvatarFrameApply(storage: Pick<Storage, 'getItem'> = localStorage): AvatarFrameApplyState {
  try {
    return parseAvatarFrameApply(storage.getItem(AVATAR_FRAME_APPLY_KEY));
  } catch {
    return emptyState();
  }
}

function ensureLoaded(storage?: Pick<Storage, 'getItem'>): AvatarFrameApplyState {
  if (!loaded) {
    snapshot = loadAvatarFrameApply(storage ?? (typeof localStorage === 'undefined' ? memoryStorage() : localStorage));
    loaded = true;
  }
  return snapshot;
}

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
  };
}

export function subscribeAvatarFrameApply(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getAvatarFrameApplySnapshot(): AvatarFrameApplyState {
  return ensureLoaded();
}

export function refreshAvatarFrameApplyFromStorage(storage: Pick<Storage, 'getItem'> = localStorage): AvatarFrameApplyState {
  snapshot = loadAvatarFrameApply(storage);
  loaded = true;
  listeners.forEach((listener) => listener());
  return snapshot;
}

function assignedIds(state: AvatarFrameApplyState): Set<string> {
  const ids = new Set<string>();
  if (state.assignments.user) ids.add(state.assignments.user);
  for (const id of Object.values(state.assignments.characters)) ids.add(id);
  return ids;
}

export function pruneUnusedCustomFrames(state: AvatarFrameApplyState): AvatarFrameApplyState {
  const used = assignedIds(state);
  const frames: Record<string, StoredAvatarFrame> = {};
  for (const [id, frame] of Object.entries(state.frames)) {
    if (frame.kind === 'builtin' || used.has(id)) frames[id] = frame;
  }
  return { ...state, frames };
}

export function serializeAvatarFrameApply(state: AvatarFrameApplyState): string {
  return JSON.stringify(state);
}

export function persistAvatarFrameApply(
  state: AvatarFrameApplyState,
  storage: Pick<Storage, 'setItem'> = localStorage,
): ApplySaveResult {
  const attempts = [state, pruneUnusedCustomFrames(state)];
  for (const attempt of attempts) {
    const json = serializeAvatarFrameApply(attempt);
    if (json.length > AVATAR_FRAME_APPLY_MAX_JSON) continue;
    try {
      storage.setItem(AVATAR_FRAME_APPLY_KEY, json);
      snapshot = attempt;
      loaded = true;
      listeners.forEach((listener) => listener());
      return 'ok';
    } catch (error) {
      const quota = error instanceof DOMException && (error.name === 'QuotaExceededError' || error.code === 22);
      if (!quota) return 'failed';
    }
  }
  return 'failed';
}

export function resolveAssignedFrame(
  state: AvatarFrameApplyState,
  subject: AvatarFrameSubject | null | undefined,
): StoredAvatarFrame | null {
  if (!subject) return null;
  const frameId = subject === 'user' ? state.assignments.user : state.assignments.characters[subject.characterId];
  if (!frameId) return null;
  return state.frames[frameId] ?? null;
}

export function frameSubjectForIdentity(input: {
  identityId: string;
  kind?: string;
  isSelf?: boolean;
  characterId?: string;
}): AvatarFrameSubject | null {
  if (input.identityId === 'narrator' || input.kind === 'narrator') return null;
  if (input.identityId === 'self' || input.isSelf) return 'user';
  const characterId = input.characterId
    || (input.identityId === 'lunaris' ? BUILTIN_LUNARIS_ID : input.identityId);
  if (!characterId) return null;
  return { characterId };
}

const COMPANION_PARTNER_IDS = new Set<string>([
  DEFAULT_AGENT_ID,
  'agent',
  'lunaris',
  BUILTIN_LUNARIS_ID,
]);

/** Stable subject for the default companion. Returning a fresh object every call
 *  used to retrigger layout effects in the agent identity card and blank the app. */
export const BUILTIN_LUNARIS_FRAME_SUBJECT: AvatarFrameSubject = { characterId: BUILTIN_LUNARIS_ID };

/** Map the global partner / agent record to a frame subject without inventing LUNARIS for unknown ids. */
export function frameSubjectForPartner(partner?: { id?: string } | null): AvatarFrameSubject | null {
  const id = partner?.id?.trim();
  if (!id || COMPANION_PARTNER_IDS.has(id)) return BUILTIN_LUNARIS_FRAME_SUBJECT;
  if (id === 'self') return 'user';
  if (id.startsWith('character-') || id.startsWith('builtin-')) return { characterId: id };
  return null;
}

/** Moments authors are `user:self` or `agent:<id>`. Unknown agent slugs stay unframed. */
export function frameSubjectForMomentAuthor(authorId: string | null | undefined): AvatarFrameSubject | null {
  if (!authorId) return null;
  if (authorId === 'user:self' || authorId === 'self') return 'user';
  if (authorId.startsWith('agent:')) {
    const rest = authorId.slice('agent:'.length);
    if (rest === 'current' || COMPANION_PARTNER_IDS.has(rest)) return BUILTIN_LUNARIS_FRAME_SUBJECT;
    return frameSubjectForPartner({ id: rest });
  }
  return frameSubjectForPartner({ id: authorId });
}

export function assignFrame(
  state: AvatarFrameApplyState,
  subject: AvatarFrameSubject,
  frame: StoredAvatarFrame,
  updatedAt = new Date().toISOString(),
): AvatarFrameApplyState {
  const frames = { ...state.frames, [frame.id]: frame };
  const assignments = subject === 'user'
    ? { ...state.assignments, user: frame.id }
    : { ...state.assignments, characters: { ...state.assignments.characters, [subject.characterId]: frame.id } };
  return { version: 1, updatedAt, frames, assignments };
}

export function clearAssignment(
  state: AvatarFrameApplyState,
  subject: AvatarFrameSubject,
  updatedAt = new Date().toISOString(),
): AvatarFrameApplyState {
  const assignments = subject === 'user'
    ? { ...state.assignments, user: undefined }
    : { ...state.assignments, characters: Object.fromEntries(Object.entries(state.assignments.characters).filter(([id]) => id !== subject.characterId)) };
  return { ...state, updatedAt, assignments };
}

export function builtinLightningFrame(): StoredAvatarFrame {
  return {
    id: BUILTIN_LIGHTNING_FRAME_ID,
    kind: 'builtin',
    name: BUILTIN_FRAME_LABEL,
    opening: openingFromSettings(INITIAL_AVATAR_FRAME_SETTINGS),
  };
}

/** Built-in lightning plus every stored frame, including unassigned customs. */
export function listAvatarFrameCatalog(state: AvatarFrameApplyState): StoredAvatarFrame[] {
  const builtin = state.frames[BUILTIN_LIGHTNING_FRAME_ID] ?? builtinLightningFrame();
  const catalog: StoredAvatarFrame[] = [builtin];
  for (const frame of Object.values(state.frames)) {
    if (frame.id !== BUILTIN_LIGHTNING_FRAME_ID) catalog.push(frame);
  }
  return catalog;
}

function looksLikeAssetId(name: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i.test(name)
    || /^(avatar|frame|custom|img|image|blob)[-_][0-9a-z-]{8,}$/i.test(name)
    || /^[0-9a-f]{16,}$/i.test(name);
}

/** Display-only readable name; stored frame records are never rewritten. */
export function friendlyFrameName(frame: StoredAvatarFrame): string {
  if (frame.kind === 'builtin') return BUILTIN_FRAME_LABEL;
  for (const raw of [frame.name, frame.image.name]) {
    const name = (raw || '').trim();
    if (name && name !== frame.id && !looksLikeAssetId(name)) return name;
  }
  return '自訂頭像框';
}

export function frameFromCatalog(state: AvatarFrameApplyState, frameId: string | null | undefined): StoredAvatarFrame | null {
  if (!frameId) return null;
  return listAvatarFrameCatalog(state).find((frame) => frame.id === frameId) ?? null;
}

export function assignedFrameId(state: AvatarFrameApplyState, subject: AvatarFrameSubject | null | undefined): string | null {
  if (!subject) return null;
  const frameId = subject === 'user' ? state.assignments.user : state.assignments.characters[subject.characterId];
  return frameId && state.frames[frameId] ? frameId : null;
}

/** Persist a catalog selection or 無頭像框. Unknown ids are rejected, not remapped. */
export function commitFrameSelection(
  subject: AvatarFrameSubject,
  frameId: string | null,
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
): ApplySaveResult {
  if (frameId == null) return clearFrameFromSubject(subject, storage);
  const frame = frameFromCatalog(loadAvatarFrameApply(storage), frameId);
  if (!frame) return 'failed';
  return applyFrameToSubject(subject, frame, storage);
}

export function applyFrameToSubject(
  subject: AvatarFrameSubject,
  frame: StoredAvatarFrame,
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
): ApplySaveResult {
  const next = assignFrame(loadAvatarFrameApply(storage), subject, frame);
  return persistAvatarFrameApply(next, storage);
}

export function clearFrameFromSubject(
  subject: AvatarFrameSubject,
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
): ApplySaveResult {
  const next = clearAssignment(loadAvatarFrameApply(storage), subject);
  return persistAvatarFrameApply(next, storage);
}

type FrameSource = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export async function encodeFrameImage(
  source: FrameSource,
  name: string,
  maxEdge: number,
): Promise<StoredFrameImage | null> {
  const width = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const height = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  if (width < 1 || height < 1) return null;
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  for (const mime of ['image/png', 'image/webp'] as const) {
    let dataUrl: string | null = null;
    try {
      const url = canvas.toDataURL(mime);
      dataUrl = url && url.startsWith('data:image/') ? url : null;
    } catch {
      dataUrl = null;
    }
    if (dataUrl && dataUrl.length < AVATAR_FRAME_APPLY_MAX_JSON) {
      return { name: name.slice(0, 200) || 'frame', mime, width: w, height: h, dataUrl };
    }
  }
  return null;
}

export async function buildStoredFrameFromStudio(input: {
  kind: 'builtin' | 'custom';
  name: string;
  settings: Partial<AvatarFrameSettings>;
  image?: FrameSource | null;
}): Promise<StoredAvatarFrame | null> {
  const opening = openingFromSettings(input.settings);
  if (input.kind === 'builtin') {
    return { id: BUILTIN_LIGHTNING_FRAME_ID, kind: 'builtin', name: input.name || '內建閃電頭像框', opening };
  }
  if (!input.image) return null;
  for (const edge of [256, 192, 128]) {
    const image = await encodeFrameImage(input.image, input.name, edge);
    if (image) {
      return { id: `custom-${Date.now().toString(36)}`, kind: 'custom', name: input.name || '自訂頭像框', opening, image };
    }
  }
  return null;
}

/** Test helper: reset in-memory snapshot between unit tests. */
export function resetAvatarFrameApplyCache(state?: AvatarFrameApplyState): void {
  snapshot = state ?? emptyState();
  loaded = Boolean(state);
}
