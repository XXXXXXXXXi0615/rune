const CHAT_ROOT = '/chat';
const CHAT_MOMENTS_ROOT = '/chat/moments';
const RETIRED_CHAT_JOURNAL_ROOT = '/chat/journal';

export function isChatRoute(pathname: string): boolean {
  return pathname === CHAT_ROOT || pathname.startsWith(`${CHAT_ROOT}/`);
}

export function isChatMomentRoute(pathname: string): boolean {
  return pathname === CHAT_MOMENTS_ROOT || pathname.startsWith(`${CHAT_MOMENTS_ROOT}/`);
}

export function isChatLandingRoute(pathname: string): boolean {
  return pathname === CHAT_ROOT || isChatMomentRoute(pathname);
}

export function isChatConversationRoute(pathname: string): boolean {
  return isChatRoute(pathname)
    && !isChatMomentRoute(pathname)
    && pathname.toLowerCase() !== RETIRED_CHAT_JOURNAL_ROOT
    && /^\/chat\/[^/]+$/.test(pathname);
}

/** Desktop viewport at which `#app.app--chat-wide` actually widens the frame. */
export const CHAT_WIDE_MIN_VIEWPORT = 1024;
/** Widened chat frame cap, matching `#app.app--calendar-wide`. */
export const CHAT_WIDE_MAX_FRAME_WIDTH = 1280;

/** Chat routes that receive the `app--chat-wide` frame class. CSS still gates the width at 1024px. */
export function isChatWideFrameRoute(pathname: string): boolean {
  return isChatRoute(pathname);
}
