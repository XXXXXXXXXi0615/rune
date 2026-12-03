import { expect, type Page } from '@playwright/test';

async function captureRhythm(page: Page) {
  const rhythm = page.getByTestId('star-rhythm');
  const sequence: string[] = [];
  for (let beat = 1; beat <= 4; beat++) {
    await expect(rhythm).toHaveAttribute('data-beat', String(beat), { timeout: 4_000 });
    const id = await rhythm.getAttribute('data-cue-star');
    if (!id) throw new Error(`Missing visible cue for beat ${beat}`);
    sequence.push(id);
    if (beat < 4) await expect(rhythm).not.toHaveAttribute('data-beat', String(beat));
  }
  await expect(page.getByTestId('entry-rhythm-order')).toContainText('已輸入');
  return sequence;
}

/** Solve only the public instructions using production keyboard/button controls. */
export async function completeEntryChallenge(page: Page) {
  const surface = page.getByTestId('rune-entry-challenge');
  await expect(surface).toBeVisible();
  const type = await surface.getAttribute('data-challenge-type');
  if (type === 'moon-alignment') {
    const text = await surface.getByTestId('entry-target').textContent() || '';
    const target = Number(text.match(/-?\d+/)?.[0]) / 15;
    const step = surface.getByTestId('entry-step');
    await step.focus(); await step.press('Home');
    for (let current = 0; current < target; current++) await step.press('ArrowRight');
    await surface.getByTestId('entry-confirm').click();
    return;
  }
  if (type === 'rune-word-puzzle') {
    const phrase = (await surface.locator('.rec-instruction strong').textContent() || '').match(/「(.+)」/)?.[1] ?? '';
    for (const label of Array.from(phrase)) await surface.getByRole('button', { name: `符文 ${label}`, exact: true }).click();
    await surface.getByTestId('entry-confirm').click();
    return;
  }
  if (type === 'star-rhythm') {
    const sequence = await captureRhythm(page);
    for (const id of sequence) await surface.locator(`[data-star-id="${id}"]`).click();
    await surface.getByTestId('entry-confirm').click();
    return;
  }
  throw new Error(`Unknown entry challenge type: ${type}`);
}
