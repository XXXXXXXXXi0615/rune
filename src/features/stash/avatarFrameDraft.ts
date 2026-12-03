import {
  BUILTIN_FRAME_LABEL,
  sanitizeSettings,
  type AvatarFrameSettings,
} from './avatarFrameMath';

export const AVATAR_FRAME_DRAFT_KEY = 'rune.avatarFrameDraft.v1';
export const AVATAR_FRAME_DRAFT_VERSION = 1;

export interface AvatarFrameDraftImage {
  name: string;
  mime: string;
  width: number;
  height: number;
  dataUrl: string;
}

export type AvatarFrameDraftFrame =
  | { kind: 'builtin' }
  | { kind: 'none' }
  | { kind: 'custom'; image: AvatarFrameDraftImage };

export interface AvatarFrameDraft {
  version: typeof AVATAR_FRAME_DRAFT_VERSION;
  savedAt: string;
  settings: AvatarFrameSettings;
  avatar: AvatarFrameDraftImage | null;
  frame: AvatarFrameDraftFrame;
}

export type DraftSaveResult = 'ok' | 'settings-only' | 'failed';

const MAX_JSON = 4_500_000;

export function parseAvatarFrameDraft(raw: unknown): AvatarFrameDraft | null {
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) as unknown : raw;
    if (!data || typeof data !== 'object') return null;
    const rec = data as Partial<AvatarFrameDraft>;
    if (rec.version !== AVATAR_FRAME_DRAFT_VERSION) return null;
    if (!rec.settings || typeof rec.settings !== 'object') return null;
    const avatar = parseImage(rec.avatar);
    const frame = parseFrame(rec.frame);
    if (!frame) return null;
    return {
      version: AVATAR_FRAME_DRAFT_VERSION,
      savedAt: typeof rec.savedAt === 'string' ? rec.savedAt : '',
      settings: sanitizeSettings(rec.settings),
      avatar,
      frame,
    };
  } catch {
    return null;
  }
}

function parseImage(value: unknown): AvatarFrameDraftImage | null {
  if (!value || typeof value !== 'object') return null;
  const image = value as Partial<AvatarFrameDraftImage>;
  if (typeof image.dataUrl !== 'string' || !image.dataUrl.startsWith('data:image/')) return null;
  if (image.dataUrl.length > MAX_JSON) return null;
  const mime = typeof image.mime === 'string' && image.mime.startsWith('image/') ? image.mime : 'image/png';
  return {
    name: String(image.name || 'image').slice(0, 200),
    mime,
    width: Number.isFinite(Number(image.width)) ? Number(image.width) : 0,
    height: Number.isFinite(Number(image.height)) ? Number(image.height) : 0,
    dataUrl: image.dataUrl,
  };
}

function parseFrame(value: unknown): AvatarFrameDraftFrame | null {
  if (!value || typeof value !== 'object') return { kind: 'builtin' };
  const rec = value as { kind?: string; image?: unknown };
  if (rec.kind === 'none') return { kind: 'none' };
  if (rec.kind === 'custom') {
    const image = parseImage(rec.image);
    return image ? { kind: 'custom', image } : { kind: 'builtin' };
  }
  return { kind: 'builtin' };
}

export function loadAvatarFrameDraft(storage: Pick<Storage, 'getItem'> = localStorage): AvatarFrameDraft | null {
  try {
    return parseAvatarFrameDraft(storage.getItem(AVATAR_FRAME_DRAFT_KEY));
  } catch {
    return null;
  }
}

export function clearAvatarFrameDraft(storage: Pick<Storage, 'removeItem'> = localStorage): void {
  try { storage.removeItem(AVATAR_FRAME_DRAFT_KEY); } catch { /* ignore */ }
}

export function buildDraftRecord(
  settings: AvatarFrameSettings,
  avatar: AvatarFrameDraftImage | null,
  frame: AvatarFrameDraftFrame,
  savedAt = new Date().toISOString(),
): AvatarFrameDraft {
  return {
    version: AVATAR_FRAME_DRAFT_VERSION,
    savedAt,
    settings: sanitizeSettings(settings),
    avatar,
    frame: frame.kind === 'custom' && !frame.image ? { kind: 'builtin' } : frame,
  };
}

function write(storage: Pick<Storage, 'setItem'>, draft: AvatarFrameDraft): boolean {
  const json = JSON.stringify(draft);
  if (json.length > MAX_JSON) return false;
  storage.setItem(AVATAR_FRAME_DRAFT_KEY, json);
  return true;
}

export function persistAvatarFrameDraft(
  draft: AvatarFrameDraft,
  storage: Pick<Storage, 'setItem'> = localStorage,
): DraftSaveResult {
  const attempts: AvatarFrameDraft[] = [draft];
  if (draft.avatar || draft.frame.kind === 'custom') {
    const fallbackFrame: AvatarFrameDraftFrame = draft.frame.kind === 'custom' ? { kind: 'builtin' } : draft.frame;
    attempts.push(buildDraftRecord(draft.settings, null, fallbackFrame, draft.savedAt));
  }
  for (const attempt of attempts) {
    try {
      if (write(storage, attempt)) return attempt === draft ? 'ok' : 'settings-only';
    } catch (error) {
      const quota = error instanceof DOMException && (error.name === 'QuotaExceededError' || error.code === 22);
      if (!quota) return 'failed';
    }
  }
  return 'failed';
}

type DraftImageSource = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export async function encodeDraftImage(
  source: DraftImageSource,
  name: string,
  maxEdge: number,
  quality: number,
): Promise<AvatarFrameDraftImage | null> {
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
  ctx.drawImage(source, 0, 0, w, h);
  const prefer = ['image/webp', 'image/jpeg', 'image/png'] as const;
  for (const mime of prefer) {
    const dataUrl = await new Promise<string | null>((resolve) => {
      try {
        const url = canvas.toDataURL(mime, quality);
        resolve(url && url.startsWith('data:image/') ? url : null);
      } catch {
        resolve(null);
      }
    });
    if (dataUrl && dataUrl.length < MAX_JSON) {
      return { name: name.slice(0, 200) || 'image', mime, width: w, height: h, dataUrl };
    }
  }
  return null;
}

export async function saveAvatarFrameDraft(input: {
  settings: AvatarFrameSettings;
  avatar: { image: DraftImageSource; name: string } | null;
  frame: { kind: 'builtin' } | { kind: 'none' } | { kind: 'custom'; image: DraftImageSource; name: string };
  storage?: Pick<Storage, 'setItem'>;
}): Promise<DraftSaveResult> {
  const storage = input.storage ?? localStorage;
  const ladders: Array<{ edge: number; quality: number }> = [
    { edge: 512, quality: 0.82 },
    { edge: 384, quality: 0.7 },
    { edge: 256, quality: 0.55 },
  ];
  for (const step of ladders) {
    const avatar = input.avatar
      ? await encodeDraftImage(input.avatar.image, input.avatar.name, step.edge, step.quality)
      : null;
    let frame: AvatarFrameDraftFrame = input.frame.kind === 'none' ? { kind: 'none' } : { kind: 'builtin' };
    if (input.frame.kind === 'custom') {
      const encoded = await encodeDraftImage(input.frame.image, input.frame.name, step.edge, step.quality);
      if (encoded) frame = { kind: 'custom', image: encoded };
    }
    const result = persistAvatarFrameDraft(buildDraftRecord(input.settings, avatar, frame), storage);
    if (result === 'ok') return 'ok';
    if (result === 'settings-only') return 'settings-only';
  }
  const finalFrame: AvatarFrameDraftFrame = input.frame.kind === 'none' ? { kind: 'none' } : { kind: 'builtin' };
  return persistAvatarFrameDraft(buildDraftRecord(input.settings, null, finalFrame), storage);
}

export function isBuiltinFrameName(name: string | null | undefined): boolean {
  return name === BUILTIN_FRAME_LABEL || name === '内置闪电头像框';
}
