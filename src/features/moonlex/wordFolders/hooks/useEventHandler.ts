import { useState } from 'react';
import { useLatest } from './useLatest';
/** Stable event identity; update implementations after commit, never during render. */
export function useEventHandler<Args extends unknown[], Result>(handler: (...args: Args) => Result) {
  const latest = useLatest(handler);
  const [event] = useState(() => (...args: Args): Result => latest.current(...args));
  return event;
}
