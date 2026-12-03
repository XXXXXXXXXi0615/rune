export interface VttCue {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

const TIMING = /(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})/;

function toSeconds(hours: string | undefined, minutes: string, seconds: string, fraction: string): number {
  return (Number(hours ?? 0) * 3600) + (Number(minutes) * 60) + Number(seconds) + (Number(fraction) / 10 ** fraction.length);
}

/** Tolerant WebVTT reader: ignores cue identifiers, settings and markup, keeps only real timed text. */
export function parseVtt(raw: string): VttCue[] {
  const cues: VttCue[] = [];
  for (const block of raw.replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = block.split('\n');
    const timingIndex = lines.findIndex(line => line.includes('-->'));
    if (timingIndex < 0) continue;
    const match = lines[timingIndex].match(TIMING);
    if (!match) continue;
    const start = toSeconds(match[1], match[2], match[3], match[4]);
    const end = toSeconds(match[5], match[6], match[7], match[8]);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const text = lines
      .slice(timingIndex + 1)
      .map(line => line.replace(/<[^>]*>/g, '').replace(/\{[^}]*\}/g, ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    cues.push({ start, end, text });
  }
  return cues.sort((a, b) => a.start - b.start || a.end - b.end);
}

export function activeCueAt(cues: readonly VttCue[], time: number): VttCue | null {
  if (!Number.isFinite(time)) return null;
  let found: VttCue | null = null;
  for (const cue of cues) {
    if (time >= cue.start && time < cue.end) found = cue;
  }
  return found;
}

const WORD_SPLIT = /([^\s]+)(\s*)/g;

/** Keeps whitespace as separate tokens so the transcript can rebuild the original spacing. */
export function splitCueTokens(text: string): string[] {
  const tokens: string[] = [];
  for (const match of text.matchAll(WORD_SPLIT)) {
    tokens.push(match[1]);
    if (match[2]) tokens.push(match[2]);
  }
  return tokens;
}

const TOKEN_TRIM = /[^\p{L}\p{N}'’-]/gu;

/** The comparable form of a subtitle token: letters and numbers only, lowercase. */
export function normalizeWordToken(token: string): string {
  return token.replace(TOKEN_TRIM, '').toLowerCase();
}
