export const TERMINAL_FOCUS_ROUTE = '/tidewatch?shelf=focus';

export const TERMINAL_FOCUS_HISTORY_ROUTE = '/tidewatch?shelf=timeline&filter=focus';

export function terminalFocusRoute(history = false) {
  return history ? TERMINAL_FOCUS_HISTORY_ROUTE : TERMINAL_FOCUS_ROUTE;
}
