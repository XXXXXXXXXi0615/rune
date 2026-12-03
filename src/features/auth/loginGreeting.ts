/**
 * Rune Login — personalized greeting.
 *
 * Single owner for the login display-name normalisation and the random, stable
 * login greeting. Presentation-only: no store, no storage key, no network.
 *
 * A greeting is chosen once per login attempt (`beginLoginGreetingAttempt`) and
 * then kept for the rest of the page session, so re-renders, route changes,
 * theme switches and clock ticks never re-roll it. `lastId` prevents the same
 * sentence twice in a row without adding persistence.
 */

export const MAX_LOGIN_DISPLAY_NAME = 24;

/** Seed default from an earlier product era — never presented as a chosen name. */
const LEGACY_DEFAULT_DISPLAY_NAME = 'shuri';

export type GreetingPeriod = 'general' | 'early-morning' | 'morning' | 'afternoon' | 'evening' | 'late-night';

export interface LoginGreeting {
  id: string;
  template: string;
  nameless: string;
  periods: GreetingPeriod[];
}

export const LOGIN_GREETINGS: LoginGreeting[] = [
  { id: 'welcome-back', template: '歡迎回來，{name}。', nameless: '歡迎回來。', periods: ['general'] },
  { id: 'met-again-today', template: '今天也見面了，{name}。', nameless: '今天也見面了。', periods: ['general'] },
  { id: 'finally-back', template: '終於回來了，{name}。', nameless: '終於回來了。', periods: ['general'] },
  { id: 'waited', template: '等你很久了，{name}。', nameless: '等你很久了。', periods: ['general'] },
  { id: 'home-again', template: '回家了啊，{name}。', nameless: '回家了啊。', periods: ['general'] },
  { id: 'see-you-again', template: '又見面了，{name}。', nameless: '又見面了。', periods: ['general'] },
  { id: 'good-morning', template: '早安，{name}。', nameless: '早安。', periods: ['early-morning', 'morning'] },
  { id: 'good-afternoon', template: '下午好，{name}。', nameless: '下午好。', periods: ['afternoon'] },
  { id: 'good-evening', template: '晚上好，{name}。', nameless: '晚上好。', periods: ['evening'] },
  { id: 'late-night', template: '夜深了，{name}。', nameless: '夜深了。', periods: ['late-night'] },
  { id: 'still-awake', template: '還沒睡嗎，{name}。', nameless: '還沒睡嗎。', periods: ['late-night'] },
];

const GREETING_BY_ID = new Map(LOGIN_GREETINGS.map((greeting) => [greeting.id, greeting]));

let active: LoginGreeting | null = null;
let lastId: string | null = null;
/** `undefined` = no login happened in this page session; `''` = name intentionally empty. */
let activeName: string | undefined;

export interface LoginGreetingSnapshot {
  greeting: LoginGreeting | null;
  name: string | undefined;
  revision: number;
}

let snapshot: LoginGreetingSnapshot = { greeting: null, name: undefined, revision: 0 };
const listeners = new Set<() => void>();

function publish(): void {
  snapshot = { greeting: active, name: activeName, revision: snapshot.revision + 1 };
  listeners.forEach((listener) => listener());
}

/** Subscribe Home to commit events without adding a store or storage key. */
export function subscribeLoginGreeting(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getLoginGreetingSnapshot(): LoginGreetingSnapshot {
  return snapshot;
}

const graphemeSegmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl
  ? new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' })
  : null;

/** Trim, strip control/bidi characters, collapse whitespace and cap the length. */
export function normalizeLoginDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (graphemeSegmenter) {
    const graphemes = [...graphemeSegmenter.segment(cleaned)].map((part) => part.segment);
    return graphemes.slice(0, MAX_LOGIN_DISPLAY_NAME).join('').trim();
  }
  return [...cleaned].slice(0, MAX_LOGIN_DISPLAY_NAME).join('').trim();
}

/** True when a stored name is a real, user-chosen name. Only the exact legacy
 *  seed value is treated as "no name"; any other spelling (e.g. "Shuri") is a
 *  user choice and is prefilled. */
export function shouldPrefillLoginDisplayName(raw: unknown): boolean {
  const name = normalizeLoginDisplayName(raw);
  return Boolean(name) && name !== LEGACY_DEFAULT_DISPLAY_NAME;
}

/** Time-of-day greeting bucket (device local time). */
export function greetingPeriodFor(now: Date): GreetingPeriod {
  const hour = now.getHours();
  if (hour < 5) return 'late-night';
  if (hour < 7) return 'early-morning';
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  if (hour < 23) return 'evening';
  return 'late-night';
}

function pickGreeting(now: Date, random: () => number): LoginGreeting {
  const period = greetingPeriodFor(now);
  const pool = LOGIN_GREETINGS.filter((greeting) => (
    greeting.periods.includes('general') || greeting.periods.includes(period)
  ));
  const withoutLast = pool.filter((greeting) => greeting.id !== lastId);
  const candidates = withoutLast.length > 0 ? withoutLast : pool;
  const index = Math.min(candidates.length - 1, Math.max(0, Math.floor(random() * candidates.length)));
  return candidates[index]!;
}

/**
 * Pick a preview sentence without committing it. The gate renders this exact
 * value, so React StrictMode's double initialisation can never make the gate
 * and Home disagree.
 */
export function pickLoginGreeting(now: Date = new Date(), random: () => number = Math.random): LoginGreeting {
  return pickGreeting(now, random);
}

/**
 * Commit the sentence the gate actually displayed plus the session name. This is
 * the only place that advances `lastId`, so the next preview excludes it.
 */
export function commitLoginGreeting(greeting: LoginGreeting, rawName: unknown): void {
  active = greeting;
  lastId = greeting.id;
  activeName = normalizeLoginDisplayName(rawName);
  publish();
}

/** Get the current sentence, choosing one only if this page session has none. */
export function ensureLoginGreeting(now: Date = new Date(), random: () => number = Math.random): LoginGreeting {
  if (active) return active;
  const greeting = pickGreeting(now, random);
  active = greeting;
  lastId = greeting.id;
  publish();
  return greeting;
}

/** `undefined` when no login happened in this page session. */
export function getLoginGreetingName(): string | undefined {
  return activeName;
}

/** Reset for unit tests only — never used by product code. */
export function resetLoginGreetingForTests(): void {
  active = null;
  lastId = null;
  activeName = undefined;
  snapshot = { greeting: null, name: undefined, revision: snapshot.revision + 1 };
  listeners.clear();
}

/**
 * Format a greeting for a name. A missing name drops the placeholder and the
 * comma entirely; trailing punctuation on the name never doubles the sentence.
 */
export function formatLoginGreeting(greeting: LoginGreeting | string, rawName: unknown): string {
  const template = typeof greeting === 'string'
    ? LOGIN_GREETINGS.find((entry) => entry.id === greeting)?.template ?? greeting
    : greeting.template;
  const nameless = typeof greeting === 'string'
    ? LOGIN_GREETINGS.find((entry) => entry.id === greeting)?.nameless ?? ''
    : greeting.nameless;
  const name = normalizeLoginDisplayName(rawName)
    .replace(/[。．.!！?？,，、；;：:]+$/u, '')
    .trim();
  if (!name) return nameless || template.replace(/，?\{name\}/g, '');
  return template.split('{name}').join(name);
}

/** Test helper: look up by id without touching session state. */
export function loginGreetingById(id: string): LoginGreeting | undefined {
  return GREETING_BY_ID.get(id);
}
