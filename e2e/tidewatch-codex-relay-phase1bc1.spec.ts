import { expect, test, type Page } from '@playwright/test';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const token = 'e2e-relay-token-at-least-sixteen';
let relay: ChildProcessWithoutNullStreams;
let relayOutput = '';
let relayPort = 47831;
const viewports = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }];

test.beforeAll(async ({}, workerInfo) => {
  relayPort = workerInfo.project.name === 'webkit' ? 47833 : 47832;
  relay = spawn(process.execPath, ['scripts/tidewatch-codex-relay.mjs'], { cwd: process.cwd(), env: { ...process.env, LUNARTIDE_PET_PORT: String(relayPort), LUNARTIDE_PET_PAIRING_TOKEN: token }, stdio: 'pipe' });
  relay.stdout.on('data', (chunk) => { relayOutput += String(chunk); }); relay.stderr.on('data', (chunk) => { relayOutput += String(chunk); });
  let ready = false;
  for (let attempt = 0; attempt < 50 && !ready; attempt += 1) { ready = await fetch(`http://127.0.0.1:${relayPort}/health`).then((response) => response.ok).catch(() => false); if (!ready) await new Promise((resolve) => setTimeout(resolve, 50)); }
  if (!ready) throw new Error(`relay did not start: ${relayOutput}`);
});
test.afterAll(() => { if (relay && !relay.killed) relay.kill('SIGTERM'); });

async function openAgent(page: Page) {
  await unlockWithDefaults(page); await page.addInitScript((port) => { const runtime = window as Window & { __TIDEWATCH_CODEX_RELAY_URL__?: string; __twUnhandled?: string[] }; runtime.__TIDEWATCH_CODEX_RELAY_URL__ = `ws://127.0.0.1:${port}/events`; runtime.__twUnhandled = []; window.addEventListener('unhandledrejection', (event) => runtime.__twUnhandled!.push(String(event.reason))); }, relayPort); await page.goto('/tidewatch', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole('tab', { name: 'AGENT' }).click();
  await expect(page.getByTestId('tidewatch-codex-bridge')).toHaveAttribute('data-state', 'live', { timeout: 12_000 });
}
async function post(id: string, type: string, toolCategory?: string) {
  return fetch(`http://127.0.0.1:${relayPort}/event`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ version: 1, id, type, source: 'codex', timestamp: Date.now(), sessionId: 'e2e-session', turnId: 'e2e-turn', ...(toolCategory ? { toolCategory } : {}) }) });
}

test('relay frame reaches canonical ledger and survives reload without touching USER domains', async ({ page }) => {
  const runtime = collectErrors(page); await openAgent(page);
  expect((await post('e2e-start', 'turn.started')).status).toBe(202);
  expect((await post('e2e-tool', 'tool.started', 'test')).status).toBe(202);
  expect((await post('e2e-end', 'task.completed')).status).toBe(202);
  await expect(page.getByTestId('tidewatch-agent-sources')).toContainText('Codex');
  await expect(page.getByTestId('tidewatch-agent-sources')).toContainText('READY');
  const proof = await page.evaluate(async () => await new Promise<{ stores: string[]; rows: number }>((resolve, reject) => { const request = indexedDB.open('lunartide-tidewatch-v1', 1); request.onsuccess = () => { const db = request.result; const stores = [...db.objectStoreNames]; const tx = db.transaction('activity_events'); const count = tx.objectStore('activity_events').count(); tx.oncomplete = () => { resolve({ stores, rows: count.result }); db.close(); }; tx.onerror = () => reject(tx.error); }; request.onerror = () => reject(request.error); }));
  expect(proof.stores).toContain('activity_events'); expect(proof.rows).toBe(3);
  expect(proof.stores.filter((name) => /agent|codex|run/i.test(name))).toEqual([]);
  await page.reload({ waitUntil: 'commit' }); await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 }); await page.getByRole('tab', { name: 'AGENT' }).click();
  await expect(page.getByTestId('tidewatch-agent-sources')).toContainText('Codex');
  await page.getByRole('tab', { name: 'USER' }).click();
  await expect(page.getByTestId('tidewatch-checkin')).toContainText('尚無明確 Check-in');
  await expect(page.getByTestId('tidewatch-wordtrace')).toContainText('0');
  await expect(page.getByTestId('tidewatch-user-radar')).toContainText('記錄 0 / 7 天');
  expect(runtime.consoleErrors).toEqual([]); expect(runtime.pageErrors).toEqual([]);
  expect(await page.evaluate(() => (window as Window & { __twUnhandled?: string[] }).__twUnhandled)).toEqual([]);
});

for (const viewport of viewports) test(`${viewport.width}×${viewport.height} AGENT transport state is safe`, async ({ page }) => {
  const runtime = collectErrors(page); await page.setViewportSize(viewport); await openAgent(page);
  const geometry = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, controls: [...document.querySelectorAll<HTMLElement>('.tw-view-switch button')].map((node) => node.getBoundingClientRect().height) }));
  expect(geometry.overflow).toBe(0); expect(Math.min(...geometry.controls)).toBeGreaterThanOrEqual(44);
  expect(runtime.consoleErrors).toEqual([]); expect(runtime.pageErrors).toEqual([]);
  expect(await page.evaluate(() => (window as Window & { __twUnhandled?: string[] }).__twUnhandled)).toEqual([]);
});
