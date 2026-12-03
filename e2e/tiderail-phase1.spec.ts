import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const proposal = {
  id: 'proposal:manual:orb', projectId: 'lunartide', title: '整理 TideRail 快捷控制器', summary: '驗證待決提案摘要。',
  category: 'ux_polish', priority: 'P2', sourceRefs: [{ type: 'manual_observation', id: 'orb-acceptance' }],
  impact: '降低全域控制器層級', dependencies: [], acceptanceCriteria: ['Orb 可操作'], completedCriteria: [],
  firstAction: '驗證 palette', sourceRoute: '/quests', started: false, status: 'proposed', createdAt: 1, updatedAt: 1,
};

async function boot(page: Page, width = 1280, height = 900) {
  await page.setViewportSize({ width, height });
  await page.addInitScript((seed) => {
    localStorage.setItem('lunartide-tiderail-v1', JSON.stringify({
      version: 3,
      state: {
        mainlines: [], activeMainlineId: null,
        driftItems: [{ id: 'drift-today', title: '今天的偏航', priority: 'P2', relationToMainline: '測試', sourceRoute: '/quests', status: 'inbox', createdAt: new Date().toISOString() }],
        interruptedStack: [], sessionClosures: [], proposals: [seed], activeMainlineProposalId: null,
        decisionLedger: [{ proposalId: 'legacy', decision: { verdict: 'reject', rationale: 'legacy', appliedRules: ['legacy'], decidedBy: 'policy_engine', policyVersion: 'tiderail-policy-v1', decidedAt: 1 } }],
        adjudicationGeneration: {}, proposalInterruptionContracts: [], pausedProposalStack: [], migrationVersion: 3,
      },
    }));
  }, proposal);
  await unlockWithDefaults(page);
  await page.goto('/quests');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('tiderail-orb')).toBeVisible({ timeout: 15_000 });
}

test.describe('TideRail Orb simplification', () => {
  test('desktop orb opens one anchored palette without navigation or page disruption', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await boot(page);
    const orb = page.getByTestId('tiderail-orb');
    const beforeUrl = page.url();
    const beforeScroll = await page.evaluate(() => window.scrollY);
    const title = page.locator('.quest-header > div').first();
    const [orbBox, titleBox] = await Promise.all([orb.boundingBox(), title.boundingBox()]);
    expect(orbBox && titleBox && (orbBox.x >= titleBox.x + titleBox.width || orbBox.y >= titleBox.y + titleBox.height || orbBox.x + orbBox.width <= titleBox.x || orbBox.y + orbBox.height <= titleBox.y)).toBeTruthy();

    await orb.click();
    const palette = page.getByTestId('tiderail-palette');
    await expect(palette).toBeVisible();
    await expect(palette).toHaveCount(1);
    expect(page.url()).toBe(beforeUrl);
    expect(await page.evaluate(() => window.scrollY)).toBe(beforeScroll);
    await expect(page.getByTestId('quest-page-root')).toBeVisible();
    await expect(page.locator('.tiderail-palette')).not.toHaveCSS('position', 'fixed');
    await page.screenshot({ path: 'e2e-screenshots/tiderail-orb-desktop.png', fullPage: true });

    await page.locator('.quest-header').click({ position: { x: 4, y: 4 } });
    await expect(palette).toHaveCount(0);
    await orb.click();
    await page.keyboard.press('Escape');
    await expect(palette).toHaveCount(0);
    await expect(orb).toBeFocused();
    expect(page.url()).toBe(beforeUrl);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('public verdict UI is absent while legacy decision data remains persisted', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await boot(page);
    await page.goto('/quests/tiderail');
    await expect(page.getByTestId('tiderail-page')).toBeVisible();
    await expect(page.locator('.tiderail-page__title')).toContainText('主線 · 偏航');
    await expect(page.getByTestId('tiderail-tab')).toContainText('待決提案');
    await expect(page.getByTestId('tiderail-tab')).not.toContainText('公開裁決');
    await expect(page.getByTestId('tiderail-tab').getByRole('button', { name: '支持' })).toHaveCount(0);
    await expect(page.getByTestId('tiderail-tab').getByRole('button', { name: '反對' })).toHaveCount(0);
    const legacyCount = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-tiderail-v1') || '{}').state?.decisionLedger?.length);
    expect(legacyCount).toBe(1);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('390px orb opens a bottom sheet without overflow or route changes', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await boot(page, 390, 844);
    const beforeUrl = page.url();
    const orb = page.getByTestId('tiderail-orb');
    await orb.click();
    const sheet = page.getByTestId('tiderail-palette');
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveCSS('position', 'fixed');
    expect(page.url()).toBe(beforeUrl);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: 'e2e-screenshots/tiderail-orb-mobile-390.png', fullPage: true });
    await sheet.getByRole('button', { name: '關閉潮軌快捷面板' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(orb).toBeFocused();
    expect(page.url()).toBe(beforeUrl);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
