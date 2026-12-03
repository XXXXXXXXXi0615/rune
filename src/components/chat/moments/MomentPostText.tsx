import type { ReactNode } from 'react';

/** Only explicit HTTP(S) URLs are links; post text is never a detail-route trigger. */
export function MomentPostText({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'，。！？；：、「」『』【】（）]+/gi)) {
    let url = match[0].replace(/[.,!?;:]+$/, '');
    for (const [open, close] of [['(', ')'], ['[', ']'], ['{', '}']]) {
      while (url.endsWith(close) && url.split(close).length > url.split(open).length) url = url.slice(0, -1);
    }
    try {
      const parsed = new URL(url);
      if (!parsed.hostname || !['http:', 'https:'].includes(parsed.protocol)) continue;
    } catch { continue; }
    const start = match.index!;
    parts.push(text.slice(end, start));
    parts.push(<a key={start} href={url}>{url}</a>);
    end = start + url.length;
  }
  parts.push(text.slice(end));
  return <p>{parts}</p>;
}
