import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from '@/store/useAppStore';
import {
  INSPIRATION_STORAGE_KEY,
  PROMPT_CATEGORIES,
  createInspirationItem,
  loadInspirationItems,
  resolvePromptCategory,
  saveInspirationItems,
} from './inspirationStorage';

describe('Prompt Library persistence contract', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('loads legacy prompts as other without rewriting storage', () => {
    const legacy = [{ id: 'old', title: 'Legacy', type: 'prompt', content: ' body\n', tags: [], pinned: false, createdAt: '2026-01-01', updatedAt: '2026-01-01' }];
    localStorage.setItem(INSPIRATION_STORAGE_KEY, JSON.stringify(legacy));
    const before = localStorage.getItem(INSPIRATION_STORAGE_KEY);
    const loaded = loadInspirationItems();
    expect(loaded[0].promptCategory ?? 'other').toBe('other');
    expect(localStorage.getItem(INSPIRATION_STORAGE_KEY)).toBe(before);
  });

  it('round-trips prompt whitespace, category and source', () => {
    const item = createInspirationItem({
      type: 'prompt', title: 'Exact', content: '\n  keep me  \n', tags: ['one'],
      promptCategory: 'study', source: 'local note',
    });
    saveInspirationItems([item]);
    expect(loadInspirationItems()[0]).toMatchObject({
      content: '\n  keep me  \n', promptCategory: 'study', source: 'local note',
    });
  });

  it('exposes visual_generation between study and other and resolves it explicitly', () => {
    expect(PROMPT_CATEGORIES.map((entry) => entry.value)).toEqual([
      'airp', 'work', 'study', 'visual_generation', 'other',
    ]);
    expect(PROMPT_CATEGORIES.find((entry) => entry.value === 'visual_generation')).toEqual({
      value: 'visual_generation', label: '圖像／影片',
    });
    expect(resolvePromptCategory('visual_generation')).toBe('visual_generation');
    for (const legacy of ['airp', 'work', 'study', 'other']) {
      expect(resolvePromptCategory(legacy)).toBe(legacy);
    }
    expect(resolvePromptCategory('visual')).toBe('other');
    expect(resolvePromptCategory(undefined)).toBe('other');
    expect(resolvePromptCategory(null)).toBe('other');
  });

  it('loads every legacy category without rewriting stored bytes', () => {
    const legacy = (['airp', 'work', 'study', 'other'] as const).map((promptCategory, index) => ({
      id: `legacy-${promptCategory}`,
      title: `Legacy ${promptCategory}`,
      type: 'prompt',
      content: `body ${promptCategory}\n`,
      tags: ['legacy'],
      pinned: index % 2 === 1,
      promptCategory,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    }));
    const raw = JSON.stringify(legacy);
    localStorage.setItem(INSPIRATION_STORAGE_KEY, raw);
    const loaded = loadInspirationItems();
    expect(loaded.map((item) => item.promptCategory)).toEqual(['airp', 'work', 'study', 'other']);
    expect(localStorage.getItem(INSPIRATION_STORAGE_KEY)).toBe(raw);
  });

  it('round-trips visual_generation with byte-identical canonical markdown and one storage key', () => {
    const content = '\n# 視覺資產\n\n第一行\t有 Tab\n\n```text\n  keep  \n```\n\n';
    const item = createInspirationItem({
      type: 'prompt', title: '視覺資產', content, tags: [], promptCategory: 'visual_generation',
    });
    saveInspirationItems([item]);
    const [loaded] = loadInspirationItems();
    expect(loaded.id).toBe(item.id);
    expect(loaded.promptCategory).toBe('visual_generation');
    expect(loaded.content).toBe(content);
    const promptKeys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key && /inspiration|prompt/i.test(key)) promptKeys.push(key);
    }
    expect(promptKeys).toEqual([INSPIRATION_STORAGE_KEY]);
  });

  it('does not leak prompt title, body or source to activity metadata', () => {
    const log = vi.spyOn(useAppStore.getState(), 'addActivityLog').mockImplementation(() => undefined);
    const item = createInspirationItem({
      type: 'prompt', title: 'PRIVATE TITLE', content: 'PRIVATE BODY', tags: [], source: 'PRIVATE SOURCE',
    });
    saveInspirationItems([item]);
    expect(localStorage.getItem(INSPIRATION_STORAGE_KEY)).toContain('PRIVATE BODY');
    expect(log).not.toHaveBeenCalled();
  });
});
