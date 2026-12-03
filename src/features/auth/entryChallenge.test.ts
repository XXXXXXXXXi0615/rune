import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createEntryChallengeController, ENTRY_CHALLENGE_LIFETIME_MS, ENTRY_CHALLENGE_TYPES, RUNE_WORD_PUZZLES,
  randomBoundedInteger, type EntryChallengeAnswer, type EntryChallengeDefinition, type EntryChallengeType,
} from './entryChallenge';

afterEach(() => vi.restoreAllMocks());

function answer(definition: EntryChallengeDefinition): EntryChallengeAnswer {
  if (definition.type === 'moon-alignment') return { type: definition.type, step: definition.targetStep };
  if (definition.type === 'star-rhythm') return { type: definition.type, sequence: definition.cueSequence };
  const phrase = definition.prompt.match(/「(.+)」/)?.[1] ?? '';
  return {
    type: definition.type,
    puzzleId: definition.puzzleId,
    orderedTokenIds: Array.from(phrase).map(label => definition.tokens.find(item => item.label === label)?.id ?? ''),
  };
}
function wrong(definition: EntryChallengeDefinition): EntryChallengeAnswer {
  if (definition.type === 'moon-alignment') return { type: definition.type, step: (definition.targetStep + 1) % 24 };
  if (definition.type === 'star-rhythm') return { type: definition.type, sequence: [...definition.cueSequence].reverse() };
  const correct = answer(definition) as Extract<EntryChallengeAnswer, { type: 'rune-word-puzzle' }>;
  return { type: definition.type, puzzleId: definition.puzzleId, orderedTokenIds: [...correct.orderedTokenIds].reverse() };
}
function fixture(type: EntryChallengeType = 'moon-alignment') {
  let time = 1_000; let snapshot = {};
  const controller = createEntryChallengeController({ getAuthSnapshot: () => snapshot, now: () => time, eligibleTypes: [type] });
  return { controller, advance: (ms: number) => { time += ms; }, changeAuth: () => { snapshot = {}; } };
}

describe('R1 module definitions', () => {
  it('publishes exactly the three semantic modules and no retired type', () => {
    expect(ENTRY_CHALLENGE_TYPES).toEqual(['moon-alignment', 'rune-word-puzzle', 'star-rhythm']);
  });
  it('has a public fixed 12-item word bank with stable unique IDs', () => {
    expect(RUNE_WORD_PUZZLES).toHaveLength(12);
    expect(new Set(RUNE_WORD_PUZZLES.map(item => item.id)).size).toBe(12);
    for (const item of RUNE_WORD_PUZZLES) {
      expect(item.target).toHaveLength(4); expect(item.distractors).toHaveLength(2);
      expect(new Set([...item.target, ...item.distractors].map(token => token.id)).size).toBe(6);
    }
  });
  for (const type of ENTRY_CHALLENGE_TYPES) it(`${type} generates a non-solved, keyboard-capable 90-second definition`, () => {
    const f = fixture(type); const definition = f.controller.begin('login');
    expect(definition.type).toBe(type);
    expect(definition.expiresAt - definition.createdAt).toBe(ENTRY_CHALLENGE_LIFETIME_MS);
    expect(definition.generationId).toMatch(/^[0-9a-f]{32}$/);
    expect(definition.keyboardCapability).toBeTruthy();
    expect(f.controller.getState().phase).toBe('active');
    if (definition.type === 'moon-alignment') expect(definition.initialStep).not.toBe(definition.targetStep);
    if (definition.type === 'rune-word-puzzle') expect(definition.tokens.length).toBeGreaterThan(definition.answerLength);
    if (definition.type === 'star-rhythm') { expect(definition.cueSequence).toHaveLength(4); expect(definition.beatDurationMs).toBeGreaterThanOrEqual(500); expect(definition.beatDurationMs).toBeLessThanOrEqual(700); }
  });
});

describe('controller correctness and lifecycle', () => {
  for (const type of ENTRY_CHALLENGE_TYPES) it(`${type} uses exact answers and a single-use permit`, () => {
    const f = fixture(type); const definition = f.controller.begin('login');
    expect(f.controller.submit(definition.generationId, wrong(definition))).toBeNull();
    const retry = f.controller.regenerate();
    expect(retry.type).toBe(type); expect(retry.generationId).not.toBe(definition.generationId);
    expect(f.controller.submit(definition.generationId, answer(definition))).toBeNull();
    const permit = f.controller.submit(retry.generationId, answer(retry));
    expect(permit).not.toBeNull(); expect(f.controller.consumePermit(permit!)).toBe(true); expect(f.controller.consumePermit(permit!)).toBe(false);
  });
  it('switching changes module and invalidates the old generation', () => {
    const snapshot = {};
    const controller = createEntryChallengeController({ getAuthSnapshot: () => snapshot });
    const first = controller.begin('login');
    const next = controller.regenerate({ excludeType: first.type });
    expect(next.type).not.toBe(first.type);
    expect(controller.submit(first.generationId, answer(first))).toBeNull();
  });
  it('three failures recommend switching while retry remains in the same module', () => {
    const f = fixture('moon-alignment'); let definition = f.controller.begin('login');
    for (let count = 0; count < 3; count++) {
      expect(f.controller.submit(definition.generationId, wrong(definition))).toBeNull();
      definition = f.controller.regenerate(); expect(definition.type).toBe('moon-alignment');
    }
    expect(f.controller.getState().alternativeRecommended).toBe(true);
  });
  it('expires at exactly 90 seconds and invalidates a passed permit', () => {
    const f = fixture(); const definition = f.controller.begin('login'); const permit = f.controller.submit(definition.generationId, answer(definition));
    f.advance(90_000); f.controller.checkLifecycle();
    expect(f.controller.getState().phase).toBe('expired'); expect(f.controller.consumePermit(permit!)).toBe(false);
  });
  it('auth snapshot changes invalidate active and passed work', () => {
    const f = fixture(); const definition = f.controller.begin('login'); const permit = f.controller.submit(definition.generationId, answer(definition));
    f.changeAuth(); f.controller.checkLifecycle();
    expect(f.controller.getState().phase).toBe('idle'); expect(f.controller.consumePermit(permit!)).toBe(false);
  });
  for (const reason of ['route-leave', 'guest-lounge', 'reload', 'unmount', 'cancel'] as const) it(`${reason} clears challenge and permit`, () => {
    const f = fixture(); const definition = f.controller.begin('login'); const permit = f.controller.submit(definition.generationId, answer(definition));
    f.controller.cancel(reason); expect(f.controller.getState().challenge).toBeNull(); expect(f.controller.consumePermit(permit!)).toBe(false);
  });
  it('dispose is final', () => {
    const f = fixture(); f.controller.begin('login'); f.controller.dispose();
    expect(f.controller.getState().phase).toBe('idle'); expect(() => f.controller.begin('login')).toThrow('disposed');
  });
  for (const intent of ['login', 'first-run'] as const) it(`${intent} consumes before one caller-owned auth action`, () => {
    const f = fixture(); const definition = f.controller.begin(intent); const permit = f.controller.submit(definition.generationId, answer(definition));
    const authAction = vi.fn(); if (permit && f.controller.consumePermit(permit)) authAction(); if (permit && f.controller.consumePermit(permit)) authAction();
    expect(authAction).toHaveBeenCalledTimes(1);
  });
});

describe('unbiased randomness helper', () => {
  it('rejects the modulo-biased tail', () => {
    const word = vi.fn().mockReturnValueOnce(0xffff_ffff).mockReturnValueOnce(17);
    expect(randomBoundedInteger(10, word)).toBe(7); expect(word).toHaveBeenCalledTimes(2);
  });
});
