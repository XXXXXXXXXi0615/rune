import { describe, expect, it } from 'vitest';
import { addToDaily, semanticActivity } from './activityRetention';
const input = { occurredAt: 1000, actor: 'user' as const, kind: 'text_committed' as const, surface: 'journal', sourceId: 'source-1', counts: { committedGraphemes: 123 } };
describe('semantic retention allowlist and aggregation', () => {
  it('keeps numeric counts, stable source identity and collision-free tuples', () => {
    const event = semanticActivity(input);
    expect(addToDaily(undefined, event, 2000).metrics.userCommittedGraphemes).toBe(123);
    expect(semanticActivity({ ...input, occurredAt: 9999 }).id).toBe(event.id);
    expect(semanticActivity({ ...input, surface: 'chat' }).id).not.toBe(event.id);
    expect(semanticActivity({ ...input, sourceRevision: '2' }).id).not.toBe(event.id);
  });
  it('rejects missing identities, raw fields, invalid counts and mixed semantics', () => {
    for (const bad of [
      { ...input, sourceId: undefined }, { ...input, surface: undefined },
      { ...input, counts: { committedGraphemes: -1 } },
      { ...input, counts: { committedGraphemes: 1.5 } },
      { ...input, content: 'private' },
      { ...input, counts: { committedGraphemes: 1, prompt: 'private' } },
      { ...input, durationMs: 1 }, { ...input, actor: 'system' },
    ]) expect(() => semanticActivity(bad as any)).toThrow();
  });
  it('rejects overflow and incompatible aggregate coverage', () => {
    const event = semanticActivity(input);
    expect(() => addToDaily({ localDate: event.localDate, coverageVersion: 1, updatedAt: 1000, metrics: { userCommittedGraphemes: Number.MAX_SAFE_INTEGER } }, event, 2000)).toThrow();
    expect(() => addToDaily({ localDate: event.localDate, coverageVersion: 2, updatedAt: 1000, metrics: {} } as any, event, 2000)).toThrow();
  });
});
