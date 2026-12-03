import { describe, expect, it } from 'vitest';
import type { Conversation, Message } from '@/types';
import { isHiddenEmptyHistoryDraft } from './emptyHistoryDraft';

function message(partial: Partial<Message> = {}): Message {
  return {
    id: 'm1',
    sender: 'me',
    type: 'text' as const,
    content: '你好',
    time: '2026-12-01T00:00:00.000Z',
    status: 'sent',
    ...partial,
  } as Message;
}

function conversation(partial: Partial<Conversation> = {}): Conversation {
  return {
    id: 'c1',
    title: '新對話',
    messages: [],
    createdAt: 1,
    updatedAt: 1,
    autoTitle: true,
    kind: 'direct',
    type: 'direct',
    ...partial,
  } as Conversation;
}

describe('isHiddenEmptyHistoryDraft', () => {
  it('hides untitled conversations that have no visible messages', () => {
    expect(isHiddenEmptyHistoryDraft(conversation())).toBe(true);
    expect(isHiddenEmptyHistoryDraft(conversation({ title: '', autoTitle: true }))).toBe(true);
  });

  it('keeps conversations the user renamed, even if they are empty', () => {
    expect(isHiddenEmptyHistoryDraft(conversation({ customTitle: '我改的標題' }))).toBe(false);
  });

  it('keeps conversations that already have visible messages', () => {
    expect(isHiddenEmptyHistoryDraft(conversation({ messages: [message()] }))).toBe(false);
  });

  it('keeps character chats whose title is not 新對話', () => {
    expect(isHiddenEmptyHistoryDraft(conversation({ title: '月潮', autoTitle: false, messages: [] }))).toBe(false);
  });
});
