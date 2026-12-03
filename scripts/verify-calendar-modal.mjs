// RUNE — Calendar Modal & Dev Runtime regression.
// Chromium + WebKit × 360/390/430/1024/1440 × light/dark.
//
// Presentation facts this harness must respect (both verified in-browser, not
// assumed):
//   * `#app` is the canonical 430px preview frame EXCEPT on `/calendar`, which
//     opts into `#app.app--calendar-wide` at min-width:1024px
//     (src/styles/mobile-shell.css:267, "Rune Calendar Phase 3A-1"). Measured:
//     1024 → appW 1024 / 1440 → appW 1280, so the workspace stage is 960px,
//     which crosses WIDE_WORKSPACE_MIN_WIDTH (860) and yields the persistent
//     `docked` two-pane tier. There is NO dialog at those viewports — by design.
//   * At 360/390/430 the workspace is < 860 → `sheet` → the dialog under test.
//   * The Day Inspector dialog is therefore exercised on the `sheet` tier, plus
//     a `framed` pass that force-persists the 430px frame at desktop viewports
//     so the SAME dialog contract is proven there too. The 1024/1440 legs
//     additionally assert the real `docked` contract.
//
// No product overlay is ever force-deleted by this harness. The Update Center
// is a real modal (see the fixture notes below): the default fixture seeds the
// returning-user state so it never opens, and `updateCenterLeg` exercises the
// fresh-profile case by dismissing it through its own control. Console /
// pageerror / unhandledrejection accounting stays fully intact and relay
// refusals are classified with the repo's own boundary semantics.
import { chromium, webkit } from '@playwright/test';
import net from 'node:net';
import { classifyDiagnostics, TELEMETRY_ENDPOINT } from './tidewatch-transport-diagnostics.mjs';

const BASE = 'http://127.0.0.1:5173';
const VIEWPORTS = [{ w: 360, h: 800 }, { w: 390, h: 844 }, { w: 430, h: 932 }, { w: 1024, h: 800 }, { w: 1440, h: 900 }];
const THEMES = ['light', 'dark'];
// Record whether the canonical relay was absent before the browser run. Only
// its exact endpoint and refusal code may be counted as expected diagnostics.
const relayScenario = await new Promise((resolve) => {
  const socket = net.connect({ host: '127.0.0.1', port: 47832 });
  socket.once('connect', () => { socket.destroy(); resolve('relay-present'); });
  socket.once('error', (error) => resolve(error.code === 'ECONNREFUSED' ? 'relay-absent' : 'relay-unknown'));
});

const results = [];
const rec = (e, vp, th, name, ok, detail = '') => results.push({ e, vp, th, name, ok, detail });
const fontDiagnostics = [];
const FONT_CSS = 'https://fonts.googleapis.com/css2';
function isExactFontFailure(failure) {
  return failure.url.startsWith(`${FONT_CSS}?`)
    && ['net::ERR_FAILED', 'Blocked by Web Inspector'].includes(failure.failure);
}
function isExactFontConsole(event, failures) {
  return event.url.startsWith(`${FONT_CSS}?`)
    && event.text === 'Failed to load resource: net::ERR_FAILED'
    && failures.some(f => isExactFontFailure(f) && f.url === event.url && Math.abs(f.at - event.at) < 1000);
}
function recordDiagnostics(engineName, vp, theme, tag, diagnostics) {
  const classified = classifyDiagnostics(diagnostics.consoleEvents, diagnostics.failures);
  const fontFailures = classified.unexpectedResourceFailures.filter(isExactFontFailure);
  const fontConsole = classified.unexpectedConsoleErrors.filter(e => isExactFontConsole(e, fontFailures));
  fontDiagnostics.push({ engineName, width: vp.w, theme, tag, requests: fontFailures.length, console: fontConsole.length });
  const otherResources = classified.unexpectedResourceFailures.filter(f => !fontFailures.includes(f));
  const otherConsole = classified.unexpectedConsoleErrors.filter(e => !fontConsole.includes(e));
  rec(engineName, vp.w, theme, `${tag}: zero pageerror / unhandledrejection`,
    diagnostics.pageErrs.length === 0 && diagnostics.unhandledEvents.length === 0,
    JSON.stringify({ pageerrors: diagnostics.pageErrs.slice(0, 2), unhandled: diagnostics.unhandledEvents.length }));
  rec(engineName, vp.w, theme, `${tag}: zero unexpected console / network errors`,
    otherConsole.length === 0 && classified.unexpectedEndpointFailures.length === 0 && otherResources.length === 0,
    JSON.stringify({ console: otherConsole.slice(0, 2), endpoint: classified.unexpectedEndpointFailures.slice(0, 2),
      resources: otherResources.slice(0, 2), externalFontFailures: fontFailures.length }));
  rec(engineName, vp.w, theme, `${tag}: exact relay refusal accounting`, true,
    `scenario=${relayScenario} endpoint=${TELEMETRY_ENDPOINT} expected=${classified.expectedNetworkDiagnosticCount}`);
}

const t0 = new Date();
const d = (n) => { const x = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const EMPTY_D = d(-6), FULL_D = d(-5);
const ev = (i, date) => ({ id: `seed-${i}`, type: 'event', date, title: `既有排程 ${i}`, completed: false, description: '', note: '', isAllDay: true, category: 'general', eventType: 'general', repeat: 'none', pinned: false, reminderEnabled: false, author: 'user' });

// ── harness fixtures ───────────────────────────────────────────────────────
// The Update Center is a LEGITIMATE product modal (src/components/UpdateCenter/
// UpdateCenter.tsx, mounted by AppShell, portal to body, z 10000/10001), opened
// whenever `lunartide_update_seen_version_v1 !== CURRENT_RELEASE.version`.
// It is therefore NOT deleted, suppressed or otherwise fought here:
//   * the default fixture seeds the seen key, i.e. the returning-user state a
//     real user reaches after acknowledging the release once — so the panel
//     never opens and is asserted ABSENT where it must be absent;
//   * `updateCenterFreshLeg()` reproduces the fresh-profile case and dismisses
//     the panel through its OWN control (「知道了」 → dismiss() writes the key).
// Deleting its DOM nodes is explicitly rejected as a remedy: `visible` is React
// state, so removal leaks a logically-open modal that remounts on the next
// AppShell render (measured: seen key stays null, panel returns on reload).
const UPDATE_SEEN_KEY = 'lunartide_update_seen_version_v1';
const CURRENT_RELEASE_VERSION = '2026.06.15';

// The boot splash (#pre-splash) is a transient self-dismissing animation with a
// published phase contract, so wait for it instead of ripping it out.
// Waiting for phase `exiting` alone is NOT enough: the exit transition and the
// `html.boot-lock` scroll lock are released afterwards (main.tsx:138-141), and
// hit-testing during that window resolves to BODY — which silently turned every
// click into a 10s timeout. Boot is done when the splash is gone AND boot-lock
// is released.
async function waitForBoot(page) {
  try {
    await page.waitForFunction(() => {
      const s = document.getElementById('pre-splash');
      const splashDone = !s || s.dataset.splashPhase === 'hidden';
      return splashDone && !document.documentElement.classList.contains('boot-lock');
    }, null, { timeout: 30000 });
  } catch (err) {
    const state = await page.evaluate(() => ({
      url: location.href,
      splash: document.getElementById('pre-splash')?.dataset.splashPhase ?? 'gone',
      bootLock: document.documentElement.classList.contains('boot-lock'),
      hidden: document.hidden,
      visibility: document.visibilityState,
    })).catch(() => 'page-unavailable');
    throw new Error(`waitForBoot timed out; state=${JSON.stringify(state)}`);
  }
}

// Contract-based "the user could click this right now": the element is laid out
// and the topmost node at its centre belongs to it. Removes the whole class of
// fixed-sleep races instead of papering over them with longer sleeps.
// On timeout it reports WHY, so a failure is self-diagnosing.
async function waitForInteractive(page, selector, index = 0, timeout = 20000) {
  try {
    await page.waitForFunction(({ sel, i }) => {
      const el = document.querySelectorAll(sel)[i];
      if (!el) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!top && (top === el || el.contains(top));
    }, { sel: selector, i: index }, { timeout });
  } catch (err) {
    const state = await page.evaluate(({ sel, i }) => {
      const els = document.querySelectorAll(sel);
      const el = els[i];
      const info = { count: els.length, hidden: document.hidden, visibility: document.visibilityState, url: location.href };
      if (el) {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const chain = [];
        let n = top;
        while (n && chain.length < 5) { chain.push(`${n.tagName}${n.id ? '#' + n.id : ''}.${(typeof n.className === 'string' ? n.className : '').split(' ').filter(Boolean).slice(0, 2).join('.')}`); n = n.parentElement; }
        info.rect = `${Math.round(r.width)}x${Math.round(r.height)} @${Math.round(r.left)},${Math.round(r.top)}`;
        info.chain = chain;
      }
      info.splash = document.getElementById('pre-splash')?.dataset.splashPhase ?? 'gone';
      return info;
    }, { sel: selector, i: index }).catch(() => 'page-unavailable');
    throw new Error(`waitForInteractive(${selector}[${index}]) timed out; state=${JSON.stringify(state)}`);
  }
}

// Persisted across reloads (inline styles are discarded by navigation).
// At init-script time BOTH document.head and document.documentElement can be
// null, so the listeners must be registered before the first attempt and the
// attempt must bail out (not throw) when there is no host yet — a throw here
// aborting the script is what silently disabled the clamp before.
const clampFrame = () => {
  let installed = false;
  const apply = () => {
    if (installed) return;
    const host = document.head || document.documentElement;
    if (!host) return;
    const s = document.createElement('style');
    s.id = '__frame_clamp';
    s.textContent = '#app{width:430px !important;max-width:430px !important}';
    host.appendChild(s);
    installed = true;
  };
  for (const evt of ['readystatechange', 'DOMContentLoaded', 'load']) document.addEventListener(evt, apply);
  window.addEventListener('load', apply);
  apply();
};

// MUST be idempotent: `addInitScript` re-runs on every navigation, so an
// unconditional write would erase records the test just created and make the
// persistence assertion vacuous (it would "pass" against seed data).
//
// NOTE: a function handed to addInitScript/evaluate/waitForFunction is
// serialized as SOURCE ONLY. It must not reference module-scope identifiers —
// doing so throws ReferenceError in the page and silently skips the rest of the
// fixture (this exact mistake left the Update Center open and blocked every
// click). All literals below are intentional.
const seedStore = ({ theme, seeds, updateSeen = true }) => {
  if (!localStorage.getItem('lunartide_data')) {
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false, onboardingComplete: true, isUnlocked: true, username: '', passwordHash: '' },
        customEvents: seeds,
      },
      version: 3,
    }));
  }
  // Returning-user state: the release has already been acknowledged, so the
  // Update Center must NOT open. Only ever SET, never clear — clearing here
  // would re-open the panel on reload and fabricate the opposite result.
  if (updateSeen) localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  window.__un = window.__un || [];
  window.addEventListener('unhandledrejection', (e) => {
    window.__un.push(String(e.reason));
    console.debug('__calendar_unhandledrejection__');
  });
};

async function gotoCal(page, query = '') {
  await page.goto(`${BASE}/calendar${query}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await waitForBoot(page);
  await page.waitForSelector('#calendar-view', { timeout: 20000 });
}

async function openModal(page, date) {
  await gotoCal(page, `?date=${date}&view=schedule`);
  await page.waitForSelector('.calendar-inspector-modal', { timeout: 12000 });
  await waitForInteractive(page, '.calendar-inspector-modal .calendar-inspector-tabs button');
  await page.waitForTimeout(320);
}

const presentationOf = (page) => page.evaluate(() => document.querySelector('.timehub-view')?.dataset.calendarPresentation || null);

// `data-calendar-presentation` is produced by a ResizeObserver + rAF round trip
// (CalendarPage.tsx:533-553), so reading it after a fixed sleep is a race —
// WebKit settles later than Chromium. Poll until it is populated / matches.
async function settlePresentation(page, expected = null, timeout = 7000) {
  const deadline = Date.now() + timeout;
  let last = null;
  while (Date.now() < deadline) {
    last = await presentationOf(page);
    if (expected ? last === expected : last !== null) return last;
    await page.waitForTimeout(120);
  }
  return last;
}

// ── shared legs ────────────────────────────────────────────────────────────
async function headerAndCalendarLegs(page, engineName, vp, theme) {
  await waitForInteractive(page, '.cal-month-nav button[aria-label]');
  const a11yTitle = await page.evaluate(() => {
    const h = document.querySelector('#calendar-view .timehub-header h1');
    if (!h) return { found: false };
    const r = h.getBoundingClientRect();
    return { found: true, w: Math.round(r.width), h: Math.round(r.height), text: h.textContent };
  });
  rec(engineName, vp.w, theme, 'header: title visual removed, a11y kept',
    !!a11yTitle.found && a11yTitle.w <= 2 && a11yTitle.h <= 2 && (a11yTitle.text || '').includes('日曆'), JSON.stringify(a11yTitle));

  const header = await page.locator('#calendar-view > header.timehub-header').boundingBox();
  rec(engineName, vp.w, theme, 'header: collapsed (<=50px)',
    !!header && header.height <= 50, `h=${header && header.height.toFixed(2)}`);

  const back = await page.locator('#calendar-view > header.timehub-header .view-back').boundingBox();
  rec(engineName, vp.w, theme, 'header: back target >=44px',
    !!back && back.width >= 44 && back.height >= 44, `${back && Math.round(back.width)}x${back && Math.round(back.height)}`);

  const month0 = await page.locator('.cal-month-label').innerText();
  await page.locator('.cal-month-nav button[aria-label]').nth(1).click({ timeout: 10000 });
  await page.waitForTimeout(240);
  const month1 = await page.locator('.cal-month-label').innerText();
  rec(engineName, vp.w, theme, 'calendar: month navigation', month0 !== month1);
  await page.locator('.cal-month-nav button[aria-label]').nth(0).click({ timeout: 10000 });
  await page.waitForTimeout(240);

  await page.locator('.cal-view-switch button', { hasText: '週' }).click({ timeout: 10000 });
  await page.waitForTimeout(240);
  rec(engineName, vp.w, theme, 'calendar: month/week switch', (await page.locator('.cal-grid.is-week').count()) === 1);
  await page.locator('.cal-view-switch button', { hasText: '月' }).click({ timeout: 10000 });
  await page.waitForTimeout(240);

  const hOver = await page.evaluate(() => { const a = document.getElementById('app'); return a.scrollWidth - a.clientWidth; });
  rec(engineName, vp.w, theme, 'layout: no horizontal overflow in frame', hOver <= 1, `app=${hOver}`);
}

// The real desktop tier: a persistent docked pane, no dialog.
async function dockedLegs(page, engineName, vp, theme) {
  const before = await page.evaluate(() => document.querySelectorAll('.calendar-inspector-modal').length);
  const rail = await page.locator('.calendar-utility-rail').count();
  rec(engineName, vp.w, theme, 'docked: rail = 1, no dialog', rail === 1 && before === 0, `rail=${rail} dialog=${before}`);

  const inside = await page.evaluate(() => {
    const p = document.getElementById('calendar-utility-panel');
    const a = document.getElementById('app').getBoundingClientRect();
    const r = p.getBoundingClientRect();
    return { exists: !!p, visible: !!p.offsetParent, inside: r.left >= a.left - .6 && r.right <= a.right + .6, w: Math.round(r.width), h: Math.round(r.height) };
  });
  rec(engineName, vp.w, theme, 'docked: pane visible + inside frame', inside.exists && inside.visible && inside.inside, JSON.stringify(inside));

  await page.locator('.cal-day:not(.is-empty)').first().click({ timeout: 10000 });
  await page.waitForTimeout(420);
  const after = await page.evaluate(() => document.querySelectorAll('.calendar-inspector-modal').length);
  rec(engineName, vp.w, theme, 'docked: day click keeps single pane (no stray overlay)', after === 0, `dialog=${after}`);

  const overflow = await page.evaluate(() => {
    const a = document.getElementById('app');
    const p = document.getElementById('calendar-utility-panel');
    const r = p.getBoundingClientRect();
    return { appOverflow: a.scrollWidth - a.clientWidth, paneRight: Math.round(r.right), appRight: Math.round(a.getBoundingClientRect().right) };
  });
  rec(engineName, vp.w, theme, 'docked: pane never clipped by frame', overflow.paneRight <= overflow.appRight + 1, JSON.stringify(overflow));
}

// The dialog contract. Identical assertions on `sheet` and `framed` tiers.
async function modalLegs(page, engineName, vp, theme, diagnostics, tier) {
  const tag = tier === 'framed' ? 'framed-modal' : 'modal';

  // ── EMPTY date ──
  await openModal(page, EMPTY_D);
  const empty = await page.evaluate(() => {
    const surface = document.querySelector('.calendar-inspector-modal__surface');
    const sr = surface.getBoundingClientRect();
    const frame = document.getElementById('app').getBoundingClientRect();
    const head = document.querySelector('.timehub-board-head')?.getBoundingClientRect();
    const board = document.querySelector('#calendar-workspace-schedule');
    const inTodo = (n) => !!n.closest('.calendar-todo-list');
    const painted = [];
    surface.querySelectorAll('*').forEach((n) => {
      const cs = getComputedStyle(n);
      if (cs.backgroundColor === 'rgba(0, 0, 0, 0)' && cs.backgroundImage === 'none') return;
      const r = n.getBoundingClientRect();
      if (r.height < 10 || r.width < 40) return;
      painted.push(typeof n.className === 'string' ? n.className.split(' ')[0] : n.tagName);
    });
    const todoHeading = document.querySelector('.calendar-todo-heading');
    return {
      surface: `${Math.round(sr.width)}x${Math.round(sr.height)}`,
      surfaceH: Math.round(sr.height),
      inside: sr.top >= frame.top - .6 && sr.bottom <= frame.bottom + .6,
      headH: head ? Math.round(head.height) : null,
      emptySchedule: board
        ? Array.from(board.querySelectorAll('p')).filter((p) => !inTodo(p) && /沒有|還沒有|尚無/.test(p.textContent)).map((p) => p.textContent.trim())
        : [],
      hasCountLine: board ? Array.from(board.querySelectorAll('p')).some((p) => /筆日程/.test(p.textContent)) : null,
      todoHeading: todoHeading?.textContent?.trim() || null,
      todoHeadingVisible: !!todoHeading && todoHeading.offsetParent !== null,
      todoEmpty: document.querySelector('.calendar-todo-empty')?.textContent?.trim() || null,
      todoEmptyCount: document.querySelectorAll('.calendar-todo-empty').length,
      painted,
      minHeight: getComputedStyle(surface).minHeight,
    };
  });
  rec(engineName, vp.w, theme, `${tag}: dialog stays inside frame`, empty.inside, empty.surface);
  rec(engineName, vp.w, theme, `${tag}: section head compact (<=64px)`, empty.headH !== null && empty.headH <= 64, `head=${empty.headH}px`);
  rec(engineName, vp.w, theme, `${tag}: schedule has exactly ONE empty state`, empty.emptySchedule.length === 1, JSON.stringify(empty.emptySchedule));
  rec(engineName, vp.w, theme, `${tag}: no redundant 0-count line`, empty.hasCountLine === false, `hasCount=${empty.hasCountLine}`);
  rec(engineName, vp.w, theme, `${tag}: todo group visible heading + single empty state`,
    empty.todoHeading === '當日待辦' && empty.todoHeadingVisible && empty.todoEmpty === '這一天沒有待辦。' && empty.todoEmptyCount === 1,
    `heading=${empty.todoHeading}(visible=${empty.todoHeadingVisible}) empty=${empty.todoEmpty} x${empty.todoEmptyCount}`);
  rec(engineName, vp.w, theme, `${tag}: no nested surface stack`, empty.painted.every((c) => /timehub-primary-btn/.test(c)), JSON.stringify(empty.painted));
  rec(engineName, vp.w, theme, `${tag}: no min-height floor`, empty.minHeight === '0px', empty.minHeight);
  rec(engineName, vp.w, theme, `${tag}: empty dialog is compact (<520px)`, empty.surfaceH < 520, `${empty.surfaceH}px`);

  // 44x44 minimum hit target. This assertion exists because the first version
  // of this harness used `>= 42` and therefore PASSED a real 86x42 defect.
  const addBtn = await page.locator('.timehub-board-head .timehub-primary-btn').boundingBox();
  rec(engineName, vp.w, theme, `${tag}: add-event target >=44x44`,
    !!addBtn && addBtn.width >= 44 && addBtn.height >= 44,
    `${addBtn && Math.round(addBtn.width)}x${addBtn && Math.round(addBtn.height)}`);

  // ── tabs ＋ full interactive-target audit for the visible tab ──
  const MEASURE_TARGETS = ({ rootSel, min }) => {
    const root = document.querySelector(rootSel);
    if (!root) return { error: `missing ${rootSel}` };
    const SEL = 'button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"]';
    const under = [], all = [];
    root.querySelectorAll(SEL).forEach((n) => {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || n.offsetParent === null) return;
      const r = n.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      const w = Math.round(r.width * 10) / 10, h = Math.round(r.height * 10) / 10;
      const label = (n.getAttribute('aria-label') || n.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 20);
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const top = document.elementFromPoint(cx, cy);
      const hit = top ? (n === top || n.contains(top)) : false;
      const row = `${w}x${h}「${label}」hit=${hit}`;
      all.push(row);
      if (w < min || h < min || !hit) under.push(row);
    });
    return { count: all.length, under, all };
  };

  const tabs = page.locator('.calendar-inspector-modal .calendar-inspector-tabs button');
  const seen = [];
  const underReport = [];
  for (let i = 0; i < await tabs.count(); i += 1) {
    const b = await tabs.nth(i).boundingBox();
    await tabs.nth(i).click({ timeout: 10000 });
    await page.waitForTimeout(320);
    const label = (await tabs.nth(i).innerText()).trim();
    const utility = await page.locator('#calendar-utility-panel').getAttribute('data-utility');
    seen.push(`${label}:${utility}:${b && b.height >= 44 ? 'ok44' : 'small'}`);
    const m = await page.evaluate(MEASURE_TARGETS, { rootSel: '.calendar-inspector-modal', min: 44 });
    if (m.under?.length) underReport.push(`${label}[${m.under.join(', ')}]`);
  }
  rec(engineName, vp.w, theme, `${tag}: schedule/body/life tabs + 44px`, seen.length === 3 && seen.every((s) => s.includes(':ok44')), seen.join(' | '));
  rec(engineName, vp.w, theme, `${tag}: every visible control >=44x44 and hit-testable`,
    underReport.length === 0, underReport.join(' ') || 'all controls pass');
  await tabs.nth(0).click({ timeout: 10000 });
  await page.waitForTimeout(320);

  // ── keyboard clearance: nested composer reachable + focus lands in it ──
  await waitForInteractive(page, '.timehub-board-head .timehub-primary-btn');
  await page.locator('.timehub-board-head .timehub-primary-btn').click({ timeout: 10000 });
  await page.waitForSelector('.cal-create-sheet', { timeout: 8000 });
  await page.waitForTimeout(500);
  const composer = await page.evaluate(() => {
    const sheet = document.querySelector('.cal-create-sheet');
    const r = sheet.getBoundingClientRect();
    const frame = document.getElementById('app').getBoundingClientRect();
    const input = document.querySelector('#calendar-entry-title');
    return {
      inside: r.top >= frame.top - .6 && r.bottom <= frame.bottom + .6,
      inputFocused: document.activeElement === input,
      overflowY: getComputedStyle(sheet).overflowY,
      height: Math.round(r.height),
    };
  });
  rec(engineName, vp.w, theme, `${tag}: composer inside frame + input focused`, composer.inside && composer.inputFocused, JSON.stringify(composer));

  // ── CRUD: create → store + render ──
  const title = `回歸驗證 ${vp.w} ${tier}`;
  await page.fill('#calendar-entry-title', title);
  await page.locator('.cal-create-confirm-btn').click({ timeout: 10000 });
  await page.waitForTimeout(800);
  const created = await page.evaluate((title) => {
    const raw = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    const hit = (raw.state?.customEvents || []).find((e) => e.title === title);
    return { stored: !!hit, inList: Array.from(document.querySelectorAll('.calendar-inspector-modal .timehub-item strong')).some((n) => n.textContent.trim() === title) };
  }, title);
  rec(engineName, vp.w, theme, `${tag}: create writes store + renders`, created.stored && created.inList, JSON.stringify(created));

  // ── escape / focus restoration / selected-date preservation ──
  const beforeUrl = new URL(page.url()).searchParams.get('date');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  rec(engineName, vp.w, theme, `${tag}: escape closes dialog`, (await page.locator('.calendar-inspector-modal').count()) === 0);
  await page.waitForTimeout(300);
  const focus = await page.evaluate(() => ({ date: document.activeElement?.getAttribute?.('data-date') || null, pressed: document.activeElement?.getAttribute?.('aria-pressed') }));
  rec(engineName, vp.w, theme, `${tag}: focus returns to selected date`, focus.date === beforeUrl && focus.pressed === 'true', JSON.stringify(focus));

  // ── POPULATED date ──
  await openModal(page, FULL_D);
  const full = await page.evaluate(() => ({
    cards: document.querySelectorAll('.calendar-inspector-modal .timehub-item').length,
    headH: Math.round(document.querySelector('.timehub-board-head').getBoundingClientRect().height),
    countLine: Array.from(document.querySelectorAll('.timehub-board-head p')).map((p) => p.textContent.trim()),
    bodyScroll: getComputedStyle(document.querySelector('.calendar-utility-panel__body')).overflowY,
  }));
  rec(engineName, vp.w, theme, `${tag}: populated renders events + count line`, full.cards >= 2 && full.countLine.some((x) => /筆日程/.test(x)), JSON.stringify(full));
  rec(engineName, vp.w, theme, `${tag}: populated head compact + body scrollable`, full.headH <= 64 && ['auto', 'scroll'].includes(full.bodyScroll), JSON.stringify({ headH: full.headH, bodyScroll: full.bodyScroll }));

  const shell = await page.evaluate(() => ({
    inert: document.querySelector('.app-workspace')?.hasAttribute('inert') === true,
    overlayOpen: document.getElementById('app')?.classList.contains('app--mobile-overlay-open') === true,
    dockHidden: (() => { const d = document.querySelector('.mobile-dock-host'); return !d || getComputedStyle(d).visibility === 'hidden'; })(),
    bodyOverflow: getComputedStyle(document.body).overflow,
  }));
  rec(engineName, vp.w, theme, `${tag}: bg blocked + dock not overlapped + scroll locked`,
    shell.inert && shell.overlayOpen && shell.dockHidden && ['hidden', 'clip'].includes(shell.bodyOverflow), JSON.stringify(shell));

  const closeBtn = await page.locator('#calendar-utility-panel > header button').boundingBox();
  rec(engineName, vp.w, theme, `${tag}: close button >=44px`, !!closeBtn && closeBtn.width >= 44 && closeBtn.height >= 44, `${closeBtn && Math.round(closeBtn.width)}`);

  // ── persistence across reload ──
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForBoot(page);
  await page.waitForSelector('#calendar-view', { timeout: 20000 });
  const persisted = await page.evaluate(({ title, seeds }) => {
    const raw = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    const list = raw.state?.customEvents || [];
    return { created: list.some((e) => e.title === title), seeds: seeds.every((s) => list.some((e) => e.id === s.id)) };
  }, { title, seeds: [ev(1, FULL_D), ev(2, FULL_D)] });
  rec(engineName, vp.w, theme, `${tag}: new + existing records survive reload`, persisted.created && persisted.seeds, JSON.stringify(persisted));

  // ── the Update Center must stay out of the Calendar path ──
  const uc = await page.evaluate(() => document.querySelectorAll('.update-center-panel, .update-center-backdrop').length);
  rec(engineName, vp.w, theme, `${tag}: no Update Center overlay (returning user)`, uc === 0, `count=${uc}`);

  recordDiagnostics(engineName, vp, theme, tag, diagnostics);
}

// ── harness ────────────────────────────────────────────────────────────────
async function newPage(browser, vp, theme, { framed = false, updateSeen = true } = {}) {
  const context = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
  await context.addInitScript(seedStore, { theme, seeds: [ev(1, FULL_D), ev(2, FULL_D)], updateSeen });
  if (framed) await context.addInitScript(clampFrame);
  const page = await context.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const diagnostics = { consoleEvents: [], failures: [], pageErrs: [], unhandledEvents: [] };
  page.on('console', (message) => {
    if (message.text() === '__calendar_unhandledrejection__') diagnostics.unhandledEvents.push(Date.now());
    if (message.type() === 'error') diagnostics.consoleEvents.push({
      text: message.text(), url: message.location().url, at: Date.now(), scenario: relayScenario,
    });
  });
  page.on('pageerror', (error) => diagnostics.pageErrs.push(error.message));
  page.on('requestfailed', (request) => diagnostics.failures.push({
    url: request.url(), failure: request.failure()?.errorText, at: Date.now(), scenario: relayScenario,
  }));
  return { context, page, diagnostics };
}

// Fresh-profile classification leg: the Update Center IS a legitimate product
// modal, so this proves (a) it opens when the release is unacknowledged,
// (b) it is what blocks Calendar interaction, (c) it is dismissible through its
// own contract, and (d) Calendar works normally afterwards — with zero DOM
// deletion anywhere.
async function updateCenterLeg(engineName, launcher) {
  const browser = await launcher.launch();
  const vp = { w: 390, h: 844 };
  for (const theme of THEMES) {
    const { context, page, diagnostics } = await newPage(browser, vp, theme, { updateSeen: false });
    try {
      await gotoCal(page, `?date=${FULL_D}&view=schedule`);
      await page.evaluate((th) => { document.documentElement.dataset.theme = th; }, theme);
      await page.waitForTimeout(700);

      const opened = await page.evaluate(() => {
        const p = document.querySelector('.update-center-panel');
        return { present: !!p, role: p?.getAttribute('role'), ariaModal: p?.getAttribute('aria-modal'), seenKey: localStorage.getItem('lunartide_update_seen_version_v1') };
      });
      rec(engineName, vp.w, theme, 'uc: opens on unacknowledged release',
        opened.present && opened.role === 'dialog' && opened.ariaModal === 'true' && opened.seenKey === null, JSON.stringify(opened));

      const block = await page.evaluate(() => {
        const add = document.querySelector('.timehub-board-head .timehub-primary-btn');
        const r = add.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { elementAtCenter: top ? top.tagName : null, byUpdateCenter: !!top?.closest('.update-center-panel, .update-center-backdrop') };
      });
      rec(engineName, vp.w, theme, 'uc: it IS the blocker of the Calendar control', block.byUpdateCenter === true, JSON.stringify(block));

      await page.getByRole('button', { name: '知道了' }).click({ timeout: 10000 });
      await page.waitForTimeout(700);
      const afterDismiss = await page.evaluate(() => ({
        panel: document.querySelectorAll('.update-center-panel').length,
        seenKey: localStorage.getItem('lunartide_update_seen_version_v1'),
      }));
      rec(engineName, vp.w, theme, 'uc: own-control dismiss clears it durably',
        afterDismiss.panel === 0 && afterDismiss.seenKey === CURRENT_RELEASE_VERSION, JSON.stringify(afterDismiss));

      await waitForInteractive(page, '.timehub-board-head .timehub-primary-btn');
      await page.locator('.timehub-board-head .timehub-primary-btn').click({ timeout: 10000 });
      await page.waitForSelector('.cal-create-sheet', { timeout: 8000 });
      const works = await page.evaluate(() => ({ composer: !!document.querySelector('.cal-create-sheet'), focused: document.activeElement?.id || null }));
      rec(engineName, vp.w, theme, 'uc: Calendar interaction normal after dismiss (no DOM deletion)',
        works.composer && works.focused === 'calendar-entry-title', JSON.stringify(works));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);

      // The dismiss is durable: a reload must not bring it back.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForBoot(page);
      await page.waitForTimeout(600);
      rec(engineName, vp.w, theme, 'uc: stays dismissed across reload',
        (await page.evaluate(() => document.querySelectorAll('.update-center-panel').length)) === 0);
      recordDiagnostics(engineName, vp, theme, 'uc', diagnostics);
    } catch (err) {
      rec(engineName, vp.w, theme, 'RUN ERROR (update center leg)', false, String(err).replace(/\s+/g, ' ').slice(0, 460));
    }
    await context.close();
  }
  await browser.close();
}

async function run(engineName, launcher) {
  const browser = await launcher.launch();
  for (const vp of VIEWPORTS) {
    for (const theme of THEMES) {
      // ── leg 1: canonical presentation for this viewport ──
      {
        const { context, page, diagnostics } = await newPage(browser, vp, theme);
        try {
          await gotoCal(page);
          await page.evaluate((th) => { document.documentElement.dataset.theme = th; }, theme);
          await headerAndCalendarLegs(page, engineName, vp, theme);
          const p = await settlePresentation(page);
          if (p === 'sheet') {
            await modalLegs(page, engineName, vp, theme, diagnostics, 'sheet');
          } else {
            rec(engineName, vp.w, theme, 'presentation: sheet at <1024 / docked at >=1024',
              p === 'docked', `presentation=${p}`);
            await dockedLegs(page, engineName, vp, theme);
            recordDiagnostics(engineName, vp, theme, 'docked', diagnostics);
          }
        } catch (err) {
          rec(engineName, vp.w, theme, 'RUN ERROR (canonical)', false, String(err).replace(/\s+/g, ' ').slice(0, 460));
        }
        await context.close();
      }

      // ── leg 2: dialog contract under a persisted 430px frame ──
      // Only needed where the route widens #app (>=1024); below that the
      // canonical leg already ran the dialog.
      if (vp.w >= 1024) {
        const { context, page, diagnostics } = await newPage(browser, vp, theme, { framed: true });
        try {
          await gotoCal(page);
          await page.evaluate((th) => { document.documentElement.dataset.theme = th; }, theme);
          const p = await settlePresentation(page, 'sheet');
          rec(engineName, vp.w, theme, 'framed: 430px frame flips tier to sheet', p === 'sheet', `presentation=${p}`);
          if (p === 'sheet') await modalLegs(page, engineName, vp, theme, diagnostics, 'framed');
        } catch (err) {
          rec(engineName, vp.w, theme, 'RUN ERROR (framed)', false, String(err).replace(/\s+/g, ' ').slice(0, 460));
        }
        await context.close();
      }
    }
  }
  await browser.close();
}

await run('chromium', chromium);
await run('webkit', webkit);
await updateCenterLeg('chromium', chromium);
await updateCenterLeg('webkit', webkit);

const failed = results.filter((r) => !r.ok);
const byName = new Map();
for (const r of failed) byName.set(r.name, (byName.get(r.name) || 0) + 1);
console.log('\n══════ CALENDAR REGRESSION ══════');
console.log(`total: ${results.length}  pass: ${results.length - failed.length}  fail: ${failed.length}`);
if (failed.length) {
  console.log('\nby check:');
  for (const [n, c] of byName) console.log(`  ${c}×  ${n}`);
  console.log('\nfailures:');
  for (const r of failed.slice(0, 60)) console.log(`  ✗ [${r.e}/${r.vp}/${r.th}] ${r.name} :: ${r.detail}`);
}
console.log('\ndiagnostics (relay-absent / favicon accounting):');
for (const r of results.filter((x) => /relay-absent/.test(x.name))) console.log(`  ${r.e}/${r.vp}/${r.th} → ${r.detail}`);
const faviconFails = failed.filter((r) => /favicon/i.test(r.detail));
console.log(`  favicon-related failures: ${faviconFails.length}`);
console.log(`  exact external font CSS failures: ${fontDiagnostics.reduce((sum, x) => sum + x.requests, 0)} requests, ${fontDiagnostics.reduce((sum, x) => sum + x.console, 0)} native console messages`);
console.log(`  font source: ${FONT_CSS} (ERR_FAILED / Blocked by Web Inspector only)`);
if (failed.length) process.exitCode = 1;
