import { describe, expect, it } from 'vitest';
import { renderPromptMarkdown } from '@/utils/markdown';
import { formatPrompt, promptSourceOffset, promptTextareaOffset, updatePromptInput } from './promptFormatting';
describe('Prompt selection boundaries', () => {
  it('does not consume the following line when selection ends at a line start', () => {
    expect(formatPrompt('甲\n乙\n丙\n', 0, 4, 'ul').value).toBe('- 甲\n- 乙\n丙\n');
  });
  it('keeps the leading empty line and all unrelated whitespace', () => {
    expect(formatPrompt('\n  甲\t\n尾  \n', 0, 0, 'h1').value).toBe('# \n  甲\t\n尾  \n');
  });
  it('uses textarea offsets without splitting a surrogate pair', () => {
    const result = formatPrompt('前𝄞日本語後', 1, 6, 'bold');
    expect(result.value).toBe('前**𝄞日本語**後');
    expect(result.value.slice(result.start, result.end)).toBe('𝄞日本語');
  });
  it('places the empty selection inside delimiters for continued typing', () => {
    expect(formatPrompt('甲乙', 1, 1, 'bold')).toEqual({ value: '甲****乙', start: 3, end: 3 });
  });
});

describe('Renderer-compatible formatting', () => {
  it('changes paragraph prefixes without nesting unsupported block types or moving the selected text', () => {
    const source = 'outside\n## 中文正文\n- 第二段\n尾  ';
    const start = source.indexOf('中文');
    const end = source.indexOf('第二段') + 3;
    const result = formatPrompt(source, start, end, 'quote');
    expect(result.value).toBe('outside\n> 中文正文\n> 第二段\n尾  ');
    expect(result.value.slice(result.start, result.end)).toBe('中文正文\n> 第二段');
  });
  it('Normal removes only the affected paragraph prefix and preserves the caret', () => {
    const source = '先前\n### 正文\n後續\t ';
    const cursor = source.indexOf('正文') + 1;
    const result = formatPrompt(source, cursor, cursor, 'normal');
    expect(result).toEqual({ value: '先前\n正文\n後續\t ', start: 4, end: 4 });
  });
  it('wraps each selected line independently so inline code renders on every line', () => {
    expect(formatPrompt('before 甲\n乙 after', 7, 10, 'code')).toEqual({ value: 'before `甲`\n`乙` after', start: 8, end: 13 });
  });
  it('toggles an existing exact emphasis selection instead of nesting markers', () => {
    expect(formatPrompt('前 **中文** 後', 4, 6, 'bold')).toEqual({ value: '前 中文 後', start: 2, end: 4 });
  });
  it('refuses nested emphasis and code fences without altering source', () => {
    for (const [value, start, end, format] of [
      ['**甲**', 2, 3, 'italic'], ['a `b` c', 0, 7, 'code'], ['```js\n甲\n```\n尾', 6, 7, 'h1'],
    ] as const) {
      const result = formatPrompt(value, start, end, format);
      expect(result.value).toBe(value); expect(result.reason).toBeTruthy();
      expect(result.start).toBe(start); expect(result.end).toBe(end);
    }
  });
  it('inserts a renderer-supported divider replacing only the selected text', () => {
    const result = formatPrompt('before replace after', 7, 14, 'divider');
    expect(result.value).toBe('before \n\n---\n\n after');
    expect(renderPromptMarkdown(result.value)).toContain('<hr />');
  });
  it('generated inline and block formats are parsed by the existing renderer', () => {
    for (const [format, tag] of [['h1','h2'],['h2','h3'],['h3','h4'],['bold','strong'],['italic','em'],['ul','ul'],['ol','ol'],['quote','blockquote'],['code','code'],['fence','pre']] as const) {
      const result = formatPrompt('中文 English', 0, 10, format);
      expect(renderPromptMarkdown(result.value)).toContain(`<${tag}>`);
    }
  });
});

describe('Native textarea and canonical line endings', () => {
  it('maps source coordinates through CRLF and preserves mixed untouched endings on input', () => {
    const source = '前\r\n中文\r\n後\n尾';
    expect(promptSourceOffset(source, 3)).toBe(4);
    expect(promptTextareaOffset(source, 4)).toBe(3);
    expect(updatePromptInput(source, '前\n中改文\n後\n尾')).toBe('前\r\n中改文\r\n後\n尾');
    expect(updatePromptInput(source, '前\n中文\n後\n尾')).toBe(source);
  });
  it('formats a CRLF paragraph without altering other lines or tabs', () => {
    expect(formatPrompt('前\r\n中文\r\n後\t ', 3, 5, 'h2').value).toBe('前\r\n## 中文\r\n後\t ');
  });
});
