import { test, expect } from '@playwright/test';
import { completeEntryChallenge } from './helpers/entryChallenge';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce', trace: 'off', screenshot: 'off', video: 'off' });
for (const type of ['moon-alignment', 'rune-word-puzzle', 'star-rhythm']) {
  test(`5H ${type}: reduced-motion touch and keyboard closure`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', message => { if (message.type() === 'error') errors.push(`${message.text()} ${message.location().url}`); });
    page.on('pageerror', () => errors.push('pageerror'));
    await page.addInitScript(() => localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15'));
    await page.route('http://127.0.0.1:47832/events', route => route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' }));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/login'); await expect(page.locator('#pre-splash')).toHaveCount(0);
    await page.getByTestId('rune-create').tap();
    const surface = page.getByTestId('rune-entry-challenge');
    for (let i = 0; i < 50 && await surface.getAttribute('data-challenge-type') !== type; i++) await page.getByTestId('entry-alternative').tap();
    await expect(surface).toHaveAttribute('data-challenge-type', type);
    for (const button of await surface.getByRole('button').all()) {
      const box = await button.boundingBox(); expect(box && box.width >= 44 && box.height >= 44).toBeTruthy();
    }
    if (type === 'moon-alignment') {
      const range = page.getByTestId('entry-step'); const before = await range.inputValue(); const box = (await range.boundingBox())!;
      await page.touchscreen.tap(box.x + 6, box.y + box.height / 2); expect(await range.inputValue()).not.toBe(before);
    } else if (type === 'rune-word-puzzle') {
      const token = surface.locator('[data-token-id]').first(); await token.focus(); await token.press('Space');
      await page.getByTestId('entry-undo').tap(); await token.tap(); await page.getByTestId('entry-clear').tap();
    } else {
      await expect(surface.locator('.rec-stars button').first()).toHaveCSS('transition-duration', '0s');
    }
    await completeEntryChallenge(page);
    await expect(page.getByTestId('app-shell-ready')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.reload(); await expect(page.locator('#pre-splash')).toHaveCount(0); await expect(page.getByTestId('app-shell-ready')).toBeVisible();
    expect(errors).toEqual([]);
  });
}
