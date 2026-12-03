/** Local entry ritual only. Browser code/DevTools can bypass this; it is not
 * CAPTCHA, an auth credential, or an additional security boundary.
 */
export const ENTRY_CHALLENGE_LIFETIME_MS = 90_000;
export const ENTRY_CHALLENGE_TYPES = ['moon-alignment', 'rune-word-puzzle', 'star-rhythm'] as const;
export type EntryChallengeType = typeof ENTRY_CHALLENGE_TYPES[number];
export type EntryChallengeIntent = 'login' | 'first-run';
export type EntryChallengePhase = 'idle' | 'active' | 'passed' | 'failed' | 'expired';
export const STAR_POSITION_IDS = ['star-1', 'star-2', 'star-3', 'star-4'] as const;
export type StarPositionId = typeof STAR_POSITION_IDS[number];
export interface RuneWordToken { readonly id: string; readonly label: string }
export type EntryChallengeAnswer =
  | { readonly type: 'moon-alignment'; readonly step: number }
  | { readonly type: 'rune-word-puzzle'; readonly puzzleId: string; readonly orderedTokenIds: readonly string[] }
  | { readonly type: 'star-rhythm'; readonly sequence: readonly StarPositionId[] };
export type EntryChallengeCancellation = 'route-leave' | 'guest-lounge' | 'reload' | 'unmount' | 'auth-change' | 'cancel';

const randomWord = (): number => crypto.getRandomValues(new Uint32Array(1))[0];
/** Rejection sampling, including the full uint32 range; no modulo bias. */
export function randomBoundedInteger(bound: number, word: () => number = randomWord): number {
  if (!Number.isSafeInteger(bound) || bound < 1 || bound > 0x1_0000_0000) throw new RangeError('Invalid random bound');
  const limit = Math.floor(0x1_0000_0000 / bound) * bound;
  let value: number;
  do {
    value = word();
    if (!Number.isInteger(value) || value < 0 || value >= 0x1_0000_0000) throw new RangeError('Invalid random word');
  } while (value >= limit);
  return value % bound;
}
function shuffle<T>(values: readonly T[]): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomBoundedInteger(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
interface Metadata {
  generationId: string;
  type: EntryChallengeType;
  createdAt: number;
  expiresAt: number;
  instructionKey: string;
  keyboardCapability: 'step-controls' | 'ordered-buttons' | 'numbered-buttons';
  reducedMotionCapability: 'static' | 'discrete';
  requiresAccessibleAlternative: false;
}
export type EntryChallengeDefinition = Readonly<Metadata & (
  | { type: 'moon-alignment'; initialStep: number; targetStep: number; min: 0; max: 23; degreesPerStep: 15 }
  | { type: 'rune-word-puzzle'; puzzleId: string; prompt: string; tokens: readonly RuneWordToken[]; answerLength: number }
  | { type: 'star-rhythm'; positions: readonly StarPositionId[]; cueSequence: readonly StarPositionId[]; sequenceLength: 4; beatDurationMs: 600 }
)>;
interface RuneWordPuzzleRecord {
  readonly id: string;
  readonly prompt: string;
  readonly target: readonly RuneWordToken[];
  readonly distractors: readonly RuneWordToken[];
}
const token = (puzzleId: string, index: number, label: string): RuneWordToken => Object.freeze({ id: `${puzzleId}-${index}`, label });
const puzzle = (id: string, phrase: string, distractors: string): RuneWordPuzzleRecord => Object.freeze({
  id,
  prompt: `依提示排列「${phrase}」`,
  target: Object.freeze(Array.from(phrase).map((label, index) => token(id, index, label))),
  distractors: Object.freeze(Array.from(distractors).map((label, index) => token(id, index + phrase.length, label))),
});
/** Public, fixed and deliberately non-secret. None use identity or user data. */
export const RUNE_WORD_PUZZLES: readonly RuneWordPuzzleRecord[] = Object.freeze([
  puzzle('tide-01', '月光歸潮', '星霧'), puzzle('tide-02', '星河入夢', '月風'),
  puzzle('tide-03', '霜夜聽風', '潮光'), puzzle('tide-04', '銀月照海', '夢星'),
  puzzle('tide-05', '晨星引路', '霧潮'), puzzle('tide-06', '靜海藏月', '風河'),
  puzzle('tide-07', '微光成詩', '夜星'), puzzle('tide-08', '流星越野', '月海'),
  puzzle('tide-09', '潮聲喚夢', '霜光'), puzzle('tide-10', '月影穿林', '星風'),
  puzzle('tide-11', '雲海見光', '潮夜'), puzzle('tide-12', '霜花映月', '夢河'),
]);
interface Generation { definition: EntryChallengeDefinition; target: EntryChallengeAnswer }
interface GenerationOptions { eligibleTypes?: readonly EntryChallengeType[]; excludeType?: EntryChallengeType; accessibleAlternativeAvailable?: boolean }
function metadata(type: EntryChallengeType, now: number): Metadata {
  return {
    generationId: Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join(''),
    type, createdAt: now, expiresAt: now + ENTRY_CHALLENGE_LIFETIME_MS,
    instructionKey: `entryChallenge.${type}.instruction`,
    keyboardCapability: type === 'moon-alignment' ? 'step-controls' : type === 'rune-word-puzzle' ? 'ordered-buttons' : 'numbered-buttons',
    reducedMotionCapability: type === 'star-rhythm' ? 'discrete' : 'static', requiresAccessibleAlternative: false,
  };
}
function generate(now: number, options: GenerationOptions): Generation {
  const eligible = [...new Set(options.eligibleTypes ?? ENTRY_CHALLENGE_TYPES)]
    .filter((type): type is EntryChallengeType => ENTRY_CHALLENGE_TYPES.includes(type as EntryChallengeType));
  const switched = eligible.filter(type => type !== options.excludeType);
  const alternatives = switched.length ? switched : eligible;
  if (!alternatives.length) throw new RangeError('No entry challenge type available');
  const type = alternatives[randomBoundedInteger(alternatives.length)];
  const base = metadata(type, now);
  if (type === 'moon-alignment') {
    const targetStep = randomBoundedInteger(24);
    const initialStep = (targetStep + 1 + randomBoundedInteger(23)) % 24;
    return { definition: Object.freeze({ ...base, type, initialStep, targetStep, min: 0, max: 23, degreesPerStep: 15 }), target: Object.freeze({ type, step: targetStep }) };
  }
  if (type === 'rune-word-puzzle') {
    const record = RUNE_WORD_PUZZLES[randomBoundedInteger(RUNE_WORD_PUZZLES.length)];
    return {
      definition: Object.freeze({ ...base, type, puzzleId: record.id, prompt: record.prompt, tokens: Object.freeze(shuffle([...record.target, ...record.distractors])), answerLength: record.target.length }),
      target: Object.freeze({ type, puzzleId: record.id, orderedTokenIds: Object.freeze(record.target.map(item => item.id)) }),
    };
  }
  const sequence = Object.freeze(Array.from({ length: 4 }, () => STAR_POSITION_IDS[randomBoundedInteger(STAR_POSITION_IDS.length)]));
  return { definition: Object.freeze({ ...base, type, positions: STAR_POSITION_IDS, cueSequence: sequence, sequenceLength: 4, beatDurationMs: 600 }), target: Object.freeze({ type, sequence }) };
}
function matches(target: EntryChallengeAnswer, answer: EntryChallengeAnswer): boolean {
  if (target.type !== answer.type) return false;
  if (target.type === 'moon-alignment' && answer.type === 'moon-alignment') return Number.isInteger(answer.step) && answer.step === target.step;
  if (target.type === 'rune-word-puzzle' && answer.type === 'rune-word-puzzle') return answer.puzzleId === target.puzzleId && answer.orderedTokenIds.length === target.orderedTokenIds.length && target.orderedTokenIds.every((id, index) => answer.orderedTokenIds[index] === id);
  return target.type === 'star-rhythm' && answer.type === 'star-rhythm' && answer.sequence.length === target.sequence.length && target.sequence.every((id, index) => answer.sequence[index] === id);
}
export interface EntryCompletionPermit { readonly generationId: string }
export interface EntryChallengeState {
  readonly phase: EntryChallengePhase; readonly intent: EntryChallengeIntent | null; readonly challenge: EntryChallengeDefinition | null;
  readonly consecutiveFailures: number; readonly alternativeRecommended: boolean;
}
/** One ephemeral controller per AuthGate mount. It never receives credentials or calls auth. */
export function createEntryChallengeController(options: { getAuthSnapshot: () => unknown; now?: () => number } & GenerationOptions) {
  const now = options.now ?? Date.now;
  let phase: EntryChallengePhase = 'idle'; let intent: EntryChallengeIntent | null = null; let generation: Generation | null = null;
  let snapshot: unknown; let permit: EntryCompletionPermit | null = null; let failures = 0; let disposed = false;
  const cancel = (reason: EntryChallengeCancellation = 'cancel') => { void reason; phase = 'idle'; intent = null; generation = null; permit = null; snapshot = undefined; failures = 0; };
  const checkLifecycle = () => {
    if (!generation) return;
    if (options.getAuthSnapshot() !== snapshot) { cancel('auth-change'); return; }
    if ((phase === 'active' || phase === 'passed') && now() >= generation.definition.expiresAt) { phase = 'expired'; permit = null; }
  };
  const activate = (nextIntent: EntryChallengeIntent, nextOptions: GenerationOptions) => {
    if (disposed) throw new Error('Entry challenge controller disposed');
    generation = generate(now(), { ...options, ...nextOptions }); snapshot = options.getAuthSnapshot(); permit = null; intent = nextIntent; phase = 'active';
    return generation.definition;
  };
  return {
    begin(nextIntent: EntryChallengeIntent) { checkLifecycle(); if (phase !== 'idle') throw new Error('Entry challenge already started; regenerate explicitly'); return activate(nextIntent, {}); },
    regenerate(nextOptions: GenerationOptions = {}) {
      checkLifecycle(); if (!intent || !generation) throw new Error('No entry intent');
      const retryType = generation.definition.type;
      return activate(intent, nextOptions.eligibleTypes || nextOptions.excludeType ? nextOptions : { ...nextOptions, eligibleTypes: [retryType] });
    },
    getState(): EntryChallengeState { checkLifecycle(); return Object.freeze({ phase, intent, challenge: generation?.definition ?? null, consecutiveFailures: failures, alternativeRecommended: failures >= 3 }); },
    submit(generationId: string, answer: EntryChallengeAnswer): EntryCompletionPermit | null {
      checkLifecycle(); if (disposed || phase !== 'active' || generation?.definition.generationId !== generationId) return null;
      if (!matches(generation.target, answer)) { phase = 'failed'; failures++; return null; }
      phase = 'passed'; failures = 0; permit = Object.freeze({ generationId }); return permit;
    },
    consumePermit(candidate: EntryCompletionPermit): boolean { checkLifecycle(); if (disposed || phase !== 'passed' || candidate !== permit) return false; cancel(); return true; },
    checkLifecycle, cancel, dispose() { cancel('unmount'); disposed = true; },
  };
}
