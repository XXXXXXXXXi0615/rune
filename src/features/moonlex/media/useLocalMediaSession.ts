import { useCallback, useEffect, useRef, useState } from 'react';
import {
  classifyMediaKind,
  isSupportedKind,
  predictPlayback,
  type MediaFailure,
  type MediaKind,
  type MediaStatus,
} from './localMedia';
import { parseVtt, type VttCue } from './parseVtt';

export interface LocalMediaSource {
  readonly url: string;
  readonly fileName: string;
  readonly kind: MediaKind;
  readonly prediction: 'probably' | 'maybe' | '';
  readonly byteSize: number;
}

export interface MediaHighlight {
  readonly id: string;
  readonly word: string;
  readonly sentence: string;
  readonly start: number;
  readonly end: number;
  readonly entryId?: string;
}

export interface MediaBookmark {
  readonly id: string;
  readonly time: number;
  readonly note: string;
}

export interface LocalMediaSession {
  readonly videoRef: React.RefObject<HTMLVideoElement | null>;
  readonly status: MediaStatus;
  readonly source: LocalMediaSource | null;
  readonly failure: MediaFailure | null;
  readonly duration: number;
  readonly cues: readonly VttCue[];
  readonly subtitleName: string;
  readonly highlights: readonly MediaHighlight[];
  readonly bookmarks: readonly MediaBookmark[];
  attach(file: File | null | undefined): void;
  fail(failure: MediaFailure): void;
  confirmReady(duration: number): void;
  release(): void;
  loadSubtitles(text: string, fileName: string): number;
  clearSubtitles(): void;
  addHighlight(highlight: Omit<MediaHighlight, 'id'>): void;
  removeHighlight(id: string): void;
  addBookmark(time: number): void;
  editBookmark(id: string, note: string): void;
  removeBookmark(id: string): void;
  rememberPosition(time: number): void;
  readResumePosition(): number;
}

const METADATA_TIMEOUT_MS = 12_000;

/** A detached element answers canPlayType before any video is mounted. */
let capabilityProbe: HTMLVideoElement | null = null;
const canPlayType = (type: string) => {
  if (!capabilityProbe && typeof document !== 'undefined') capabilityProbe = document.createElement('video');
  return capabilityProbe?.canPlayType(type) ?? '';
};

let markCounter = 0;
const nextMarkId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(markCounter += 1)}`;

/**
 * Owns the Blob URL lifecycle and the session marks for one locally chosen video.
 * Nothing is persisted: a reload always asks for the file again, marks die with the
 * page session, and the URL is revoked on replace, on page unmount and on pagehide
 * so no private file handle outlives the page. Marks live here, not in the view, so
 * entering the review flow and coming back does not discard them.
 */
export function useLocalMediaSession(): LocalMediaSession {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const timeoutRef = useRef<number | undefined>(undefined);
  const positionRef = useRef(0);
  const [source, setSource] = useState<LocalMediaSource | null>(null);
  const [status, setStatus] = useState<MediaStatus>('idle');
  const [failure, setFailure] = useState<MediaFailure | null>(null);
  const [duration, setDurationState] = useState(0);
  const [cues, setCues] = useState<readonly VttCue[]>([]);
  const [subtitleName, setSubtitleName] = useState('');
  const [highlights, setHighlights] = useState<readonly MediaHighlight[]>([]);
  const [bookmarks, setBookmarks] = useState<readonly MediaBookmark[]>([]);

  const clearArming = () => {
    window.clearTimeout(timeoutRef.current);
    timeoutRef.current = undefined;
  };

  const revoke = useCallback(() => {
    if (!urlRef.current) return;
    URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }, []);

  const resetMarks = useCallback(() => {
    setCues([]);
    setSubtitleName('');
    setHighlights([]);
    setBookmarks([]);
    positionRef.current = 0;
  }, []);

  const release = useCallback(() => {
    clearArming();
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    revoke();
    resetMarks();
    setSource(null);
    setDurationState(0);
    setFailure(null);
    setStatus('idle');
  }, [resetMarks, revoke]);

  const fail = useCallback((next: MediaFailure) => {
    clearArming();
    setFailure(next);
    setStatus('failed');
  }, []);

  const confirmReady = useCallback((readyDuration: number) => {
    clearArming();
    setFailure(null);
    setDurationState(readyDuration);
    setStatus('ready');
  }, []);

  const attach = useCallback((file: File | null | undefined) => {
    if (!file) return;
    const kind = classifyMediaKind(file.name, file.type);
    if (!isSupportedKind(kind)) {
      release();
      fail({ reason: 'unsupported-container', fileName: file.name });
      return;
    }
    if (!file.size) {
      release();
      fail({ reason: 'empty-file', fileName: file.name });
      return;
    }
    clearArming();
    revoke();
    resetMarks();
    const url = URL.createObjectURL(file);
    urlRef.current = url;
    const prediction = predictPlayback(canPlayType, kind);
    setFailure(null);
    setDurationState(0);
    setStatus('probing');
    setSource({ url, fileName: file.name, kind, prediction, byteSize: file.size });
    // A file that never reports metadata and never errors is still a failure, not a pending success.
    timeoutRef.current = window.setTimeout(() => {
      setStatus(current => {
        if (current === 'probing') fail({ reason: 'metadata-unavailable', fileName: file.name });
        return current;
      });
    }, METADATA_TIMEOUT_MS);
  }, [fail, release, resetMarks, revoke]);

  const loadSubtitles = useCallback((text: string, fileName: string) => {
    const parsed = parseVtt(text);
    if (!parsed.length) {
      setCues([]);
      setSubtitleName('');
      return 0;
    }
    setCues(parsed);
    setSubtitleName(fileName);
    return parsed.length;
  }, []);

  const clearSubtitles = useCallback(() => {
    setCues([]);
    setSubtitleName('');
  }, []);

  const addHighlight = useCallback((highlight: Omit<MediaHighlight, 'id'>) => {
    setHighlights(current => [...current, { ...highlight, id: nextMarkId('highlight') }]);
  }, []);

  const removeHighlight = useCallback((id: string) => {
    setHighlights(current => current.filter(item => item.id !== id));
  }, []);

  const addBookmark = useCallback((time: number) => {
    setBookmarks(current => [...current, { id: nextMarkId('bookmark'), time, note: '' }]);
  }, []);

  const editBookmark = useCallback((id: string, note: string) => {
    setBookmarks(current => current.map(item => (item.id === id ? { ...item, note } : item)));
  }, []);

  const removeBookmark = useCallback((id: string) => {
    setBookmarks(current => current.filter(item => item.id !== id));
  }, []);

  const rememberPosition = useCallback((time: number) => {
    if (!Number.isFinite(time) || time < 0) return;
    positionRef.current = time;
  }, []);

  const readResumePosition = useCallback(() => positionRef.current, []);

  useEffect(() => () => { clearArming(); revoke(); }, [revoke]);

  useEffect(() => {
    const onPageHide = () => { clearArming(); revoke(); };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, [revoke]);

  return {
    videoRef,
    status,
    source,
    failure,
    duration,
    cues,
    subtitleName,
    highlights,
    bookmarks,
    attach,
    fail,
    confirmReady,
    release,
    loadSubtitles,
    clearSubtitles,
    addHighlight,
    removeHighlight,
    addBookmark,
    editBookmark,
    removeBookmark,
    rememberPosition,
    readResumePosition,
  };
}
