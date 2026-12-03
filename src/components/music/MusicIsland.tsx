import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useReducedMotion } from 'framer-motion';
import { formatMusicTime } from '@/hooks/useAudioPlayer';
import { getTrackDisplayName, useMusicStore } from '@/store/musicStore';
import { ISLAND_MOTION, clamp01, easeInOutCubic, markGeometry } from './musicIslandMotion';
import { useIslandProgress } from './useIslandProgress';
import './MusicIsland.css';

/**
 * The island unmounts on every track change (see the settle effect below), so a
 * ref cannot remember what the user last saw. Module scope is the only place the
 * memory can outlive the unmount without touching the store.
 */
let lastSettledTrackId: string | null = null;

function MusicArtwork({ cover, innerRef }: { cover?: string; innerRef?: React.Ref<HTMLSpanElement> }) {
  return (
    <span className="music-island__artwork" data-artwork-slot="album" aria-hidden="true" ref={innerRef}>
      {cover ? <img src={cover} alt="" /> : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" />
        </svg>
      )}
    </span>
  );
}

/**
 * Play / pause mark.
 *
 * Both marks are the same two quadrilaterals; only the eight points differ, so
 * the transition is a shape change rather than an icon swap. M1 exchanged two
 * <svg> trees, which is a cut no matter how short the crossfade.
 */
function PlayPauseMark({ playing, instant }: { playing: boolean; instant: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  const left = useRef<SVGPathElement>(null);
  const right = useRef<SVGPathElement>(null);
  const amount = useRef(playing ? 1 : 0);
  const frame = useRef(0);

  useLayoutEffect(() => {
    const target = playing ? 1 : 0;
    if (frame.current) {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    }

    const paint = (value: number) => {
      const geometry = markGeometry(value);
      left.current?.setAttribute('d', geometry.left);
      right.current?.setAttribute('d', geometry.right);
      const lean = geometry.goo;
      if (svg.current) {
        svg.current.style.transform = lean > 0.001
          ? `rotate(${(7 * lean * (playing ? -1 : 1)).toFixed(2)}deg) scale(${(1 - 0.12 * lean).toFixed(3)}, ${(1 + 0.1 * lean).toFixed(3)})`
          : '';
      }
      left.current?.setAttribute('transform', `translate(${(1.2 * lean).toFixed(2)} 0)`);
      right.current?.setAttribute('transform', `translate(${(-1.2 * lean).toFixed(2)} 0)`);
    };

    if (instant || amount.current === target) {
      amount.current = target;
      paint(target);
      return undefined;
    }

    const from = amount.current;
    paint(from); /* kill the one-frame flash of the final shape React just rendered */
    const started = performance.now();

    const step = (now: number) => {
      const k = clamp01((now - started) / ISLAND_MOTION.markMs);
      const value = from + (target - from) * easeInOutCubic(k);
      amount.current = value;
      paint(value);
      if (k < 1) {
        frame.current = requestAnimationFrame(step);
      } else {
        frame.current = 0;
        amount.current = target;
        paint(target);
      }
    };

    frame.current = requestAnimationFrame(step);

    return () => {
      if (frame.current) {
        cancelAnimationFrame(frame.current);
        frame.current = 0;
      }
    };
  }, [playing, instant]);

  const resting = markGeometry(playing ? 1 : 0);

  return (
    <svg ref={svg} viewBox="0 0 24 24" aria-hidden="true" className="music-island__mark">
      <path ref={left} d={resting.left} />
      <path ref={right} d={resting.right} />
    </svg>
  );
}

export function MusicIsland() {
  const pathname = useLocation().pathname;
  const navigate = useNavigate();
  const tracks = useMusicStore((state) => state.tracks);
  const currentTrackId = useMusicStore((state) => state.currentTrackId);
  const isPlaying = useMusicStore((state) => state.isPlaying);
  const currentTime = useMusicStore((state) => state.currentTime);
  const duration = useMusicStore((state) => state.duration);
  const togglePlay = useMusicStore((state) => state.togglePlay);
  const previous = useMusicStore((state) => state.previous);
  const next = useMusicStore((state) => state.next);
  const [expanded, setExpanded] = useState(false);
  const controlsId = useId();
  const expandButton = useRef<HTMLButtonElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const islandRef = useRef<HTMLElement>(null);
  const artworkRef = useRef<HTMLSpanElement>(null);
  const metaRef = useRef<HTMLSpanElement>(null);
  const settleAnimations = useRef<Animation[]>([]);
  const reducedMotion = useReducedMotion() ?? false;

  const toggleExpanded = () => {
    if (expanded && controls.current?.contains(document.activeElement)) expandButton.current?.focus();
    setExpanded((value) => !value);
  };

  const track = useMemo(() => tracks.find((item) => item.id === currentTrackId) ?? null, [tracks, currentTrackId]);
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : (track?.duration ?? 0);
  const trackEnded = safeDuration > 0 && currentTime >= safeDuration - 0.25;
  const hasMusicSession = Boolean(track) && !trackEnded && (isPlaying || currentTime > 0);
  const visible = hasMusicSession && !pathname.startsWith('/music');
  const progress = safeDuration > 0 ? Math.min(100, Math.max(0, currentTime / safeDuration) * 100) : 0;
  const title = track ? getTrackDisplayName(track) : '';
  const artist = track ? ((track as { artist?: string }).artist || '本地音訊') : '';
  const cover = track?.customCover;

  useIslandProgress(islandRef, { expanded, instant: reducedMotion, attached: visible });

  /* Track change.
     The island does not survive one: `next()` / `previous()` / `ended` all reset
     playback (`isPlaying:false`, `currentTime:0`), so `hasMusicSession` goes false
     and the island unmounts for at least a frame. A hard cut therefore only ever
     happens when it comes back carrying a different track, which is what this
     settles. `lastSettledTrackId` is module-scoped so the memory outlives the
     unmount; the very first appearance is deliberately not animated. */
  useLayoutEffect(() => {
    if (!currentTrackId) return;
    if (lastSettledTrackId === currentTrackId) return;
    const firstEver = lastSettledTrackId === null;
    lastSettledTrackId = currentTrackId;
    if (firstEver || reducedMotion) return;
    const nodes = [artworkRef.current, metaRef.current].filter((node): node is HTMLElement => Boolean(node));
    if (nodes.length === 0) return;
    settleAnimations.current.forEach((animation) => animation.cancel());
    settleAnimations.current = nodes.map((node, index) => node.animate(
      [
        { opacity: 0.3, transform: 'scale(0.92)', filter: 'blur(3px)' },
        { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' },
      ],
      { duration: 240, delay: index * 20, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'none' },
    ));
    return () => {
      settleAnimations.current.forEach((animation) => animation.cancel());
      settleAnimations.current = [];
    };
  }, [currentTrackId, reducedMotion]);

  const openBardPage = useCallback(() => {
    if (track) navigate(`/music/listen/${encodeURIComponent(track.id)}`);
  }, [navigate, track]);
  const handlePlayback = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    togglePlay();
  }, [togglePlay]);

  if (!visible || !track) return null;

  return (
    <section
      ref={islandRef}
      className={`music-island${expanded ? ' music-island--expanded' : ''}`}
      aria-label="音樂播放狀態"
      data-expanded={expanded ? 'true' : 'false'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      onClick={(event) => {
        if (!(event.target as HTMLElement).closest('button')) openBardPage();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded) {
          event.preventDefault();
          setExpanded(false);
          expandButton.current?.focus();
        }
      }}>
      <button type="button" className="music-island__main"
        onClick={openBardPage}
        aria-label={`打開 ${title} 音樂播放頁`}>
        <MusicArtwork cover={cover} innerRef={artworkRef} />
        <span className="music-island__meta" ref={metaRef}><strong title={title}>{title}</strong><span>{artist}</span></span>
        <span className="music-island__time">{formatMusicTime(currentTime)}</span>
      </button>
      <button
        type="button"
        className="music-island__play"
        onClick={handlePlayback}
        aria-label={isPlaying ? '暫停' : '播放'}
        aria-hidden={expanded}
        tabIndex={expanded ? -1 : 0}
        disabled={expanded}
      >
        <PlayPauseMark playing={isPlaying} instant={reducedMotion} />
      </button>
      <button
        type="button"
        className="music-island__expand"
        ref={expandButton}
        onClick={(event) => { event.stopPropagation(); toggleExpanded(); }}
        aria-label={expanded ? '收合音樂控制' : '展開音樂控制'}
        aria-expanded={expanded}
        aria-controls={controlsId}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={expanded ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} /></svg>
      </button>
      <span className="music-island__progress" aria-hidden="true"><span style={{ width: `${progress}%` }} /></span>
        <div className="music-island__expanded-content" id={controlsId} ref={controls} inert={!expanded} aria-hidden={!expanded}>
          <div className="music-island__timeline"><span>{formatMusicTime(currentTime)}</span><span>{formatMusicTime(safeDuration)}</span></div>
          <div className="music-island__controls">
            <button type="button" onClick={(event) => { event.stopPropagation(); previous(); }} aria-label="上一首"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 9 12l9 6V6ZM6 6v12" /></svg></button>
            <button type="button" className="is-primary" onClick={handlePlayback} aria-label={isPlaying ? '暫停' : '播放'}><PlayPauseMark playing={isPlaying} instant={reducedMotion} /></button>
            <button type="button" onClick={(event) => { event.stopPropagation(); next(); }} aria-label="下一首"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 9 6-9 6V6Zm12 0v12" /></svg></button>
          </div>
        </div>
    </section>
  );
}
