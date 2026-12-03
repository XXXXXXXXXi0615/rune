/**
 * Rune Lexicon — Daily Rotation Production acceptance (§5 of the Owner directive).
 * Real 5173 dev server, real daily key `lunartide-moonlex-daily-v1`, real 240-word batch.
 */
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';
import { DAILY_CANDIDATES, DAILY_CANDIDATES_SIGNATURE } from '../src/data/lexicon/daily-candidates-v1';

const WB = 'lunartide-moonlex-v1';
const DAILY = 'lunartide-moonlex-daily-v1';
const AFTER = path.join(process.cwd(), 'docs/reports/evidence/rune-lexicon-daily-production/after');
fs.mkdirSync(AFTER, { recursive: true });

const identityOf = (candidate: typeof DAILY_CANDIDATES[number]) => JSON.stringify([
  candidate.language, candidate.sourceId, candidate.lexemeId, candidate.senseId,
  candidate.language === 'ja' ? candidate.readingId : null,
]);
const IDENTITIES = DAILY_CANDIDATES.map(identityOf);
const EN_IDS = DAILY_CANDIDATES.filter(c => c.language === 'en').map(identityOf);
const JA_IDS = DAILY_CANDIDATES.filter(c => c.language === 'ja').map(identityOf);
const TERM_OF = new Map<string, string>(DAILY_CANDIDATES.map(c => [identityOf(c), c.term]));
const DIFFICULTY_OF = new Map<string, number>(DAILY_CANDIDATES.map(c => [identityOf(c), c.difficulty]));
const VERSION_OF = new Map<string, string>(DAILY_CANDIDATES.map(c => [identityOf(c), c.sourceVersion]));
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

function dayKeyIn(zone: string, atMs = Date.now()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, calendar: 'iso8601', numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(atMs);
  const part = (name: string) => parts.find(item => item.type === name)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

const t0 = 1700000000000;
const word = (id: string, language: 'en' | 'ja', term: string, meanings: string[], extra: Record<string, unknown> = {}, index = 0) => ({
  id, language, term, meanings, tags: ['synthetic'], difficulty: 2, mastery: 'learning', favorite: false,
  source: { type: 'manual' }, createdAt: t0 + index, updatedAt: t0 + index, ...extra,
});
const WORDS = [
  word('dr-linger', 'en', 'linger', ['逗留；縈繞'], { phonetic: '/ˈlɪŋɡə/' }, 0),
  word('dr-glimmer', 'en', 'glimmer', ['微光'], { phonetic: '/ˈɡlɪm.ɚ/' }, 1),
  word('dr-tide', 'en', 'tide', ['潮汐'], {}, 2),
  word('dr-harbor', 'en', 'harbor', ['港灣'], {}, 3),
  word('dr-komorebi', 'ja', '木漏れ日', ['葉隙間的陽光'], { reading: 'こもれび' }, 4),
  word('dr-nagori', 'ja', '名残', ['餘韻'], { reading: 'なごり' }, 5),
  word('dr-yasuragi', 'ja', '安らぎ', ['平靜'], { reading: 'やすらぎ' }, 6),
  word('dr-tsukiakari', 'ja', '月明かり', ['月光'], { reading: 'つきあかり' }, 7),
];
const wordbook = (input: { languageFilter?: 'all' | 'en' | 'ja'; difficulty?: number; practiceRecords?: unknown[] } = {}) => JSON.stringify({
  version: 2,
  state: {
    schemaVersion: 2, entries: WORDS, practiceRecords: input.practiceRecords ?? [],
    selectedEntryId: null, languageFilter: input.languageFilter ?? 'all', practiceDifficulty: input.difficulty ?? 2,
  },
});

interface SeedDay { dayKey: string; assignedAtMs: number; supply?: 'full' | 'partial' | 'exhausted'; ids: string[] }
const seedRecord = (input: { zone?: string; revision?: number; issued?: readonly string[]; days?: SeedDay[] }) => JSON.stringify({
  version: 1,
  state: {
    modelVersion: 'moonlex-assignment-1',
    studyTimeZone: input.zone ?? ZONE,
    revision: input.revision ?? 2,
    cycle: 0,
    catalogSignature: DAILY_CANDIDATES_SIGNATURE,
    issuedIdentities: input.issued ?? [],
    days: (input.days ?? []).map(day => ({
      dayKey: day.dayKey, assignedAtMs: day.assignedAtMs, supply: day.supply ?? 'full',
      identityKeys: day.ids, sourceVersions: day.ids.map(id => VERSION_OF.get(id) ?? 'seed'),
    })),
  },
});

interface BootOptions {
  width?: number; height?: number; theme?: 'light' | 'dark';
  list?: ReturnType<typeof wordbook>; dailyRaw?: string | null;
}
async function boot(page: Page, options: BootOptions = {}) {
  const { width = 390, height = 844, theme = 'dark', list = wordbook(), dailyRaw } = options;
  const errors = collectErrors(page);
  await page.setViewportSize({ width, height });
  await page.addInitScript(({ raw, daily }) => {
    if (sessionStorage.getItem('dr-fixture')) return;
    localStorage.setItem('lunartide-moonlex-v1', raw);
    if (daily === null) localStorage.removeItem('lunartide-moonlex-daily-v1');
    else if (typeof daily === 'string') localStorage.setItem('lunartide-moonlex-daily-v1', daily);
    sessionStorage.setItem('dr-fixture', 'true');
  }, { raw: list, daily: dailyRaw ?? undefined });
  await unlockWithDefaults(page);
  await page.goto('/moonlex');
  await prepareInteractiveApp(page);
  if ((await page.locator('html').getAttribute('data-theme')) !== theme) {
    await page.getByRole('button', { name: theme === 'light' ? '切換至淺色模式' : '切換至深色模式' }).click();
  }
  await expect(page.getByTestId('moonlex-page')).toBeVisible();
  await expect(page.locator('[data-daily-recommendation]')).toBeVisible();
  return errors;
}

const rawOf = (page: Page, key: string) => page.evaluate(storageKey => localStorage.getItem(storageKey), key);
const dailyState = async (page: Page) => JSON.parse((await rawOf(page, DAILY))!).state;
const wbState = async (page: Page) => JSON.parse((await rawOf(page, WB))!).state;
const pillIds = (page: Page) => page.locator('[data-daily-word]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-daily-word')!));
const section = (page: Page) => page.locator('[data-daily-recommendation]');
const screenshot = (name: string) => path.join(AFTER, `${name}-${test.info().project.name}.png`);

function assertClean(pageErrors: string[], consoleErrors: string[]) {
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
}

test('A. the first real key follows the rev3 record contract and writes nothing else', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  const wbBefore = await rawOf(page, WB);
  const raw = await rawOf(page, DAILY);
  expect(raw).not.toBeNull();
  const envelope = JSON.parse(raw!);
  expect(Object.keys(envelope).sort()).toEqual(['state', 'version']);
  expect(envelope.version).toBe(1);
  const state = envelope.state;
  expect(Object.keys(state).sort()).toEqual(['catalogSignature', 'cycle', 'days', 'issuedIdentities', 'modelVersion', 'revision', 'studyTimeZone']);
  expect(state.modelVersion).toBe('moonlex-assignment-1');
  expect(state.studyTimeZone).toBe(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone));
  expect(state.revision).toBe(1);
  expect(state.cycle).toBe(0);
  expect(state.catalogSignature).toBe(DAILY_CANDIDATES_SIGNATURE);
  expect(state.issuedIdentities).toHaveLength(5);
  expect(state.days).toHaveLength(1);
  const day = state.days[0];
  expect(Object.keys(day).sort()).toEqual(['assignedAtMs', 'dayKey', 'identityKeys', 'sourceVersions', 'supply']);
  expect(day.dayKey).toBe(dayKeyIn(state.studyTimeZone));
  expect(day.supply).toBe('full');
  expect(day.identityKeys).toHaveLength(5);
  expect(day.sourceVersions).toHaveLength(5);
  expect(new Set(day.identityKeys).size).toBe(5);
  expect([...day.identityKeys].sort()).toEqual([...state.issuedIdentities].sort());
  const languages = day.identityKeys.map((id: string) => JSON.parse(id)[0]);
  expect(languages.filter((l: string) => l === 'en')).toHaveLength(3);
  expect(languages.filter((l: string) => l === 'ja')).toHaveLength(2);
  for (const id of day.identityKeys) expect(DIFFICULTY_OF.get(id)!).toBeLessThanOrEqual(3);

  const keys = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('lunartide-moonlex')).sort());
  expect(keys).toEqual([DAILY, WB]);
  expect(await rawOf(page, WB)).toBe(wbBefore);

  await expect(section(page)).toHaveAttribute('data-daily-status', 'ready');
  await expect(section(page)).toHaveAttribute('data-daily-supply', 'full');
  await expect(page.locator('[data-daily-word]')).toHaveCount(5);
  await expect(page.locator('[data-daily-meta]')).toContainText('今日新增 0');
  await expect(page.locator('[data-daily-meta]')).toContainText('待複習 8');
  await expect(page.locator('[data-daily-meta]')).toContainText('首批候選 240 詞');
  for (const id of day.identityKeys) expect(TERM_OF.get(id)).toBeTruthy();
  expect(await pillIds(page)).toEqual(day.identityKeys);
  await expect(page.locator('.daily-rec-pill-badge')).toHaveCount(5);
  await page.screenshot({ path: screenshot('A-first-key-390-dark'), fullPage: true });
  assertClean(pageErrors, consoleErrors);
});

test('B. the same day stays fixed across reloads without rewriting the record', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  const rawBefore = await rawOf(page, DAILY);
  const idsBefore = await pillIds(page);
  const wbBefore = await rawOf(page, WB);
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(section(page)).toHaveAttribute('data-daily-status', 'ready');
  expect(await rawOf(page, DAILY)).toBe(rawBefore);
  expect(await pillIds(page)).toEqual(idsBefore);
  expect(await rawOf(page, WB)).toBe(wbBefore);
  const state = await dailyState(page);
  expect(state.revision).toBe(1);
  expect(state.days).toHaveLength(1);
  assertClean(pageErrors, consoleErrors);
});

test('C. a new day never repeats issued words and keeps history', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  const raw = await rawOf(page, DAILY);
  const state = JSON.parse(raw!).state;
  const yesterdayKey = dayKeyIn(state.studyTimeZone, Date.now() - 86_400_000);
  const firstDay = state.days[0];
  const seed = JSON.stringify({
    version: 1,
    state: {
      ...state,
      revision: state.revision + 3,
      days: [{ dayKey: yesterdayKey, assignedAtMs: Date.now() - 86_400_000, supply: 'full', identityKeys: firstDay.identityKeys, sourceVersions: firstDay.sourceVersions }],
    },
  });
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: DAILY, value: seed });
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(section(page)).toHaveAttribute('data-daily-status', 'ready');
  const next = await dailyState(page);
  expect(next.revision).toBe(state.revision + 4);
  expect(next.days).toHaveLength(2);
  const today = next.days.find((day: { dayKey: string }) => day.dayKey !== yesterdayKey);
  const carried = next.days.find((day: { dayKey: string }) => day.dayKey === yesterdayKey);
  expect(carried.identityKeys).toEqual(firstDay.identityKeys);
  expect(today.identityKeys).toHaveLength(5);
  const overlap = today.identityKeys.filter((id: string) => firstDay.identityKeys.includes(id));
  expect(overlap).toEqual([]);
  expect([...next.issuedIdentities].sort()).toEqual([...firstDay.identityKeys, ...today.identityKeys].sort());
  expect(await pillIds(page)).toEqual(today.identityKeys);
  assertClean(pageErrors, consoleErrors);
});

test('D. the language filter and difficulty band drive each pool', async ({ browser }) => {
  const cells: Array<{ name: string; list: string; check: (ids: string[], state: { days: Array<{ identityKeys: string[] }> }) => void }> = [
    {
      name: 'ja-only',
      list: wordbook({ languageFilter: 'ja' }),
      check: ids => {
        expect(ids).toHaveLength(5);
        for (const id of ids) { expect(JSON.parse(id)[0]).toBe('ja'); expect(DIFFICULTY_OF.get(id)!).toBeLessThanOrEqual(3); }
      },
    },
    {
      name: 'en-only',
      list: wordbook({ languageFilter: 'en' }),
      check: ids => {
        expect(ids).toHaveLength(5);
        for (const id of ids) { expect(JSON.parse(id)[0]).toBe('en'); expect(DIFFICULTY_OF.get(id)!).toBeLessThanOrEqual(3); }
      },
    },
    {
      name: 'band-2',
      list: wordbook({ difficulty: 1 }),
      check: ids => {
        expect(ids).toHaveLength(5);
        for (const id of ids) expect(DIFFICULTY_OF.get(id)!).toBeLessThanOrEqual(2);
      },
    },
  ];
  for (const cell of cells) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const { pageErrors, consoleErrors } = await boot(page, { list: cell.list });
    const ids = await pillIds(page);
    cell.check(ids, await dailyState(page));
    const state = await dailyState(page);
    expect(state.days[0].identityKeys).toEqual(ids);
    assertClean(pageErrors, consoleErrors);
    await context.close();
  }
});

test('E. a short pool reports partial supply without repetition', async ({ page }) => {
  const remaining = [EN_IDS[0], EN_IDS[1]];
  const issued = IDENTITIES.filter(id => !remaining.includes(id));
  const { pageErrors, consoleErrors } = await boot(page, { dailyRaw: seedRecord({ issued, revision: 4 }) });
  await expect(section(page)).toHaveAttribute('data-daily-status', 'ready');
  await expect(section(page)).toHaveAttribute('data-daily-supply', 'partial');
  await expect(page.locator('[data-daily-word]')).toHaveCount(2);
  expect(await pillIds(page)).toEqual(remaining);
  await expect(page.locator('[data-daily-supply-note]')).toHaveText('候選不足：本批資料只剩 2 個新詞可推薦。');
  const state = await dailyState(page);
  expect(state.revision).toBe(5);
  expect(state.days).toHaveLength(1);
  expect(state.days[0].supply).toBe('partial');
  assertClean(pageErrors, consoleErrors);
});

test('F. an exhausted pool fails honest and never fabricates content', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page, { dailyRaw: seedRecord({ issued: IDENTITIES, revision: 4 }) });
  await expect(section(page)).toHaveAttribute('data-daily-status', 'ready');
  await expect(section(page)).toHaveAttribute('data-daily-supply', 'exhausted');
  await expect(page.locator('[data-daily-word]')).toHaveCount(0);
  await expect(page.locator('[data-daily-empty="exhausted"]')).toHaveText('目前沒有可推薦的新詞。');
  await expect(page.locator('[data-daily-supply-note]')).toContainText('本批候選已用盡（240 詞）');
  await expect(page.locator('[data-daily-supply-note]')).toContainText('不會重複推薦，也不會以虛構內容填充');
  const state = await dailyState(page);
  expect(state.days[0].supply).toBe('exhausted');
  expect(state.days[0].identityKeys).toEqual([]);
  assertClean(pageErrors, consoleErrors);
});

test('G. a saved study timezone is never silently re-drawn, even across DST', async ({ page, browser }) => {
  const ny = 'America/New_York';
  const dstIds = EN_IDS.slice(20, 25);
  const postIds = JA_IDS.slice(20, 25);
  const todayNy = dayKeyIn(ny);
  expect(todayNy > '2026-11-02').toBe(true);
  const history = seedRecord({
    zone: ny,
    revision: 6,
    issued: [...dstIds, ...postIds],
    days: [
      { dayKey: '2026-11-01', assignedAtMs: Date.parse('2026-11-01T11:00:00-04:00'), ids: dstIds },
      { dayKey: '2026-11-02', assignedAtMs: Date.parse('2026-11-02T00:30:00-05:00'), ids: postIds },
    ],
  });
  const { pageErrors, consoleErrors } = await boot(page, { dailyRaw: history });
  await expect(section(page)).toHaveAttribute('data-daily-status', 'ready');
  let state = await dailyState(page);
  expect(state.studyTimeZone).toBe(ny);
  expect(state.days).toHaveLength(3);
  const today = state.days.find((day: { dayKey: string }) => day.dayKey === todayNy);
  expect(today).toBeTruthy();
  expect(today.identityKeys.filter((id: string) => [...dstIds, ...postIds].includes(id))).toEqual([]);
  expect(state.revision).toBe(7);
  expect(await pillIds(page)).toEqual(today.identityKeys);

  const existingIds = EN_IDS.slice(30, 35);
  const sameDay = seedRecord({
    zone: ny,
    revision: 2,
    issued: existingIds,
    days: [{ dayKey: todayNy, assignedAtMs: Date.now(), ids: existingIds }],
  });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const other = await context.newPage();
  const otherErrors = collectErrors(other);
  await other.setViewportSize({ width: 390, height: 844 });
  await unlockWithDefaults(other);
  await other.addInitScript(({ raw, daily }) => {
    localStorage.setItem('lunartide-moonlex-v1', raw);
    localStorage.setItem('lunartide-moonlex-daily-v1', daily);
  }, { raw: wordbook(), daily: sameDay });
  await other.goto('/moonlex');
  await prepareInteractiveApp(other);
  await expect(other.locator('[data-daily-recommendation]')).toHaveAttribute('data-daily-status', 'ready');
  expect(await rawOf(other, DAILY)).toBe(sameDay);
  expect(await pillIds(other)).toEqual(existingIds);
  assertClean(otherErrors.pageErrors, otherErrors.consoleErrors);
  await context.close();
  assertClean(pageErrors, consoleErrors);
});

test('H. corrupt bytes fail closed, stay untouched, and reset is explicit', async ({ page }) => {
  const corrupt = '{"version":1,"state":{';
  const { pageErrors, consoleErrors } = await boot(page, { dailyRaw: corrupt });
  const wbBefore = await rawOf(page, WB);
  await expect(section(page)).toHaveAttribute('data-daily-status', 'degraded');
  await expect(page.locator('[data-daily-problem]')).toHaveAttribute('data-daily-problem', 'corrupt-json');
  await expect(page.locator('[data-daily-problem]')).toContainText('原始資料保持不動');
  await expect(page.locator('[data-daily-word]')).toHaveCount(0);
  expect(await rawOf(page, DAILY)).toBe(corrupt);
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.locator('[data-daily-problem]')).toHaveAttribute('data-daily-problem', 'corrupt-json');
  expect(await rawOf(page, DAILY)).toBe(corrupt);

  const unknown = JSON.stringify({ version: 1, state: {}, extra: true });
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: DAILY, value: unknown });
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.locator('[data-daily-problem]')).toHaveAttribute('data-daily-problem', 'unknown-field');
  expect(await rawOf(page, DAILY)).toBe(unknown);
  expect(await rawOf(page, WB)).toBe(wbBefore);

  await page.locator('.daily-rec-manage summary').click();
  await page.getByRole('button', { name: '重設推薦' }).click();
  await page.getByRole('button', { name: '確定清除' }).click();
  expect(await rawOf(page, DAILY)).toBeNull();
  expect(await rawOf(page, WB)).toBe(wbBefore);
  await expect(section(page)).toHaveAttribute('data-daily-status', 'absent');
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(section(page)).toHaveAttribute('data-daily-status', 'ready');
  await expect(page.locator('[data-daily-word]')).toHaveCount(5);
  const state = await dailyState(page);
  expect(state.revision).toBe(1);
  expect(await rawOf(page, WB)).toBe(wbBefore);
  assertClean(pageErrors, consoleErrors);
});

test('I. export, single-key rollback and import round-trip; invalid import is refused', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  const wbBefore = await rawOf(page, WB);
  const raw1 = (await rawOf(page, DAILY))!;
  const state1 = JSON.parse(raw1).state;
  await page.locator('.daily-rec-manage summary').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '匯出記錄' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`lunartide-daily-${state1.days[0].dayKey}.json`);
  const exported = fs.readFileSync((await download.path())!, 'utf8');
  expect(exported).toBe(raw1);

  await page.getByRole('button', { name: '重設推薦' }).click();
  await page.getByRole('button', { name: '確定清除' }).click();
  expect(await rawOf(page, DAILY)).toBeNull();
  await page.reload();
  await prepareInteractiveApp(page);
  const raw2 = (await rawOf(page, DAILY))!;
  expect(raw2).not.toBe(raw1);
  const state2 = JSON.parse(raw2).state;
  expect(state2.revision).toBe(1);
  expect(state2.days[0].dayKey).toBe(state1.days[0].dayKey);
  expect(state2.days[0].identityKeys).toEqual(state1.days[0].identityKeys);

  await page.locator('.daily-rec-manage summary').click();
  await page.locator('.daily-rec-manage input[type="file"]').setInputFiles({ name: 'daily.json', mimeType: 'application/json', buffer: Buffer.from(raw1) });
  await expect(page.locator('[data-daily-recommendation] [role="status"]')).toContainText('已匯入推薦記錄');
  expect(await rawOf(page, DAILY)).toBe(raw1);
  await page.reload();
  await prepareInteractiveApp(page);
  expect(await rawOf(page, DAILY)).toBe(raw1);
  expect(await pillIds(page)).toEqual(state1.days[0].identityKeys);

  await page.locator('.daily-rec-manage summary').click();
  await page.locator('.daily-rec-manage input[type="file"]').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"version":2,"state":{}}') });
  await expect(page.locator('[data-daily-recommendation] [role="status"]')).toContainText('匯入被拒絕');
  expect(await rawOf(page, DAILY)).toBe(raw1);
  expect(await rawOf(page, WB)).toBe(wbBefore);
  assertClean(pageErrors, consoleErrors);
});

test('J. reading is not scoring; adoption is the only write and it lands in the Wordbook once', async ({ page }) => {
  const { pageErrors, consoleErrors } = await boot(page);
  const wbBefore = await rawOf(page, WB);
  const dailyBefore = await rawOf(page, DAILY);
  const ids = await pillIds(page);

  await page.locator('[data-daily-word]').nth(0).click();
  await expect(page.locator('[data-daily-detail]')).toBeVisible();
  await expect(page.locator('[data-daily-detail]')).toHaveAttribute('aria-modal', 'true');
  await expect(page.locator('[data-daily-detail-term]')).toHaveText(TERM_OF.get(ids[0])!);
  await expect(page.locator('[data-daily-detail-hint]')).toHaveText('推薦詞只供閱讀，不會記錄成績、也不會標成已掌握或自動加入收藏。');
  await expect(page.locator('[data-daily-adopt]')).toBeVisible();
  expect(await rawOf(page, WB)).toBe(wbBefore);
  expect(await rawOf(page, DAILY)).toBe(dailyBefore);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-daily-detail]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-daily-word'))).toBe(ids[0]);
  expect(await rawOf(page, WB)).toBe(wbBefore);

  await page.locator('[data-daily-word]').nth(0).click();
  await page.locator('[data-daily-adopt]').click();
  await expect(page.locator('.daily-rec-detail-status')).toHaveText('已加入你的詞冊並設為收藏。');
  const adopted = await wbState(page);
  expect(adopted.practiceRecords).toEqual([]);
  expect(adopted.entries).toHaveLength(WORDS.length + 1);
  const added = adopted.entries.find((entry: { term: string }) => entry.term === TERM_OF.get(ids[0]));
  expect(added).toBeTruthy();
  expect(added.favorite).toBe(true);
  expect(added.mastery).toBe('new');
  expect(added.tags).toEqual(['推薦']);
  expect(added.difficulty).toBeGreaterThanOrEqual(1);
  expect(added.difficulty).toBeLessThanOrEqual(5);
  expect(added.source.type).toBe('import');
  expect(added.source.sourceId.startsWith(`${JSON.parse(ids[0])[1]}:`)).toBe(true);
  if (added.language === 'ja') expect(added.reading).toBeTruthy();
  else expect(added.phonetic ?? null).toBeNull();
  expect(adopted.selectedEntryId).toBeNull();
  expect(adopted.languageFilter).toBe('all');
  expect(await rawOf(page, DAILY)).toBe(dailyBefore);
  await expect(page.locator('[data-daily-favorite]')).toHaveText('已收藏（取消）');
  await expect(page.locator('[data-daily-meta]')).toContainText('今日新增 1');

  await page.locator('[data-daily-favorite]').click();
  await expect(page.locator('.daily-rec-detail-status')).toHaveText('已取消收藏。');
  expect((await wbState(page)).entries.find((entry: { id: string }) => entry.id === added.id).favorite).toBe(false);
  await page.locator('[data-daily-favorite]').click();
  await expect(page.locator('.daily-rec-detail-status')).toHaveText('已加入收藏。');
  expect((await wbState(page)).entries.find((entry: { id: string }) => entry.id === added.id).favorite).toBe(true);
  await page.getByRole('button', { name: '返回推薦' }).click();
  await expect(page.locator('[data-daily-detail]')).toHaveCount(0);
  expect(await rawOf(page, DAILY)).toBe(dailyBefore);

  const second = ids[1];
  await page.locator('[data-daily-word]').nth(1).click();
  await expect(page.locator('[data-daily-detail-term]')).toHaveText(TERM_OF.get(second)!);
  await expect(page.locator('[data-daily-adopt]')).toBeVisible();
  await page.getByRole('button', { name: '返回推薦' }).click();
  expect(await rawOf(page, DAILY)).toBe(dailyBefore);
  assertClean(pageErrors, consoleErrors);
});

test('K. a second tab adopts valid foreign bytes without rewriting them (Chromium and WebKit)', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const a = await context.newPage();
  const errorsA = collectErrors(a);
  await boot(a);
  const rawA = (await rawOf(a, DAILY))!;
  const stateA = JSON.parse(rawA).state;
  const wbA = await rawOf(a, WB);
  const idsA = await pillIds(a);

  const b = await context.newPage();
  const errorsB = collectErrors(b);
  await unlockWithDefaults(b);
  await b.goto('/moonlex');
  await prepareInteractiveApp(b);
  await expect(b.locator('[data-daily-recommendation]')).toHaveAttribute('data-daily-status', 'ready');
  expect(await pillIds(b)).toEqual(idsA);
  expect(await rawOf(a, DAILY)).toBe(rawA);

  const altIds = EN_IDS.slice(40, 45);
  const alt = seedRecord({
    zone: stateA.studyTimeZone,
    revision: stateA.revision + 9,
    issued: altIds,
    days: [{ dayKey: dayKeyIn(stateA.studyTimeZone), assignedAtMs: Date.now(), ids: altIds }],
  });
  await b.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: DAILY, value: alt });
  await expect.poll(() => pillIds(a)).toEqual(altIds);
  expect(await rawOf(a, DAILY)).toBe(alt);
  await expect(section(a)).toHaveAttribute('data-daily-status', 'ready');
  expect(await rawOf(a, WB)).toBe(wbA);
  assertClean(errorsA.pageErrors, errorsA.consoleErrors);
  assertClean(errorsB.pageErrors, errorsB.consoleErrors);
  await context.close();
});

test('M. browsing, sources and management leave Wordbook bytes and practice records untouched', async ({ page }) => {
  const practiceRecords = [{ id: 'pr-dr-1', vocabularyId: 'dr-glimmer', reviewedAt: new Date().setHours(9, 0, 0, 0), result: 'good', mode: 'flip' }];
  const { pageErrors, consoleErrors } = await boot(page, { list: wordbook({ practiceRecords }) });
  const wbBefore = await rawOf(page, WB);
  const dailyBefore = await rawOf(page, DAILY);
  await expect(page.locator('[data-daily-meta]')).toContainText('待複習 7');
  const count = await page.locator('[data-daily-word]').count();
  for (let index = 0; index < count; index += 1) {
    await page.locator('[data-daily-word]').nth(index).click();
    await expect(page.locator('[data-daily-detail]')).toBeVisible();
    await page.getByRole('button', { name: '返回推薦' }).click();
  }
  await page.locator('.daily-rec-sources-toggle').click();
  await expect(page.locator('[data-daily-sources]')).toBeVisible();
  await page.locator('.daily-rec-sources-toggle').click();
  await page.locator('.daily-rec-manage summary').click();
  await page.locator('.daily-rec-manage summary').click();
  expect(await rawOf(page, WB)).toBe(wbBefore);
  expect(await rawOf(page, DAILY)).toBe(dailyBefore);
  await page.reload();
  await prepareInteractiveApp(page);
  expect(await rawOf(page, WB)).toBe(wbBefore);
  expect(await rawOf(page, DAILY)).toBe(dailyBefore);
  assertClean(pageErrors, consoleErrors);
});

for (const width of [320, 360, 390, 430] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`L. ${width}px ${theme} keeps the three-column section inside the frame`, async ({ page }) => {
      const { pageErrors, consoleErrors } = await boot(page, { width, height: 844, theme });
      await expect(section(page)).toHaveAttribute('data-daily-status', 'ready');
      await expect(page.locator('[data-daily-word]')).toHaveCount(5);
      const tracks = await page.locator('.daily-rec-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
      expect(tracks).toBe(3);
      const heights = await page.locator('[data-daily-word]').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height));
      for (const height of heights) expect(height).toBeGreaterThanOrEqual(64);
      const overflow = await page.evaluate(() => ({
        doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        section: document.querySelector('[data-daily-recommendation]')!.getBoundingClientRect(),
        width: document.documentElement.clientWidth,
      }));
      expect(overflow.doc).toBeLessThanOrEqual(0);
      expect(Math.round(overflow.section.right)).toBeLessThanOrEqual(overflow.width);
      expect(Math.round(overflow.section.left)).toBeGreaterThanOrEqual(0);
      const gridFits = await page.locator('.daily-rec-grid').evaluate(el => el.scrollWidth <= el.clientWidth + 1);
      expect(gridFits).toBe(true);
      await expect(page.locator('.lxc-item')).toHaveCount(6);
      await page.screenshot({ path: screenshot(`L-${width}-${theme}`), fullPage: true });
      assertClean(pageErrors, consoleErrors);
    });
  }
}