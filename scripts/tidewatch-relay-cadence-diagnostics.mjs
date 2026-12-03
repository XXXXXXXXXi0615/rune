// Root-cause probe for `127.0.0.1:47832/events` ERR_CONNECTION_REFUSED.
// Measures the ACTUAL request cadence over a fixed idle window and attributes
// the initiator via CDP. No relay is started and nothing is suppressed — this
// only reports what the browser really does.
//
// Established context: the sole live consumers of `connectLiveTelemetry()`
// (the only writer of the EventSource) are AgentActivityCapsule and
// AgentLivePanel; the capsule renders on Home only, so the cadence has to be
// measured on Home — /calendar shows zero relay traffic by design.
import { chromium } from '@playwright/test';

const BASE = 'http://127.0.0.1:5173';
const IDLE_MS = 13000;
const RELAY_RE = /47832|ERR_CONNECTION_REFUSED|Could not connect to the server/i;

const browser = await chromium.launch();

for (const route of ['/', '/calendar']) {
  const context = await browser.newContext({ viewport: { width: 430, height: 844 } });
  await context.addInitScript(() => {
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: { auth: { authEnabled: false, onboardingComplete: true, isUnlocked: true, username: '', passwordHash: '' }, customEvents: [] },
      version: 3,
    }));
    window.__rej = [];
    window.addEventListener('unhandledrejection', (e) => window.__rej.push(String(e.reason)));
  });
  const page = await context.newPage();
  const consoleErrs = [], pageErrs = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrs.push(m.text()); });
  page.on('pageerror', (e) => pageErrs.push(String(e)));

  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  const reqs = [], fails = [];
  cdp.on('Network.requestWillBeSent', (e) => {
    if (!e.request.url.includes('47832')) return;
    const stack = (e.initiator?.stack?.callFrames) || [];
    reqs.push({
      t: Date.now(),
      type: e.type,
      initiator: e.initiator?.type || 'unknown',
      stackLen: stack.length,
      top: stack.slice(0, 2).map((f) => `${f.functionName || '(anon)'}@${(f.url || '').split('/').pop()}:${f.lineNumber}`).join(' > ') || '(no stack)',
    });
  });
  cdp.on('Network.loadingFailed', (e) => { if (e.type === 'Eventsource' || e.errorText) fails.push({ t: Date.now(), error: e.errorText, type: e.type }); });

  await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(2400);
  await page.evaluate(() => {
    document.getElementById('app-boot-splash')?.remove();
    document.querySelectorAll('.update-center-backdrop, .update-center-panel, .update-center').forEach((n) => n.remove());
  });
  await page.waitForSelector('#app', { timeout: 15000 });
  await page.waitForTimeout(1200);

  const surface = await page.evaluate(() => ({
    path: location.pathname,
    capsule: !!document.querySelector('.capsule-companion'),
    agentCapsule: !!document.querySelector('.agent-activity-capsule, .aac-root'),
    livePanel: !!document.querySelector('.agent-live-panel'),
  }));

  reqs.length = 0; fails.length = 0;
  const t0 = Date.now();
  await page.waitForTimeout(IDLE_MS);
  const win = reqs.filter((r) => r.t >= t0);
  const wf = fails.filter((f) => f.t >= t0);
  const gaps = win.slice(1).map((r, i) => r.t - win[i].t);

  const relayConsole = consoleErrs.filter((e) => RELAY_RE.test(e));
  const otherConsole = consoleErrs.filter((e) => !RELAY_RE.test(e));
  const rej = await page.evaluate(() => window.__rej || []);

  console.log(`\n──────── route ${route} ────────`);
  console.log(`mounted surfaces          : ${JSON.stringify(surface)}`);
  console.log(`idle window               : ${IDLE_MS}ms`);
  console.log(`47832 requests            : ${win.length}`);
  console.log(`47832 load failures       : ${wf.length} ${JSON.stringify(wf.slice(0, 3).map((f) => f.error))}`);
  console.log(`gaps (ms)                 : ${JSON.stringify(gaps)}`);
  console.log(`avg interval              : ${gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) + 'ms' : 'n/a'}`);
  console.log(`initiator                 : ${JSON.stringify(win.slice(0, 2).map((r) => ({ type: r.type, initiator: r.initiator, stackLen: r.stackLen, top: r.top })))}`);
  console.log(`console errors total      : ${consoleErrs.length}`);
  console.log(`  relay-absent (expected) : ${relayConsole.length} ${JSON.stringify(relayConsole.slice(0, 2))}`);
  console.log(`  non-relay               : ${JSON.stringify(otherConsole.slice(0, 4))}`);
  console.log(`pageerror                 : ${JSON.stringify(pageErrs.slice(0, 3))}`);
  console.log(`unhandledrejection        : ${JSON.stringify(rej.slice(0, 3))}`);

  await context.close();
}

await browser.close();
console.log('\n──────── done ────────');
