import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { MomentPostText } from '@/components/chat/moments/MomentPostText';
function render(text: string) {
  const node = document.createElement('div'); node.innerHTML = renderToStaticMarkup(createElement(MomentPostText, { text })); return node;
}
describe('Moments plain text / explicit URL boundary', () => {
  it('never turns numbers, phone-like text, markdown or HTML into interactive text', () => {
    const text = '111111111111111 中文 abc 123-456-7890 www.example.com <a href="/x">text</a> [note] javascript:alert(1)';
    const node = render(text); expect(node.textContent).toBe(text); expect(node.querySelectorAll('a,button')).toHaveLength(0);
  });
  it('preserves punctuation and multiline text outside intentional HTTP(S) URLs', () => {
    const text = '（http://example.com/test），\nhttps://example.com/a(b)?x=1&y=2. End';
    const node = render(text); expect(node.textContent).toBe(text);
    expect([...node.querySelectorAll('a')].map(a => a.getAttribute('href'))).toEqual(['http://example.com/test', 'https://example.com/a(b)?x=1&y=2']);
  });
  it('rejects malformed explicit URLs and keeps markup inert', () => {
    const text = 'https:// https://[bad] <script>bad()</script>';
    const node = render(text); expect(node.textContent).toBe(text); expect(node.querySelectorAll('a,script')).toHaveLength(0);
  });
  it('does not include an unmatched closing parenthesis or period in a URL', () => {
    const node = render('(https://example.com/a).');
    expect(node.textContent).toBe('(https://example.com/a).'); expect(node.querySelector('a')?.getAttribute('href')).toBe('https://example.com/a');
  });
});
