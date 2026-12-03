export type PromptFormat = 'normal' | 'h1' | 'h2' | 'h3' | 'bold' | 'italic' | 'ul' | 'ol' | 'quote' | 'divider' | 'code' | 'fence';
export type TextEdit = { value: string; start: number; end: number; reason?: string };

const blockPrefix = /^(?:#{1,6}[ \t]+|>[ \t]?|[ \t]*[-*][ \t]+|[ \t]*\d+[.)][ \t]+)/;

/** Match the existing renderer's triple-backtick fence grammar, without rewriting it. */
function touchesFence(value: string, from: number, to: number) {
  let fenced = false;
  let offset = 0;
  for (const line of value.split('\n')) {
    const opening = /^\s*```[\w-]*\s*$/.test(line);
    const closing = /^\s*```\s*$/.test(line);
    const overlaps = offset <= to && offset + line.length >= from;
    if (overlaps && (fenced || opening)) return true;
    if (!fenced && opening) fenced = true;
    else if (fenced && closing) fenced = false;
    offset += line.length + 1;
  }
  return false;
}

function cutsInlineFormat(value: string, start: number, end: number) {
  const patterns = [/\*\*[^*]+\*\*/g, /(?<!\*)\*[^*\r\n]+\*(?!\*)/g, /`[^`\r\n]+`/g];
  return patterns.some((pattern) => [...value.matchAll(pattern)].some((match) => {
    const from = match.index;
    const to = from + match[0].length;
    return start < to && end > from && !(start <= from && end >= to)
      || (start === end && start > from && start < to);
  }));
}

/** UTF-16 offsets follow the textarea. Unaffected source is never normalized. */
export function formatPrompt(value: string, start: number, end: number, format: PromptFormat): TextEdit {
  const unchanged = (reason: string): TextEdit => ({ value, start, end, reason });
  if (touchesFence(value, start, end > start ? end - 1 : end)) return unchanged('程式碼區塊內請直接編輯原文，避免插入無法顯示的格式。');
  const selected = value.slice(start, end);
  const eol = value.includes('\r\n') ? '\r\n' : '\n';
  const replace = (from: number, to: number, text: string, nextStart: number, nextEnd: number): TextEdit => ({
    value: value.slice(0, from) + text + value.slice(to), start: nextStart, end: nextEnd,
  });

  if (format === 'bold' || format === 'italic' || format === 'code') {
    const marker = format === 'bold' ? '**' : format === 'italic' ? '*' : '`';
    // Undo the same format when the selection is exactly inside its delimiters.
    const before = value.slice(0, start);
    const after = value.slice(end);
    const surrounded = before.endsWith(marker) && after.startsWith(marker)
      && (format !== 'italic' || (!before.endsWith('**') && !after.startsWith('**')));
    if (surrounded && !/[`*\r\n]/.test(selected)) {
      return replace(start - marker.length, end + marker.length, selected, start - marker.length, end - marker.length);
    }
    // The shared renderer cannot reliably parse nested emphasis/code or multiline
    // inline delimiters. Keep unsupported source untouched and explain locally.
    if (cutsInlineFormat(value, start, end) || /[`*]/.test(selected) || (format === 'code' && /!?\[[^\]]*\]\(/.test(selected))
      || /[`*]$/.test(before) || /^[`*]/.test(after)) {
      return unchanged('這段文字已有格式標記；請先取消原格式，或直接編輯 Markdown 原文。');
    }
    if (!selected) return replace(start, end, marker + marker, start + marker.length, start + marker.length);
    const parts = selected.split(/(\r?\n)/);
    const wrapped = parts.map((part, index) => index % 2 || !part ? part : marker + part + marker).join('');
    const first = parts[0] ? marker.length : 0;
    const last = parts[parts.length - 1] ? marker.length : 0;
    return replace(start, end, wrapped, start + first, start + wrapped.length - last);
  }

  if (format === 'divider') {
    if (cutsInlineFormat(value, start, end)) return unchanged('請選取完整的格式文字，避免分隔線切斷原有標記。');
    const before = value.slice(0, start);
    const after = value.slice(end);
    const leading = !before || before.endsWith(eol + eol) ? '' : before.endsWith(eol) ? eol : eol + eol;
    const trailing = after.startsWith(eol + eol) ? '' : after.startsWith(eol) ? eol : eol + eol;
    const text = leading + '---' + trailing;
    return replace(start, end, text, start + text.length, start + text.length);
  }

  const from = start === 0 ? 0 : value.lastIndexOf('\n', start - 1) + 1;
  const last = end > start && value[end - 1] === '\n' ? end - 1 : end;
  const nextBreak = value.indexOf('\n', last);
  let to = nextBreak < 0 ? value.length : nextBreak;
  if (value[to - 1] === '\r') to -= 1;
  const block = value.slice(from, to);
  if (format === 'fence') {
    if (/^\s*```/m.test(block)) return unchanged('選取內容已有程式碼圍欄，請直接編輯原文。');
    const opening = '```' + eol;
    return replace(from, to, opening + block + eol + '```', start + opening.length, Math.min(end, to) + opening.length);
  }

  const changes: { from: number; to: number; text: string }[] = [];
  let offset = from;
  block.split('\n').forEach((line, index) => {
    const old = line.match(blockPrefix)?.[0] ?? '';
    const text = format === 'normal' ? '' : format === 'ul' ? '- ' : format === 'ol' ? `${index + 1}. ` : format === 'quote' ? '> ' : '#'.repeat(Number(format[1])) + ' ';
    changes.push({ from: offset, to: offset + old.length, text });
    offset += line.length + 1;
  });
  const map = (position: number) => {
    let delta = 0;
    for (const change of changes) {
      if (position < change.from) break;
      if (position <= change.to) return change.from + delta + change.text.length;
      delta += change.text.length - (change.to - change.from);
    }
    return position + delta;
  };
  let result = value;
  for (const change of [...changes].reverse()) result = result.slice(0, change.from) + change.text + result.slice(change.to);
  return { value: result, start: map(start), end: map(end) };
}

/** Native textareas collapse CRLF to LF; translate offsets without changing source. */
export function promptSourceOffset(value: string, textareaOffset: number) {
  let source = 0;
  let visible = 0;
  while (source < value.length && visible < textareaOffset) {
    source += value[source] === '\r' && value[source + 1] === '\n' ? 2 : 1;
    visible += 1;
  }
  return source;
}
export const promptTextareaOffset = (value: string, sourceOffset: number) => value.slice(0, sourceOffset).replace(/\r\n/g, '\n').length;

/** Patch only the changed input range, preserving untouched source line endings. */
export function updatePromptInput(previous: string, input: string) {
  const visible = previous.replace(/\r\n/g, '\n');
  if (visible === input) return previous;
  let from = 0;
  while (from < visible.length && from < input.length && visible[from] === input[from]) from += 1;
  let tail = 0;
  while (tail < visible.length - from && tail < input.length - from && visible[visible.length - tail - 1] === input[input.length - tail - 1]) tail += 1;
  const start = promptSourceOffset(previous, from);
  const end = promptSourceOffset(previous, visible.length - tail);
  const added = input.slice(from, input.length - tail);
  return previous.slice(0, start) + (previous.includes('\r\n') ? added.replace(/\n/g, '\r\n') : added) + previous.slice(end);
}
