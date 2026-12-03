/** Safe, subset markdown for chat replies. Never returns raw HTML. */

export type InlineNode =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'em'; children: InlineNode[] }
  | { type: 'code'; text: string };

export type BlockNode =
  | { type: 'p'; children: InlineNode[] }
  | { type: 'ul'; items: InlineNode[][] }
  | { type: 'ol'; start: number; items: InlineNode[][] }
  | { type: 'code'; lang: string; text: string };

const FENCE = /^\s*```([\w+-]*)\s*$/;
const UL = /^\s*[-*+]\s+(.*)$/;
const OL = /^\s*(\d+)[.)]\s+(.*)$/;

export function parseChatMarkdown(src: string): BlockNode[] {
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  const blocks: BlockNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const fence = lines[i].match(FENCE);
    if (fence) {
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !FENCE.test(lines[i])) {
        body.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', lang: fence[1] || '', text: body.join('\n') });
      continue;
    }
    if (!lines[i].trim()) {
      i += 1;
      continue;
    }
    const ul = lines[i].match(UL);
    const ol = lines[i].match(OL);
    if (ul || ol) {
      const ordered = Boolean(ol);
      const items: InlineNode[][] = [];
      const start = ordered ? Number.parseInt(ol![1], 10) : 1;
      const kind = ordered ? OL : UL;
      while (i < lines.length) {
        const match = lines[i].match(kind);
        if (!match) break;
        items.push(parseInline(match[match.length - 1]));
        i += 1;
      }
      blocks.push(ordered ? { type: 'ol', start, items } : { type: 'ul', items });
      continue;
    }
    const body = [lines[i]];
    i += 1;
    while (i < lines.length && lines[i].trim() && !FENCE.test(lines[i]) && !UL.test(lines[i]) && !OL.test(lines[i])) {
      body.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: 'p', children: parseInline(body.join('\n')) });
  }
  return blocks;
}

export function parseInline(src: string): InlineNode[] {
  const out: InlineNode[] = [];
  let i = 0;
  let text = '';
  const flush = () => {
    if (text) {
      out.push({ type: 'text', text });
      text = '';
    }
  };
  while (i < src.length) {
    if (src[i] === '`') {
      const end = src.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ type: 'code', text: src.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    const wrapped = takeWrap(src, i, '**') || takeWrap(src, i, '__');
    if (wrapped) {
      flush();
      out.push({ type: 'strong', children: parseInline(wrapped.inner) });
      i = wrapped.end;
      continue;
    }
    const em = takeWrap(src, i, '*') || takeWrap(src, i, '_');
    if (em) {
      flush();
      out.push({ type: 'em', children: parseInline(em.inner) });
      i = em.end;
      continue;
    }
    text += src[i];
    i += 1;
  }
  flush();
  return out.length ? out : [{ type: 'text', text: '' }];
}

function takeWrap(src: string, from: number, mark: string): { inner: string; end: number } | null {
  if (!src.startsWith(mark, from)) return null;
  if (mark === '_' || mark === '*') {
    const prev = from === 0 ? ' ' : src[from - 1];
    if (/[A-Za-z0-9]/.test(prev)) return null;
  }
  const start = from + mark.length;
  const end = src.indexOf(mark, start);
  if (end <= start) return null;
  return { inner: src.slice(start, end), end: end + mark.length };
}

export function markdownPlainText(src: string): string {
  return src
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[\w+-]*\n?/, '').replace(/```$/, ''))
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '');
}

export function formatUsedSeconds(startedAt: number, finishedAt = Date.now()): string {
  const seconds = Math.max(0, Math.round((finishedAt - startedAt) / 1000));
  return `已用 ${seconds} 秒`;
}

export function containsUnsafeMarkup(src: string): boolean {
  return /<\s*script|on\w+\s*=|javascript:/i.test(src);
}
