import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'lunartide-moonlex-v1';
const originalStorage = globalThis.localStorage;
class IsolatedStorage implements Storage {
  values = new Map<string, string>();
  writes: Array<[string, string]> = [];
  failRead = false;
  failWrite = false;
  get length() { return this.values.size; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  clear() { this.values.clear(); }
  removeItem(key: string) { this.values.delete(key); }
  getItem(key: string) { if (this.failRead) throw new Error('read denied'); return this.values.get(key) ?? null; }
  setItem(key: string, value: string) {
    if (this.failWrite) throw new Error('quota exceeded');
    this.writes.push([key, value]); this.values.set(key, value);
  }
}
const entry = {
  id: 'original-manual-id', language: 'ja', term: '  木漏れ日  ', reading: 'こもれび',
  meanings: [' 葉隙陽光 '], phonetic: '', notes: '  keep spaces  ', example: 'Original sentence.',
  exampleTranslation: '原創例句。', tags: ['keep', 'keep'], difficulty: 2 as const, mastery: 'learning', favorite: true,
  createdAt: 1700000000000, updatedAt: 1700000000010, source: { type: 'manual', sourceId: 'original-source' },
};
function fixture(count = 2005) {
  return {
    version: 2,
    state: { schemaVersion: 2, entries: [structuredClone(entry)],
      practiceRecords: Array.from({ length: count }, (_, index) => ({ id: `history-${index}`,
        vocabularyId: index % 2 ? 'original-manual-id' : 'old-removed-word', reviewedAt: 1700000000000 + index,
        result: ['again', 'hard', 'good', 'easy'][index % 4], mode: index % 2 ? 'flip' : 'choice', correct: index % 2 === 0 })),
      selectedEntryId: null, languageFilter: 'ja', practiceDifficulty: 2 },
  };
}
const load = () => import('./useMoonLexStore');
let storage: IsolatedStorage;
beforeEach(() => {
  vi.resetModules(); storage = new IsolatedStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
});
afterEach(() => { Object.defineProperty(globalThis, 'localStorage', { value: originalStorage, configurable: true }); });

async function exerciseAllActions(module: Awaited<ReturnType<typeof load>>) {
  const s = module.useMoonLexStore.getState();
  s.setSelectedEntry(null); s.setLanguageFilter('all'); s.setPracticeDifficulty(5);
  s.toggleFavorite(entry.id); s.updateEntry(entry.id, { notes: 'replacement' });
  s.recordPractice({ id: 'attempted-review', vocabularyId: entry.id, result: 'good', mode: 'flip' });
  expect(s.addEntry({ ...entry, id: 'attempted-add', language: 'ja', mastery: 'new', source: { type: 'manual' } })).toBe('');
  expect(s.deleteEntry(entry.id)).toBe(false);
  await module.useMoonLexStore.persist.rehydrate();
}

const unsafe: Array<[string, () => string]> = [
  ...[1, 3, 999, '2', null].map((version): [string, () => string] => [`version ${String(version)}`, () => JSON.stringify({ ...fixture(3), version })]),
  ['missing version', () => JSON.stringify({ state: fixture(3).state })],
  ['corrupt JSON', () => '{"version":2,"state":'], ['empty bytes', () => ''], ['null payload', () => 'null'],
  ['missing state', () => '{"version":2}'], ['wrong schemaVersion', () => JSON.stringify({ version: 2, state: { ...fixture(3).state, schemaVersion: 3 } })],
  ['missing history', () => JSON.stringify({ version: 2, state: { ...fixture(3).state, practiceRecords: undefined } })],
  ['invalid record', () => JSON.stringify({ version: 2, state: { ...fixture(3).state, practiceRecords: [{ id: 'bad' }] } })],
  ['invalid entry', () => JSON.stringify({ version: 2, state: { ...fixture(3).state, entries: [{ ...entry, id: '' }] } })],
  ['duplicate IDs', () => JSON.stringify({ version: 2, state: { ...fixture(3).state, entries: [entry, entry] } })],
  ['unknown field', () => JSON.stringify({ version: 2, state: { ...fixture(3).state, unrecognizedHistory: ['preserve'] } })],
  ['unknown entry field', () => JSON.stringify({ version: 2, state: { ...fixture(3).state, entries: [{ ...entry, extra: 'preserve' }] } })],
];
describe('MoonLex persisted bytes protection', () => {
  it.each(unsafe)('retains %s through repeated actions and reload', async (_name, bytes) => {
    const raw = bytes(); storage.values.set(KEY, raw);
    let m = await load();
    expect(m.getMoonLexPersistenceStatus().mode).toBe('blocked');
    expect(m.useMoonLexStore.getState().entries).toEqual([]); // Never show a replacement seed catalog.
    for (let index = 0; index < 3; index++) await exerciseAllActions(m);
    expect(storage.getItem(KEY)).toBe(raw); expect(storage.writes).toEqual([]);
    vi.resetModules(); m = await load(); await exerciseAllActions(m);
    m.useMoonLexStore.persist.clearStorage();
    expect(storage.getItem(KEY)).toBe(raw); expect(storage.writes).toEqual([]);
    expect([...storage.values.keys()]).toEqual([KEY]);
  });

  it('loads v2 without normalization or a startup write, preserves 2005 complete records and original IDs', async () => {
    const original = fixture(); const raw = JSON.stringify(original, null, 2); storage.values.set(KEY, raw);
    const m = await load();
    expect(m.useMoonLexStore.getState().entries).toEqual(original.state.entries);
    expect(m.useMoonLexStore.getState().practiceRecords).toEqual(original.state.practiceRecords);
    m.useMoonLexStore.getState().setSelectedEntry(null); // Exact no-op must retain formatting bytes too.
    expect(storage.getItem(KEY)).toBe(raw); expect(storage.writes).toEqual([]);
    m.useMoonLexStore.getState().setLanguageFilter('all');
    const saved = JSON.parse(storage.getItem(KEY)!);
    expect(saved.state.entries).toEqual(original.state.entries);
    expect(saved.state.practiceRecords).toEqual(original.state.practiceRecords);
    expect(saved.version).toBe(2); expect(saved.state.schemaVersion).toBe(2);
    vi.resetModules(); const reloaded = await load();
    expect(reloaded.useMoonLexStore.getState().practiceRecords).toEqual(original.state.practiceRecords);
    expect(reloaded.useMoonLexStore.getState().entries).toEqual(original.state.entries);
  });

  it('keeps manual additions and favorites while appending history without truncation', async () => {
    const original = fixture(); storage.values.set(KEY, JSON.stringify(original)); const m = await load();
    const s = m.useMoonLexStore.getState();
    expect(s.addEntry({ ...entry, id: 'new-manual', language: 'en', term: 'moon', mastery: 'new', source: { type: 'manual' } })).toBe('new-manual');
    s.toggleFavorite(entry.id);
    s.recordPractice({ id: 'new-review', vocabularyId: entry.id, reviewedAt: 1800000000000, result: 'easy', mode: 'choice', correct: true });
    const saved = JSON.parse(storage.getItem(KEY)!);
    expect(saved.state.entries.map((item: { id: string }) => item.id)).toEqual(['new-manual', entry.id]);
    expect(saved.state.entries[1].favorite).toBe(false);
    expect(saved.state.entries[1].notes).toBe(entry.notes);
    expect(saved.state.practiceRecords).toHaveLength(2006);
    expect(saved.state.practiceRecords.slice(1)).toEqual(original.state.practiceRecords);
    vi.resetModules(); const reloaded = await load();
    expect(reloaded.useMoonLexStore.getState().practiceRecords).toEqual(saved.state.practiceRecords);
    expect(reloaded.useMoonLexStore.getState().entries).toEqual(saved.state.entries);
  });

  it('does not publish a successful data mutation when storage write fails, and latches read-only', async () => {
    const raw = JSON.stringify(fixture()); storage.values.set(KEY, raw); const m = await load();
    const before = m.useMoonLexStore.getState(); storage.failWrite = true;
    before.toggleFavorite(entry.id);
    expect(m.getMoonLexPersistenceStatus()).toEqual({ mode: 'blocked', reason: 'storage-write-failed' });
    expect(m.useMoonLexStore.getState().entries).toEqual(before.entries);
    expect(storage.getItem(KEY)).toBe(raw);
    storage.failWrite = false; await exerciseAllActions(m);
    expect(storage.getItem(KEY)).toBe(raw); expect(storage.writes).toEqual([]);
    vi.resetModules(); const reloaded = await load();
    expect(reloaded.useMoonLexStore.getState().entries).toEqual(before.entries);
  });

  it('preserves an externally changed non-null payload and blocks direct persist API writes', async () => {
    storage.values.set(KEY, JSON.stringify(fixture(4))); const m = await load();
    const changed = JSON.stringify({ ...fixture(4), version: 3 }); storage.values.set(KEY, changed);
    m.useMoonLexStore.getState().setLanguageFilter('en');
    expect(m.getMoonLexPersistenceStatus().reason).toBe('external-change');
    m.useMoonLexStore.setState({ languageFilter: 'all' });
    expect(storage.getItem(KEY)).toBe(changed); expect(storage.writes).toEqual([]);
  });

  it('blocks inaccessible storage without throwing or creating seed writes', async () => {
    storage.values.set(KEY, 'untouched'); storage.failRead = true; const m = await load();
    expect(m.getMoonLexPersistenceStatus().reason).toBe('storage-read-failed');
    await exerciseAllActions(m);
    expect(storage.values.get(KEY)).toBe('untouched'); expect(storage.writes).toEqual([]);
  });

  it('allows a fresh install to save only the existing key at the existing version', async () => {
    const m = await load(); expect(m.getMoonLexPersistenceStatus().mode).toBe('fresh');
    expect(storage.writes).toEqual([]);
    m.useMoonLexStore.getState().setLanguageFilter('all');
    expect([...storage.values.keys()]).toEqual([KEY]);
    expect(JSON.parse(storage.getItem(KEY)!).version).toBe(2);
  });

  it('retains an intentionally empty v2 catalog without restoring seeds', async () => {
    const data = fixture(0); data.state.entries = [];
    const raw = JSON.stringify(data); storage.values.set(KEY, raw);
    const m = await load();
    expect(m.getMoonLexPersistenceStatus().mode).toBe('compatible');
    expect(m.useMoonLexStore.getState().entries).toEqual([]);
    expect(storage.getItem(KEY)).toBe(raw); expect(storage.writes).toEqual([]);
  });
});

it.each([1, 2])('protects the actual Home widget consumer for persisted v%s', async (version) => {
  const payload = { ...fixture(), version }; const raw = JSON.stringify(payload); storage.values.set(KEY, raw);
  const m = await load();
  const { createElement, act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { MemoryRouter } = await import('react-router-dom');
  const { MoonLexHomeWidget } = await import('@/components/home/MoonLexHomeWidget');
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  try {
    await act(async () => { root.render(createElement(MemoryRouter, null, createElement(MoonLexHomeWidget, { size: 'medium' }))); });
    if (version === 1) {
      expect(host.querySelector('.moonlex-widget-idle')).toBeNull();
      await act(async () => { (host.querySelector('.moonlex-widget-segment button') as HTMLButtonElement).click(); });
      expect(storage.getItem(KEY)).toBe(raw); expect(storage.writes).toEqual([]);
    } else {
      await act(async () => { (host.querySelector('.moonlex-widget-idle') as HTMLButtonElement).click(); });
      await act(async () => { (host.querySelector('.moonlex-widget-flip') as HTMLButtonElement).click(); });
      await act(async () => { (host.querySelector('.moonlex-widget-rating button:last-child') as HTMLButtonElement).click(); });
      const saved = JSON.parse(storage.getItem(KEY)!);
      expect(saved.state.practiceRecords).toHaveLength(2006);
      expect(saved.state.practiceRecords.slice(1)).toEqual(payload.state.practiceRecords);
      expect(m.useMoonLexStore.getState().practiceRecords).toHaveLength(2006);
    }
    const beforeSettlement = storage.getItem(KEY);
    const { deriveDailySettlement } = await import('@/features/calendar/dailySettlement');
    const state = m.useMoonLexStore.getState();
    const settlement = deriveDailySettlement('2023-11-14', { quests: [], checkIns: [], focusSessions: [],
      hydrationEntries: [], hydrationTargetMl: 2000, moonlexEntries: state.entries, moonlexPracticeRecords: state.practiceRecords });
    expect(typeof settlement.fingerprint).toBe('string');
    expect(storage.getItem(KEY)).toBe(beforeSettlement);
  } finally {
    await act(async () => { root.unmount(); }); host.remove();
    delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  }
});
