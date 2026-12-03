import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const evidenceDir = fileURLToPath(new URL('../reports/rune-development-roadmap-v1-2026-10-18/', import.meta.url));

for (const width of [360, 390, 430, 1200]) {
  test(`Roadmap V1 responsive contract ${width}`, async ({ page }, testInfo) => {
    test.setTimeout(90000);
    mkdirSync(evidenceDir, { recursive: true });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' && !message.location().url.startsWith('http://127.0.0.1:47832/')) {
        errors.push(message.text());
      }
    });
    await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
      contentType: 'text/event-stream',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: ': no activity\n\n',
    }));
    await unlockWithDefaults(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/tidewatch');
    await prepareInteractiveApp(page);

    const roadmap = page.getByTestId('development-roadmap');
    const disclosure = roadmap.locator('details');
    const summary = disclosure.locator(':scope > summary');
    await expect(roadmap).toBeVisible();
    await expect(disclosure).not.toHaveAttribute('open', '');
    await roadmap.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${evidenceDir}${testInfo.project.name}-${width}-collapsed.png` });

    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(disclosure).toHaveAttribute('open', '');
    await expect(roadmap.locator('[data-roadmap-id]')).toHaveCount(9);
    await expect(roadmap.locator('[data-status="DONE"]')).toHaveCount(7);
    await expect(roadmap.locator('[data-roadmap-id][data-status="DONE"]')).toHaveCount(6);
    await expect(roadmap.locator('[data-roadmap-id][data-status="BLOCKED"]')).toHaveCount(2);
    await expect(roadmap.locator('[data-roadmap-id][data-status="PLANNED"]')).toHaveCount(1);
    await expect(roadmap.locator('[data-roadmap-id][data-status="IN PROGRESS"]')).toHaveCount(0);
    await expect(roadmap.getByText('目前沒有具備正式依據的施工中項目。')).toBeVisible();
    await expect(roadmap.locator('[data-roadmap-id="codex-live-telemetry"]')).toHaveAttribute('data-status', 'BLOCKED');
    await expect(roadmap.locator('[data-roadmap-id="rune-stash-cleanup"]')).toHaveAttribute('data-status', 'BLOCKED');
    await roadmap.locator('.tw-roadmap-content').evaluate(element => element.parentElement?.scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: `${evidenceDir}${testInfo.project.name}-${width}-expanded.png`, fullPage: false });

    const geometry = await page.evaluate(() => {
      const read = (selector: string) => {
        const element = document.querySelector<HTMLElement>(selector)!;
        const rect = element.getBoundingClientRect();
        return { selector, x: rect.x, y: rect.y, width: rect.width, height: rect.height, clientWidth: element.clientWidth, scrollWidth: element.scrollWidth };
      };
      return {
        viewport: { width: innerWidth, height: innerHeight },
        app: read('#app'),
        page: read('.tidewatch-page'),
        shell: read('.tidewatch-shell'),
        roadmap: read('.tw-roadmap-section'),
        disclosure: read('.tw-roadmap-disclosure'),
        documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    for (const node of [geometry.app, geometry.page, geometry.shell, geometry.roadmap, geometry.disclosure]) {
      expect(node.scrollWidth, node.selector).toBeLessThanOrEqual(node.clientWidth + 1);
    }
    expect(geometry.documentOverflow).toBeLessThanOrEqual(1);
    expect(geometry.app.width).toBe(Math.min(width, 430));

    const lastItem = roadmap.locator('[data-roadmap-id]').last();
    await lastItem.scrollIntoViewIfNeeded();
    const lastRect = await lastItem.boundingBox();
    const dockRect = await page.locator('.mobile-tab-bar').boundingBox();
    expect(lastRect).not.toBeNull();
    expect(dockRect).not.toBeNull();
    expect(lastRect!.y + lastRect!.height).toBeLessThanOrEqual(dockRect!.y + 2);
    await summary.focus();
    await page.keyboard.press('Space');
    await expect(disclosure).not.toHaveAttribute('open', '');
    await page.getByRole('tab', { name: 'AGENT', exact: true }).click();
    await expect(page.getByTestId('tidewatch-agent-view')).toBeVisible();
    await expect(roadmap).toBeVisible();
    await page.getByRole('tab', { name: 'USER', exact: true }).click();
    await expect(page.getByTestId('user-trace')).toBeVisible();
    await expect(page.locator('.tw-activity-console')).toBeVisible();

    writeFileSync(
      `${evidenceDir}${testInfo.project.name}-${width}-geometry.json`,
      JSON.stringify({ geometry, errors }, null, 2),
    );
    expect(errors).toEqual([]);
  });
}

