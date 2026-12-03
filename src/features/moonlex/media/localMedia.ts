/** Local-file media facts. Prediction only — real readiness is proven by the element. */
export type MediaKind = 'mp4' | 'webm' | 'mov' | 'other';

export type MediaStatus = 'idle' | 'probing' | 'ready' | 'failed';

export interface MediaFailure {
  readonly reason: 'unsupported-container' | 'empty-file' | 'no-video-track' | 'decode-error' | 'metadata-unavailable';
  readonly fileName: string;
  readonly code?: number;
}

/** Containers the Owner authorized: MP4 (H.264/AAC first), WebM, MOV best-effort. */
export const SUPPORTED_MEDIA_KINDS: readonly MediaKind[] = ['mp4', 'webm', 'mov'];

const EXTENSION_KINDS: Readonly<Record<string, MediaKind>> = {
  mp4: 'mp4', m4v: 'mp4', webm: 'webm', mov: 'mov',
};

export function classifyMediaKind(fileName: string, mimeType: string): MediaKind {
  const mime = mimeType.toLowerCase();
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('quicktime')) return 'mov';
  if (mime.includes('mp4') || mime.includes('x-m4v')) return 'mp4';
  const extension = fileName.toLowerCase().split('.').pop() ?? '';
  return EXTENSION_KINDS[extension] ?? 'other';
}

export function isSupportedKind(kind: MediaKind): boolean {
  return SUPPORTED_MEDIA_KINDS.includes(kind);
}

/** canPlayType is a capability guess; it never substitutes for loadedmetadata + videoWidth. */
export function predictedMimeTypes(kind: MediaKind): readonly string[] {
  switch (kind) {
    case 'mp4': return ['video/mp4; codecs="avc1.42E01E,mp4a.40.2"', 'video/mp4'];
    case 'webm': return ['video/webm; codecs="vp9,opus"', 'video/webm; codecs="vp8,vorbis"', 'video/webm'];
    case 'mov': return ['video/quicktime', 'video/mp4'];
    default: return [];
  }
}

export function predictPlayback(canPlayType: (type: string) => string, kind: MediaKind): 'probably' | 'maybe' | '' {
  const answers = predictedMimeTypes(kind).map(canPlayType);
  if (answers.includes('probably')) return 'probably';
  if (answers.includes('maybe')) return 'maybe';
  return '';
}

export function formatTimecode(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const total = Math.floor(safe);
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function formatMediaError(failure: MediaFailure): string {
  switch (failure.reason) {
    case 'unsupported-container':
      return `「${failure.fileName}」不是可播放的影片容器。請選擇本機 MP4、WebM 或 MOV。`;
    case 'empty-file':
      return `「${failure.fileName}」是空檔案，沒有可播放的內容。`;
    case 'no-video-track':
      return `「${failure.fileName}」讀不到影像軌（videoWidth = 0），可能是純音訊或檔案受損。`;
    case 'decode-error':
      return `此瀏覽器無法解碼「${failure.fileName}」（MediaError ${failure.code ?? '?'}）。MOV 為 best-effort，請改用 H.264 MP4 或 WebM。`;
    case 'metadata-unavailable':
      return `「${failure.fileName}」的中繼資料載入失敗，請重新選擇檔案。`;
  }
}
