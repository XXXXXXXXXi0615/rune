import { CURRENT_USER_MOMENT_AUTHOR_ID, type MomentAuthorId } from '@/features/moments/domain';
import { resolveMomentAuthor, type MomentAuthorView } from '@/features/moments/author';
import { useAppStore, selectAgentProfile } from '@/store/useAppStore';
import { useCharacterStore } from '@/store/useCharacterStore';
import { resolveCurrentUserAvatar } from '@/utils/resolveCurrentUserAvatar';
import { useCallback } from 'react';

export function useMomentAuthorLookup() {
  const profile = useAppStore((state) => state.profile);
  const userName = useAppStore((state) => state.userName || '使用者');
  const partner = useAppStore((state) => state.partner);
  const characters = useCharacterStore((state) => state.characters);

  return useCallback((authorId: MomentAuthorId): MomentAuthorView => {
    const avatar = resolveCurrentUserAvatar(profile, userName);
    const agent = selectAgentProfile(partner);
    return resolveMomentAuthor(authorId, {
      user: { displayName: profile.displayName || userName, ...avatar },
      partner: {
        displayName: agent.displayName,
        avatarImage: agent.avatarImage,
        initial: agent.avatarInitial,
        color: agent.avatarColor,
      },
      characters,
    });
  }, [characters, partner, profile, userName]);
}

export function useMomentAuthor(authorId: MomentAuthorId) {
  return useMomentAuthorLookup()(authorId ?? CURRENT_USER_MOMENT_AUTHOR_ID);
}
