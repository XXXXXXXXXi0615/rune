import { useContext, useLayoutEffect, useRef } from 'react';
import { UNSAFE_NavigationContext } from 'react-router-dom';

// Install before BrowserRouter subscribes: a late window listener can be removed
// by the router's synchronous unmount before it sees the same POP event.
let activePop: ((event: PopStateEvent) => void) | null = null;
const dispatchPop = (event: PopStateEvent) => activePop?.(event);
if (typeof window !== 'undefined') window.addEventListener('popstate', dispatchPop, true);
if (import.meta.hot) import.meta.hot.dispose(() => { activePop = null; window.removeEventListener('popstate', dispatchPop, true); });

/** BrowserRouter has no data-router blocker. Scope interception to this editor's lifetime. */
export function useDailyLogLeaveGuard(dirty: boolean, request: (leave: () => void) => void) {
  const { navigator } = useContext(UNSAFE_NavigationContext);
  const latest = useRef({ dirty, request }); latest.current = { dirty, request };
  useLayoutEffect(() => {
    const push = navigator.push, replace = navigator.replace, go = navigator.go;
    navigator.push = (...args) => latest.current.dirty ? latest.current.request(() => push.apply(navigator, args)) : push.apply(navigator, args);
    navigator.replace = (...args) => latest.current.dirty ? latest.current.request(() => replace.apply(navigator, args)) : replace.apply(navigator, args);
    navigator.go = (...args) => latest.current.dirty ? latest.current.request(() => go.apply(navigator, args)) : go.apply(navigator, args);
    const index = window.history.state?.idx;
    let returning = false, permitted = false;
    const pop = (event: PopStateEvent) => {
      if (permitted) return;
      if (returning) { returning = false; event.stopImmediatePropagation(); return; }
      if (!latest.current.dirty || !Number.isInteger(index) || !Number.isInteger(event.state?.idx)) return;
      const delta = index - event.state.idx;
      if (!delta) return;
      event.stopImmediatePropagation(); returning = true; window.history.go(delta);
      latest.current.request(() => { permitted = true; window.history.go(-delta); });
    };
    const unload = (event: BeforeUnloadEvent) => { if (latest.current.dirty) { event.preventDefault(); event.returnValue = ''; } };
    activePop = pop; window.addEventListener('beforeunload', unload);
    return () => {
      navigator.push = push; navigator.replace = replace; navigator.go = go;
      if (activePop === pop) activePop = null; window.removeEventListener('beforeunload', unload);
    };
  }, [navigator]);
}
