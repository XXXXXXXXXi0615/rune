import type { ProviderConfig } from '@/types';

export type ChatModelSource = 'conversation' | 'character' | 'global';

export type EffectiveChatProvider = {
  provider: ProviderConfig | null;
  source: ChatModelSource;
};

function findEnabled(providers: ProviderConfig[], id?: string | null) {
  if (!id) return undefined;
  return providers.find((provider) => provider.id === id && provider.enabled);
}

/**
 * Resolve the model that the composer should show and that generation should use.
 * Priority: this conversation's override → the character's assigned profile → the global default.
 */
export function resolveEffectiveChatProvider({
  conversationProviderId,
  characterModelProfileId,
  providers,
  globalProvider,
}: {
  conversationProviderId?: string | null;
  characterModelProfileId?: string | null;
  providers: ProviderConfig[];
  globalProvider?: ProviderConfig | null;
}): EffectiveChatProvider {
  const fromConversation = findEnabled(providers, conversationProviderId);
  if (fromConversation) return { provider: fromConversation, source: 'conversation' };

  const fromCharacter = findEnabled(providers, characterModelProfileId);
  if (fromCharacter) return { provider: fromCharacter, source: 'character' };

  if (globalProvider) return { provider: globalProvider, source: 'global' };
  return { provider: null, source: 'global' };
}

export function planConversationModelSelection({
  conversationId,
  providerId,
}: {
  conversationId?: string | null;
  providerId: string;
}): { conversationId: string; providerId: string } | null {
  if (!conversationId) return null;
  return { conversationId, providerId };
}
