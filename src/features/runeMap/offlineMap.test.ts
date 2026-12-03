import { describe, expect, it } from 'vitest';
import { readOfflineSettings } from './offlineMap';

describe('rune.mapOffline.v1', () => {
  class MemoryStorage implements Storage {
    private values = new Map<string, string>();
    get length() { return this.values.size; }
    clear() { this.values.clear(); }
    getItem(key: string) { return this.values.get(key) ?? null; }
    key(index: number) { return [...this.values.keys()][index] ?? null; }
    removeItem(key: string) { this.values.delete(key); }
    setItem(key: string, value: string) { this.values.set(key, value); }
  }

  it('fail-closes malformed, unknown-version and coordinate-bearing settings', () => {
    const storage = new MemoryStorage();
    expect(readOfflineSettings(storage)).toEqual({ version: 1, enabled: false, regionId: null });
    storage.setItem('rune.mapOffline.v1', '{"version":2,"enabled":true,"regionId":"zurich"}');
    expect(readOfflineSettings(storage)).toEqual({ version: 1, enabled: false, regionId: null });
    storage.setItem('rune.mapOffline.v1', '{"version":1,"enabled":true,"regionId":"zurich","lat":25}');
    expect(readOfflineSettings(storage)).toEqual({ version: 1, enabled: false, regionId: null });
    storage.setItem('rune.mapOffline.v1', 'not-json');
    expect(readOfflineSettings(storage)).toEqual({ version: 1, enabled: false, regionId: null });
  });
});
