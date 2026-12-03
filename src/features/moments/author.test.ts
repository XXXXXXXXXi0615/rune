import { describe, expect, it } from 'vitest';
import { CURRENT_USER_MOMENT_AUTHOR_ID } from './domain';
import { resolveMomentAuthor, type MomentAuthorSources } from './author';

const sources: MomentAuthorSources = {
  user: { displayName: '夜航', initial: '夜', color: 'self' },
  partner: { displayName: '月潮', initial: '月', color: 'char' },
  characters: [
    { id: 'character-luna', name: 'Luna' },
    { id: 'character-selene', name: 'Selene' },
  ],
};

describe('resolveMomentAuthor', () => {
  it('returns the current user for user:self', () => {
    expect(resolveMomentAuthor(CURRENT_USER_MOMENT_AUTHOR_ID, sources).displayName).toBe('夜航');
  });

  it('returns the current partner for companion agent ids', () => {
    expect(resolveMomentAuthor('agent:current', sources).displayName).toBe('月潮');
    expect(resolveMomentAuthor('agent:agent-default', sources).displayName).toBe('月潮');
  });

  it('looks up each character by id instead of reusing the partner name', () => {
    expect(resolveMomentAuthor('agent:character-luna', sources).displayName).toBe('Luna');
    expect(resolveMomentAuthor('agent:character-selene', sources).displayName).toBe('Selene');
  });

  it('does not fall back to the partner name for an unknown agent', () => {
    expect(resolveMomentAuthor('agent:unknown-id', sources).displayName).toBe('角色');
  });
});
