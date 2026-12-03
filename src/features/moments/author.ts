import { CURRENT_USER_MOMENT_AUTHOR_ID, type MomentAuthorId } from '@/features/moments/domain';
import { DEFAULT_AGENT_ID } from '@/store/agentIdentity';
import { BUILTIN_LUNARIS_ID } from '@/store/useCharacterStore';
import type { AvatarImageMeta } from '@/types';

export interface MomentAuthorView {
  displayName: string;
  initial: string;
  color: string;
  avatarImage?: AvatarImageMeta;
}

export interface MomentAuthorSources {
  user: MomentAuthorView;
  partner: MomentAuthorView;
  characters: Array<{ id: string; name: string }>;
}

const COMPANION_AGENT_IDS = new Set([
  DEFAULT_AGENT_ID,
  'agent',
  'lunaris',
  'current',
  BUILTIN_LUNARIS_ID,
]);

function firstGlyph(value: string, fallback: string): string {
  return Array.from(value.trim())[0] || fallback;
}

export function resolveMomentAuthor(authorId: MomentAuthorId, sources: MomentAuthorSources): MomentAuthorView {
  if (authorId === CURRENT_USER_MOMENT_AUTHOR_ID) return sources.user;
  const id = authorId.startsWith('agent:') ? authorId.slice('agent:'.length) : authorId;
  if (!id || COMPANION_AGENT_IDS.has(id)) return sources.partner;
  const character = sources.characters.find((item) => item.id === id);
  if (character?.name.trim()) {
    const displayName = character.name.trim();
    return { displayName, initial: firstGlyph(displayName, '角'), color: 'char' };
  }
  return { displayName: '角色', initial: '角', color: 'char' };
}
