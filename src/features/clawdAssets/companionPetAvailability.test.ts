import { describe, expect, it } from 'vitest';
import { availableCompanionPetPackIds, resolveAvailableCompanionPetPackId } from '../companionPets/companionPetAvailability';

describe('companion pet release availability', () => {
  it('keeps logos unavailable in every release channel', () => {
    expect(availableCompanionPetPackIds({ channel: 'local' })).toEqual(['clawd']);
    expect(availableCompanionPetPackIds({ channel: 'public' })).toEqual(['clawd']);
    expect(availableCompanionPetPackIds({ channel: 'public', publicApprovals: { logos: true } })).toEqual(['clawd']);
  });

  it('deterministically resolves unavailable or invalid selections to CLAWD', () => {
    const publicPolicy = { channel: 'public' as const };
    expect(resolveAvailableCompanionPetPackId('logos', publicPolicy)).toBe('clawd');
    expect(resolveAvailableCompanionPetPackId('unknown', publicPolicy)).toBe('clawd');
    expect(resolveAvailableCompanionPetPackId('logos', { channel: 'local' })).toBe('clawd');
  });
});
