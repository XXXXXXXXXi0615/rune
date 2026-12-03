import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { FocusIsland } from '@/components/layout/FocusIsland';
import { MusicIsland } from '@/components/music/MusicIsland';
import { useFocusIslandStore } from '@/store/useFocusIslandStore';
import { useFocusSessionStore } from '@/store/useFocusSessionStore';
import { useMusicStore } from '@/store/musicStore';
import { useFocusCareerStore } from '@/store/useFocusCareerStore';
import { useAppStore } from '@/store/useAppStore';

export function TopIslandHost() {
  const pathname = useLocation().pathname;
  const [musicMount] = useState(() => {
    const node = document.createElement('div');
    node.className = 'rune-top-island-mount';
    return node;
  });
  const islandState = useFocusIslandStore((state) => state.state);
  const focusStatus = useFocusSessionStore((state) => state.status);
  const tick = useFocusSessionStore((state) => state.tick);
  const tracks = useMusicStore((state) => state.tracks);
  const currentTrackId = useMusicStore((state) => state.currentTrackId);
  const isPlaying = useMusicStore((state) => state.isPlaying);
  const currentTime = useMusicStore((state) => state.currentTime);
  const duration = useMusicStore((state) => state.duration);
  const focusSessions = useAppStore((state) => state.focusSessionLog || []);

  const currentTrack = useMemo(
    () => tracks.find((track) => track.id === currentTrackId) ?? null,
    [tracks, currentTrackId],
  );
  const focusActive = focusStatus === 'running' || focusStatus === 'paused';
  const trackEnded = duration > 0 && currentTime >= duration - 0.25;
  const musicActive = Boolean(currentTrack) && !trackEnded && (isPlaying || currentTime > 0);
  const musicRoute = pathname.startsWith('/music');
  const immersiveRoute = pathname === '/gacha';
  const canRenderFocus = islandState !== 'hidden' && islandState !== 'window';
  const showMusic = !focusActive && musicActive && !musicRoute && islandState !== 'window';
  const showFocus = canRenderFocus && !immersiveRoute;
  useLayoutEffect(() => {
    if (!showMusic) return;
    document.getElementById('rune-top-island-slot')?.appendChild(musicMount);
    return () => musicMount.remove();
  }, [pathname, showMusic, musicMount]);

  useEffect(() => {
    if (focusStatus !== 'running') return;
    const timer = window.setInterval(() => tick(), 1000);
    return () => window.clearInterval(timer);
  }, [focusStatus, tick]);

  useEffect(() => {
    useFocusCareerStore.getState().migrateLegacySessions(focusSessions);
  }, [focusSessions]);

  useEffect(() => {
    const reconcile = () => {
      /* 正計時: let the store apply the 4h cap first so career time never runs past it. */
      if (useFocusSessionStore.getState().timerMode === 'countup') useFocusSessionStore.getState().tick();
      const session = useFocusSessionStore.getState();
      const career = useFocusCareerStore.getState();
      career.rolloverToday();
      if (session.sessionId && session.status === 'running' && session.phase === 'focus' && session.sessionCategory === 'focus') {
        career.checkpoint(session.sessionId, Date.now(), true);
      }
    };
    const onVisibility = () => reconcile();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', reconcile);
    window.addEventListener('focus', reconcile);
    reconcile();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', reconcile);
      window.removeEventListener('focus', reconcile);
    };
  }, []);

  useLayoutEffect(() => {
    // The shell slot owns its height in normal flow. Legacy page offsets must
    // remain neutral so content is reserved exactly once.
    if (document.documentElement.style.getPropertyValue('--focus-island-offset') !== '0px') {
      document.documentElement.style.setProperty('--focus-island-offset', '0px');
    }
  }, [pathname]);

  return <>
    {showFocus && <FocusIsland />}
    {showMusic && createPortal(<MusicIsland />, musicMount)}
  </>;
}
