import { describe, expect, it } from 'vitest';
import { buildCatalog, vocabularyIdentity, type CatalogEntry } from './catalog';

const bank: CatalogEntry = { language: 'en', sourceId: 'synthetic', sourceVersion: '1', lexemeId: 'bank', senseId: 'finance', term: 'bank', meanings: ['合成：金融機構'] };
const japanese: CatalogEntry = { language: 'ja', sourceId: 'synthetic', sourceVersion: '1', lexemeId: '生', senseId: 'raw', readingId: 'nama', reading: 'なま', term: '生', meanings: ['合成：生的'] };

describe('L1 synthetic catalog identities', () => {
  it('keeps identity across source revisions and display corrections', () => {
    expect(vocabularyIdentity({ ...bank, sourceVersion: '2', term: 'Bank', meanings: ['修訂合成詞義'] })).toBe(vocabularyIdentity(bank));
  });
  it('distinguishes English homographs by stable sense ID', () => {
    expect(vocabularyIdentity({ ...bank, senseId: 'river' })).not.toBe(vocabularyIdentity(bank));
  });
  it('distinguishes Japanese same spelling by reading identity', () => {
    expect(vocabularyIdentity({ ...japanese, readingId: 'sei', reading: 'せい' })).not.toBe(vocabularyIdentity(japanese));
    expect(vocabularyIdentity({ ...japanese, sourceVersion: '2', reading: 'ナマ' })).toBe(vocabularyIdentity(japanese));
  });
  it('keeps language and source namespaces independent without guessing aliases', () => {
    expect(vocabularyIdentity({ ...bank, sourceId: 'another-source' })).not.toBe(vocabularyIdentity(bank));
    expect(vocabularyIdentity({ ...japanese, lexemeId: 'bank', senseId: 'finance' })).not.toBe(vocabularyIdentity(bank));
  });
  it('deduplicates exact identities and returns stable ordering without mutation', () => {
    const input = Object.freeze([Object.freeze(japanese), Object.freeze({ ...bank, meanings: Object.freeze([...bank.meanings]) }), bank]);
    const before = JSON.stringify(input);
    expect(buildCatalog(input)).toEqual(buildCatalog([...input].reverse()));
    expect(buildCatalog(input)).toHaveLength(2);
    expect(JSON.stringify(input)).toBe(before);
    expect(buildCatalog(input)[0]).not.toBe(bank);
  });
  it('rejects conflicting source versions/content for one identity in a batch', () => {
    expect(() => buildCatalog([bank, { ...bank, sourceVersion: '2' }])).toThrow('Conflicting');
    expect(() => buildCatalog([bank, { ...bank, meanings: ['另一份內容'] }])).toThrow('Conflicting');
  });
  it.each([
    { ...bank, senseId: '' }, { ...bank, lexemeId: ' bank' }, { ...bank, sourceVersion: '' },
    { ...bank, meanings: [] }, { ...japanese, readingId: '' }, { ...japanese, reading: '' },
  ])('rejects incomplete catalog metadata %#', entry => {
    expect(() => buildCatalog([entry])).toThrow();
  });
  it('supports an empty approved supply without adding fallback vocabulary', () => {
    expect(buildCatalog([])).toEqual([]);
  });
});
