import { describe, expect, it } from 'vitest';
import {
  planConversationModelSelection,
  resolveEffectiveChatProvider,
} from './chatModelSelection';
import type { ProviderConfig } from '@/types';

function provider(id: string, enabled = true): ProviderConfig {
  return {
    id,
    name: id,
    type: 'openai',
    model: `${id}-model`,
    enabled,
    apiKey: '',
  } as ProviderConfig;
}

const global = provider('global');
const character = provider('character');
const conversation = provider('conversation');
const disabled = provider('disabled', false);

describe('resolveEffectiveChatProvider', () => {
  it('uses the character profile over the global default', () => {
    const result = resolveEffectiveChatProvider({
      characterModelProfileId: 'character',
      providers: [global, character],
      globalProvider: global,
    });
    expect(result).toEqual({ provider: character, source: 'character' });
  });

  it('lets a conversation override win over the character profile', () => {
    const result = resolveEffectiveChatProvider({
      conversationProviderId: 'conversation',
      characterModelProfileId: 'character',
      providers: [global, character, conversation],
      globalProvider: global,
    });
    expect(result).toEqual({ provider: conversation, source: 'conversation' });
  });

  it('falls through when the conversation override is missing or disabled', () => {
    const missing = resolveEffectiveChatProvider({
      conversationProviderId: 'gone',
      characterModelProfileId: 'character',
      providers: [global, character],
      globalProvider: global,
    });
    expect(missing.source).toBe('character');

    const ignored = resolveEffectiveChatProvider({
      conversationProviderId: 'disabled',
      characterModelProfileId: 'character',
      providers: [global, character, disabled],
      globalProvider: global,
    });
    expect(ignored).toEqual({ provider: character, source: 'character' });
  });

  it('falls back to the global default when nothing else applies', () => {
    const result = resolveEffectiveChatProvider({
      providers: [global],
      globalProvider: global,
    });
    expect(result).toEqual({ provider: global, source: 'global' });
  });
});

describe('planConversationModelSelection', () => {
  it('applies the pick to the current conversation only', () => {
    expect(planConversationModelSelection({ conversationId: 'c1', providerId: 'conversation' })).toEqual({
      conversationId: 'c1',
      providerId: 'conversation',
    });
    expect(planConversationModelSelection({ conversationId: undefined, providerId: 'conversation' })).toBeNull();
  });

  it('keeps the composer pill on the effective model after a character override is replaced', () => {
    const before = resolveEffectiveChatProvider({
      characterModelProfileId: 'character',
      providers: [global, character, conversation],
      globalProvider: global,
    });
    expect(before.provider?.id).toBe('character');

    const plan = planConversationModelSelection({ conversationId: 'c1', providerId: 'conversation' });
    const after = resolveEffectiveChatProvider({
      conversationProviderId: plan?.providerId,
      characterModelProfileId: 'character',
      providers: [global, character, conversation],
      globalProvider: global,
    });
    expect(after).toEqual({ provider: conversation, source: 'conversation' });
  });
});
