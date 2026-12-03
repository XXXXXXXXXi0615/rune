import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
];

async function openTidewatch(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/tidewatch', { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('[data-testid="tidewatch-page-root"]')).toBeVisible({ timeout: 10_000 });
}

test.describe('TIDEWATCH Phase 1B-A information architecture', () => {
  test('USER maps canonical Phase 1A domains into honest presentation sections', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await openTidewatch(page);
    const userTab = page.getByRole('tab', { name: 'USER', exact: true });
    const agentTab = page.getByRole('tab', { name: 'AGENT', exact: true });
    await expect(userTab).toHaveAttribute('aria-selected', 'true');
    await expect(agentTab).toHaveAttribute('aria-selected', 'false');
    await expect(page.getByRole('tab', { name: 'AI', exact: true })).toHaveCount(0);

    const panel = page.locator('[data-testid="tidewatch-user-view"]');
    for (const title of ['NOW', 'WRITING', 'RUNE', 'TIDEMARKS']) {
      await expect(panel.getByRole('heading', { name: new RegExp(`^${title}`) })).toBeVisible();
    }
    await expect(panel.getByText('TIMELINE')).toHaveCount(0);
    await expect(page.locator('[data-testid="tidewatch-checkin"]')).toBeVisible();
    await expect(page.locator('[data-testid="tidewatch-wordtrace"]')).toContainText('記錄正在形成');
    await expect(page.locator('[data-testid="tidewatch-rune"]')).toContainText('不會讀取您的文字內容');
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('AGENT renders an honest telemetry-free state and no fabricated activity', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await openTidewatch(page);
    await page.getByRole('tab', { name: 'AGENT', exact: true }).click();
    const panel = page.locator('[data-testid="tidewatch-agent-view"]');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('尚未連接可觀測的智能體');
    await expect(panel).toContainText('運行');
    await expect(panel).toContainText('工具調用');
    await expect(panel).toContainText('文件變更');
    await expect(panel).toContainText('測試和執行結果');
    await expect(panel).toContainText('不顯示推測或模擬活動');
    await expect(page.locator('[data-testid="tidewatch-recent-checkins"]')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  for (const viewport of VIEWPORTS) {
    test(`${viewport.width}×${viewport.height}: centered shell, usable switch, no horizontal overflow`, async ({ page }) => {
      const { consoleErrors, pageErrors } = collectErrors(page);
      await page.setViewportSize(viewport);
      await openTidewatch(page);
      const tabs = page.locator('.tw-view-switch');
      await expect(tabs).toBeVisible();
      const geometry = await page.evaluate(() => {
        const shell = document.querySelector('.tidewatch-shell')!.getBoundingClientRect();
        const switchRect = document.querySelector('.tw-view-switch')!.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          shellCenterDelta: Math.abs((shell.left + shell.right) / 2 - innerWidth / 2),
          switchWidth: switchRect.width,
        };
      });
      expect(geometry.overflow).toBeLessThanOrEqual(1);
      expect(geometry.shellCenterDelta).toBeLessThanOrEqual(1);
      expect(geometry.switchWidth).toBeGreaterThan(300);
      await page.getByRole('tab', { name: 'AGENT', exact: true }).click();
      await expect(page.locator('[data-testid="tidewatch-agent-view"]')).toBeVisible();
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });
  }
});
