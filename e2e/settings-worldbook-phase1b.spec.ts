import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const legacyEntries = [
  { id: 'legacy-place', title: '舊地點', type: 'location', content: '原封不動的內容', keywords: ['海邊', '潮汐'] },
  { id: 'shared-id', title: '衝突保留', type: 'concept', content: '不可覆寫', keywords: ['衝突'] },
];

async function seedOwnershipFixture(page: Page, migrationVersion = 0) {
  await page.addInitScript(({ legacy, version }) => {
    const memoryEntries = [{ id: 'memory-byte-proof', scene: 'memory stays separate', triggerText: '', bodyThoughts: '', bodySensations: '', summary: 'memory stays separate', createdAt: 10, updatedAt: 10 }];
    localStorage.setItem('lunartide_worldbook_v1', JSON.stringify(legacy));
    localStorage.setItem('lunartide_data', JSON.stringify({ version: 2, state: {
      auth: { authEnabled: false }, memoryEntries,
      aiPrompting: { worldBookEnabled: true, worldBookMigrationVersion: version, worldBookEntries: [
        { id: 'shared-id', title: 'Canonical', content: 'canonical wins', keywords: ['main'], enabled: false, priority: 9, createdAt: 1, updatedAt: 2 },
      ] },
    } }));
  }, { legacy: legacyEntries, version: migrationVersion });
  await unlockWithDefaults(page);
}

function runtimeErrors(page: Page) {
  const errors = collectErrors(page);
  const rejections: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error' && /unhandledrejection/i.test(message.text())) rejections.push(message.text()); });
  return { ...errors, rejections };
}

test.describe('canonical Worldbook', () => {
    test('migrates once, preserves memory bytes and survives reload without duplicates', async ({ page }) => {
      const errors = runtimeErrors(page);
      await seedOwnershipFixture(page);
      await page.goto('/settings');
      await prepareInteractiveApp(page);
      await expect.poll(() => page.evaluate(() => {
        const persisted = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state;
        return { entries: persisted.aiPrompting.worldBookEntries, version: persisted.aiPrompting.worldBookMigrationVersion,
          memory: JSON.stringify(persisted.memoryEntries), legacy: localStorage.getItem('lunartide_worldbook_v1') };
      })).toMatchObject({ version: 1, memory: JSON.stringify([{ id: 'memory-byte-proof', scene: 'memory stays separate', triggerText: '', bodyThoughts: '', bodySensations: '', summary: 'memory stays separate', createdAt: 10, updatedAt: 10 }]), legacy: JSON.stringify(legacyEntries) });
      const beforeReload = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.aiPrompting.worldBookEntries);
      expect(beforeReload).toHaveLength(3);
      expect(beforeReload[1]).toMatchObject({ id: 'legacy-place', content: '原封不動的內容', keywords: ['海邊', '潮汐'], enabled: true, metadata: { legacyType: 'location' } });
      expect(beforeReload[2].id).toMatch(/^legacy-shared-id-/);
      await page.reload();
      await prepareInteractiveApp(page);
      const afterReload = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.aiPrompting.worldBookEntries);
      expect(afterReload).toEqual(beforeReload);
      expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]); expect(errors.rejections).toEqual([]);
    });

    test('Settings opens the existing editor and writes only the canonical owner', async ({ page }) => {
      const errors = runtimeErrors(page);
      await seedOwnershipFixture(page, 1);
      await page.goto('/settings/lunaris/memory');
      await prepareInteractiveApp(page);
      const legacyBefore = await page.evaluate(() => localStorage.getItem('lunartide_worldbook_v1'));
      const memoryBefore = await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.memoryEntries));
      await expect(page.locator('.mwp-overlay')).toBeVisible();
      await page.locator('.mwp-tab').nth(1).click();
      await page.locator('.mwp-add-btn').click();
      await page.locator('.mwp-form-input').nth(0).fill('新條目');
      await page.locator('.mwp-form-input').nth(1).fill('新,觸發');
      await page.locator('.mwp-form-textarea').fill('只寫 canonical');
      await page.locator('.mwp-form-submit').click();
      await expect(page.getByText('新條目', { exact: true })).toBeVisible();
      const after = await page.evaluate(() => {
        const state = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state;
        return { world: state.aiPrompting.worldBookEntries, memory: JSON.stringify(state.memoryEntries), legacy: localStorage.getItem('lunartide_worldbook_v1') };
      });
      expect(after.world.some((entry: { title: string }) => entry.title === '新條目')).toBe(true);
      expect(after.legacy).toBe(legacyBefore);
      expect(after.memory).toBe(memoryBefore);
      expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]); expect(errors.rejections).toEqual([]);
    });
});
