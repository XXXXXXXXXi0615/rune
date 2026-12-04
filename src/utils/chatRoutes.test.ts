import { describe, expect, it } from 'vitest';
import {
  CHAT_WIDE_MAX_FRAME_WIDTH,
  CHAT_WIDE_MIN_VIEWPORT,
  isChatConversationRoute,
  isChatLandingRoute,
  isChatMomentRoute,
  isChatRoute,
  isChatWideFrameRoute,
} from './chatRoutes';

describe('Chat route ownership', () => {
  it.each([
    ['/chat', true, true, false, false],
    ['/chat/journal', true, false, false, false],
    ['/chat/moments', true, true, true, false],
    ['/chat/moments/test-post', true, true, true, false],
    ['/chat/conversation-1', true, false, false, true],
    ['/chat-inbox', false, false, false, false],
  ])('classifies %s', (pathname, chat, landing, moments, conversation) => {
    expect(isChatRoute(pathname)).toBe(chat);
    expect(isChatLandingRoute(pathname)).toBe(landing);
    expect(isChatMomentRoute(pathname)).toBe(moments);
    expect(isChatConversationRoute(pathname)).toBe(conversation);
  });
});

describe('Chat wide frame route', () => {
  it('flags every /chat route for the wide frame class, and no other routes', () => {
    expect(isChatWideFrameRoute('/chat')).toBe(true);
    expect(isChatWideFrameRoute('/chat/moments')).toBe(true);
    expect(isChatWideFrameRoute('/chat/moments/test-post')).toBe(true);
    expect(isChatWideFrameRoute('/chat/conversation-1')).toBe(true);
    expect(isChatWideFrameRoute('/')).toBe(false);
    expect(isChatWideFrameRoute('/calendar')).toBe(false);
    expect(isChatWideFrameRoute('/settings')).toBe(false);
    expect(isChatWideFrameRoute('/music')).toBe(false);
    expect(CHAT_WIDE_MIN_VIEWPORT).toBe(1024);
    expect(CHAT_WIDE_MAX_FRAME_WIDTH).toBe(1280);
  });
});
