import { useAppStore } from '@/store/useAppStore';
import { readSessionUnlock } from '@/store/storage';

const loginPath = `${import.meta.env.BASE_URL}login`;
/** Navigate before revoking auth: an existing beforeunload guard may cancel exit. */
export function requestRuneExit() {
  const entry = new URL(loginPath, window.location.origin);
  entry.searchParams.set('runeExit', '1');
  window.location.assign(entry.href);
}

/** Consume only a committed navigation, before the application mounts. */
export function initializeRuneExitNavigation() {
  const entry = new URL(window.location.href);
  if (entry.pathname === loginPath && entry.searchParams.get('runeExit') === '1') {
    useAppStore.getState().lockAuth();
    entry.searchParams.delete('runeExit');
    window.history.replaceState(window.history.state, '', entry.href);
  }
  const restore = (event: PageTransitionEvent) => {
    if (event.persisted && useAppStore.getState().auth.isUnlocked && !readSessionUnlock()) useAppStore.getState().lockAuth();
  };
  window.addEventListener('pageshow', restore);
  if (import.meta.hot) import.meta.hot.dispose(() => window.removeEventListener('pageshow', restore));
}
