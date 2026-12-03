import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { completeEntryChallenge } from './helpers/entryChallenge';

const evidence = 'docs/reports/entry-ritual-r1';
test.use({ viewport: { width: 390, height: 844 }, video: 'on', trace: 'off', screenshot: 'off' });

async function openFirstRun(page: Page) {
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' }));
  await page.addInitScript(() => {
    localStorage.setItem('lunartide_data', JSON.stringify({ version: 3, state: { theme: 'dark' } }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
  await page.goto('/login'); await expect(page.locator('#pre-splash')).toHaveCount(0);
  await page.getByTestId('rune-create').click(); await expect(page.getByTestId('rune-entry-challenge')).toBeVisible();
}
async function selectModule(page: Page, type: string) {
  const surface = page.getByTestId('rune-entry-challenge');
  for (let count = 0; count < 12 && await surface.getAttribute('data-challenge-type') !== type; count++) await page.getByTestId('entry-alternative').click();
  await expect(surface).toHaveAttribute('data-challenge-type', type);
}

test('R1 visual evidence and complete operation recording', async ({ page }, testInfo) => {
  fs.mkdirSync(evidence, { recursive: true }); await openFirstRun(page);
  for (const type of ['moon-alignment', 'rune-word-puzzle', 'star-rhythm']) {
    await selectModule(page, type);
    if (type === 'star-rhythm') await expect(page.getByTestId('star-rhythm')).toHaveAttribute('data-beat', '2', { timeout: 4_000 });
    await page.screenshot({ path: path.join(evidence, `${type}.png`) });
  }
  await page.getByTestId('entry-replay').click();
  await completeEntryChallenge(page); await expect(page.getByTestId('app-shell-ready')).toBeVisible();
  const video = page.video(); await page.close();
  if (video) await video.saveAs(path.join(evidence, `entry-ritual-r1-${testInfo.project.name}.webm`));
});

test('R1 star focus loss regenerates and rejected audio stays optional', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: class { constructor() { throw new Error('audio rejected'); } } });
  });
  await openFirstRun(page); await selectModule(page, 'star-rhythm');
  const surface = page.getByTestId('rune-entry-challenge'); const generation = await surface.getAttribute('data-generation-id');
  await page.getByTestId('entry-sound').click(); await page.getByTestId('entry-replay').click();
  await expect(surface).toBeVisible();
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(surface).not.toHaveAttribute('data-generation-id', generation!);
  await expect(surface).toHaveAttribute('data-challenge-type', 'star-rhythm');
});

test('R1 star accepts keyboard number input after the visual sequence', async ({ page }) => {
  await openFirstRun(page); await selectModule(page, 'star-rhythm');
  const rhythm = page.getByTestId('star-rhythm'); const sequence: string[] = [];
  for (let beat = 1; beat <= 4; beat++) {
    await expect(rhythm).toHaveAttribute('data-beat', String(beat), { timeout: 4_000 });
    sequence.push((await rhythm.getAttribute('data-cue-star'))!);
    if (beat < 4) await expect(rhythm).not.toHaveAttribute('data-beat', String(beat));
  }
  await expect(page.getByTestId('entry-rhythm-order')).toContainText('已輸入');
  await rhythm.locator('button[data-star-id]').first().focus();
  for (const id of sequence) await rhythm.press(String(Number(id.at(-1))));
  await expect(page.getByTestId('entry-rhythm-order')).toContainText('4 / 4');
  await page.getByTestId('entry-confirm').press('Enter');
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
});

test('R1 ritual copy and star replay cannot submit during presentation', async ({ page }) => {
  await openFirstRun(page); await selectModule(page, 'star-rhythm');
  const surface = page.getByTestId('rune-entry-challenge');
  await expect(surface.getByText('ENTRY RITUAL', { exact: true })).toBeVisible();
  await expect(page.getByTestId('entry-alternative')).toHaveText('換一種挑戰');
  const generation = await surface.getAttribute('data-generation-id');
  await expect(page.getByTestId('entry-confirm')).toBeDisabled();
  await expect(page.getByTestId('entry-rhythm-order')).toContainText('已輸入', { timeout: 4_000 });
  await surface.locator('[data-star-id]').first().click();
  await page.getByTestId('entry-replay').click();
  await expect(page.getByTestId('entry-confirm')).toBeDisabled();
  await expect(page.getByTestId('entry-rhythm-order')).toContainText('請觀看節拍');
  await expect(surface).toHaveAttribute('data-generation-id', generation!);
  await expect(page.getByTestId('rune-login-gate')).toHaveAttribute('data-rune-gate-state', 'challenging');
});

test('R1 word puzzle supports full keyboard ordering and keyboard submit', async ({ page }) => {
  await openFirstRun(page); await selectModule(page, 'rune-word-puzzle');
  const surface = page.getByTestId('rune-entry-challenge');
  const phrase = (await surface.locator('.rec-instruction strong').textContent() || '').match(/「(.+)」/)?.[1] ?? '';
  for (const [index, label] of Array.from(phrase).entries()) {
    const button = surface.getByRole('button', { name: `符文 ${label}`, exact: true });
    await button.focus(); await button.press(index % 2 ? 'Space' : 'Enter');
  }
  await expect(page.getByTestId('entry-word-order')).not.toContainText('1');
  await page.getByTestId('entry-confirm').focus(); await page.getByTestId('entry-confirm').press('Enter');
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
});
