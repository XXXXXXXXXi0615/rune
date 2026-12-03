import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const VIEWPORTS = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }];

async function openTidewatch(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/tidewatch', { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('tidewatch-page-root')).toBeVisible();
}

async function seedTelemetry(page: Page, completed = false) {
  await page.evaluate(async ({ completed }) => {
    const timestamp = Date.now() - 5000;
    const events = [
      { id: 'agent:external:fixture-source:run-start', timestamp, type: 'run_start', sourceId: 'fixture-source', sourceKind: 'external', agentId: 'Agent B', runId: 'fixture-run', title: 'Foundation verification', metadata: { provider: 'DeepSeek', model: 'fixture-model' } },
      { id: 'agent:external:fixture-source:tool', timestamp: timestamp + 1000, type: 'tool_call', sourceId: 'fixture-source', sourceKind: 'external', agentId: 'Agent B', runId: 'fixture-run', title: 'Run test tool', metadata: { toolName: 'fixture-tool' } },
      { id: 'agent:external:fixture-source:file', timestamp: timestamp + 2000, type: 'file_change', sourceId: 'fixture-source', sourceKind: 'external', agentId: 'Agent B', runId: 'fixture-run', title: 'Update fixture file', metadata: { filePath: 'src/fixture.ts' } },
      { id: 'agent:external:fixture-source:test', timestamp: timestamp + 3000, type: 'test', sourceId: 'fixture-source', sourceKind: 'external', agentId: 'Agent B', runId: 'fixture-run', title: 'Fixture tests', metadata: { testPassed: 4, testFailed: 0 } },
      ...(completed ? [{ id: 'agent:external:fixture-source:run-end', timestamp: timestamp + 4000, type: 'run_end', sourceId: 'fixture-source', sourceKind: 'external', agentId: 'Agent B', runId: 'fixture-run', title: 'Foundation verification complete', metadata: { exitCode: 0, durationMs: 4000 } }] : []),
    ];
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('lunartide-tidewatch-v1', 1);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('activity_events', 'readwrite');
        for (const event of events) tx.objectStore('activity_events').put(event);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
  }, { completed });
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('tidewatch-page-root')).toBeVisible();
  await page.getByRole('tab', { name: 'AGENT', exact: true }).click();
}

test.describe('TIDEWATCH Phase 1B-B agent telemetry foundation', () => {
  test('visual closure: header separation, route-owned pet suppression, compact empty state', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openTidewatch(page);
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
    const overlap = await page.evaluate(() => {
      const back = document.querySelector('.tidewatch-header .view-back')!.getBoundingClientRect();
      const title = document.querySelector('.tidewatch-title-block')!.getBoundingClientRect();
      return Math.min(back.right, title.right) - Math.max(back.left, title.left) > 0 && Math.min(back.bottom, title.bottom) - Math.max(back.top, title.top) > 0;
    });
    expect(overlap).toBe(false);
    await page.getByRole('tab', { name: 'AGENT', exact: true }).click();
    const emptyHeight = await page.locator('.tw-agent-empty').evaluate((node) => node.getBoundingClientRect().height);
    expect(emptyHeight).toBeLessThan(260);
    expect(consoleErrors).toEqual([]); expect(pageErrors).toEqual([]);
  });

  test('canonical fixture projects source, active run, metrics, trace, provider metadata and survives reload', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await openTidewatch(page); await seedTelemetry(page);
    await expect(page.getByTestId('tidewatch-agent-sources')).toContainText('fixture-source');
    await expect(page.getByTestId('tidewatch-agent-sources')).toContainText('RUNNING');
    await expect(page.getByTestId('tidewatch-agent-sources')).toContainText('Provider · DeepSeek · fixture-model');
    await expect(page.getByTestId('tidewatch-current-run')).toContainText('Foundation verification');
    await expect(page.getByTestId('tidewatch-current-run')).toContainText('1');
    await expect(page.getByTestId('tidewatch-current-run')).toContainText('4 / 0');
    for (const label of ['RUN', 'TOOL', 'FILE', 'TEST']) await expect(page.getByTestId('tidewatch-agent-trace')).toContainText(label);
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await page.getByRole('tab', { name: 'AGENT', exact: true }).click();
    await expect(page.getByTestId('tidewatch-current-run')).toContainText('Foundation verification');
    expect(consoleErrors).toEqual([]); expect(pageErrors).toEqual([]);
  });

  test('run_end projects completed while USER domains remain present', async ({ page }) => {
    await openTidewatch(page); await seedTelemetry(page, true);
    await expect(page.getByTestId('tidewatch-current-run')).toContainText('COMPLETED');
    await expect(page.getByTestId('tidewatch-agent-today')).toContainText('COMPLETED');
    await page.getByRole('tab', { name: 'USER', exact: true }).click();
    for (const id of ['tidewatch-wordtrace', 'tidewatch-checkin', 'tidewatch-rune', 'tidewatch-tidemarks']) await expect(page.getByTestId(id)).toBeVisible();
    await expect(page.getByTestId('tidewatch-recent-checkins')).toHaveCount(0);
  });

  for (const viewport of VIEWPORTS) test(`${viewport.width}×${viewport.height}: seeded AGENT UI has no overflow`, async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize(viewport); await openTidewatch(page); await seedTelemetry(page);
    await expect(page.getByTestId('tidewatch-current-run')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    expect(consoleErrors).toEqual([]); expect(pageErrors).toEqual([]);
  });
});
