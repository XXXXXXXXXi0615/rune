import { describe, expect, it } from 'vitest';
import {
  containsUnsafeMarkup,
  formatUsedSeconds,
  markdownPlainText,
  parseChatMarkdown,
} from './chatMarkdown';
import { planAssistantRegenerate } from './chatRegenerate';

describe('parseChatMarkdown', () => {
  it('parses paragraphs, emphasis, and inline code', () => {
    const blocks = parseChatMarkdown('Hello **bold** and *italic* plus `code`.');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('p');
    if (blocks[0].type !== 'p') return;
    const types = blocks[0].children.map((node) => node.type);
    expect(types).toContain('strong');
    expect(types).toContain('em');
    expect(types).toContain('code');
  });

  it('parses lists and fenced code', () => {
    const src = ['- one', '- two', '', '1. first', '', '```ts', '<script>alert(1)</script>', '```'].join('\n');
    const blocks = parseChatMarkdown(src);
    expect(blocks[0]).toMatchObject({ type: 'ul' });
    expect(blocks[1]).toMatchObject({ type: 'ol', start: 1 });
    expect(blocks[2]).toMatchObject({ type: 'code', lang: 'ts' });
    if (blocks[2].type === 'code') {
      expect(blocks[2].text).toContain('<script>alert(1)</script>');
    }
  });

  it('treats HTML as plain text, never as a node type', () => {
    const blocks = parseChatMarkdown('<img src=x onerror=alert(1)> and <script>x</script>');
    const json = JSON.stringify(blocks);
    expect(json).not.toMatch(/"type":"html"/);
    expect(json).toContain('<img src=x onerror=alert(1)>');
    expect(containsUnsafeMarkup('<img src=x onerror=alert(1)>')).toBe(true);
  });

  it('does not execute or drop raw markup when flattening', () => {
    const raw = 'See `safe` and <b>unsafe</b>';
    expect(markdownPlainText(raw)).toContain('<b>unsafe</b>');
    expect(markdownPlainText(raw)).toContain('safe');
  });
});

describe('formatUsedSeconds', () => {
  it('rounds elapsed milliseconds to seconds', () => {
    expect(formatUsedSeconds(1000, 6400)).toBe('已用 5 秒');
    expect(formatUsedSeconds(1000, 1000)).toBe('已用 0 秒');
  });
});

describe('planAssistantRegenerate', () => {
  const messages = [
    { id: 'u1', sender: 'me', type: 'text', content: '請列出步驟' },
    { id: 'a1', sender: 'assistant', type: 'text', content: '第一則' },
    { id: 'a2', sender: 'assistant', type: 'text', content: '第二則' },
    { id: 'u2', sender: 'me', type: 'text', content: '下一個問題' },
    { id: 'a3', sender: 'assistant', type: 'text', content: '新回覆' },
  ];

  it('removes the whole assistant turn after the preceding user message', () => {
    expect(planAssistantRegenerate(messages, 'a1')).toEqual({
      userMessageId: 'u1',
      userText: '請列出步驟',
      removeIds: ['a1', 'a2'],
    });
    expect(planAssistantRegenerate(messages, 'a3')?.removeIds).toEqual(['a3']);
  });

  it('returns null for user messages or a missing predecessor', () => {
    expect(planAssistantRegenerate(messages, 'u1')).toBeNull();
    expect(planAssistantRegenerate([{ id: 'a1', sender: 'assistant', type: 'text', content: '孤則' }], 'a1')).toBeNull();
  });
});
