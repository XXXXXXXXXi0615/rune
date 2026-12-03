import { describe, expect, it } from 'vitest';
import { ROADMAP_STATUSES, RUNE_DEVELOPMENT_ROADMAP } from './developmentRoadmap';

describe('Rune Development Roadmap contract', () => {
  it('uses unique stable IDs and only supported statuses', () => {
    const ids = RUNE_DEVELOPMENT_ROADMAP.map(item => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(RUNE_DEVELOPMENT_ROADMAP.every(item => ROADMAP_STATUSES.includes(item.status))).toBe(true);
  });

  it('requires source references for every item and formal acceptance for DONE', () => {
    for (const item of RUNE_DEVELOPMENT_ROADMAP) {
      expect(item.evidence.length).toBeGreaterThan(0);
      expect(item.evidence.every(entry => entry.label.length > 0 && entry.reference.endsWith('.md'))).toBe(true);
      if (item.status === 'DONE') {
        expect(item.evidence.some(entry => /closure|acceptance|release gate/i.test(entry.label))).toBe(true);
      }
    }
  });

  it('preserves verified blockers and does not invent in-progress work', () => {
    expect(RUNE_DEVELOPMENT_ROADMAP.find(item => item.id === 'codex-live-telemetry')?.status).toBe('BLOCKED');
    expect(RUNE_DEVELOPMENT_ROADMAP.find(item => item.id === 'rune-stash-cleanup')?.status).toBe('BLOCKED');
    expect(RUNE_DEVELOPMENT_ROADMAP.find(item => item.id === 'cursor-companion-separation')?.status).toBe('PLANNED');
    expect(RUNE_DEVELOPMENT_ROADMAP.some(item => item.status === 'IN PROGRESS')).toBe(false);
  });
});

