const NARROW_MAX_WIDTH = 767;

export function readChatShellWidth(): number {
  if (typeof window === 'undefined') return 1024;
  const app = document.getElementById('app');
  const width = app?.getBoundingClientRect().width || app?.clientWidth || 0;
  if (width > 0) return width;
  return window.innerWidth || 1024;
}

export function isChatShellNarrow(width = readChatShellWidth()): boolean {
  return width <= NARROW_MAX_WIDTH;
}
