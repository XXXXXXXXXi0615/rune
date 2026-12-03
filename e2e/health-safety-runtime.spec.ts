import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';

test('hydration and toilet-risk runtime persist independently from Voyage UI', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.08.09');
    localStorage.setItem('lunartide_data', JSON.stringify({ version: 0, state: { auth: { authEnabled: false }, conversations: [], messages: [], providers: [], memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], healthRecords: [], mealEntries: [], diaryEntries: [], aiPrompting: { worldBookEntries: [] } } }));
    if (!sessionStorage.getItem('health-safety-seeded')) {
      localStorage.removeItem('lunartide-hydration-v1');
      localStorage.removeItem('lunartide-toilet-risk-v1');
      sessionStorage.setItem('health-safety-seeded', '1');
    }
  });
  await page.goto('/health');
  await prepareInteractiveApp(page);
  const started = await page.evaluate(async () => {
    const hydration = await import('/src/store/useHydrationStore.ts');
    const toilet = await import('/src/store/useToiletRiskStore.ts');
    hydration.useHydrationStore.getState().addEntry(250);
    toilet.useToiletRiskStore.getState().startIncident('manual');
    return {
      hydration: hydration.getDailyTotal(hydration.useHydrationStore.getState().entries, new Date().toLocaleDateString('sv-SE')),
      toiletSource: toilet.useToiletRiskStore.getState().source,
    };
  });
  expect(started).toEqual({ hydration: 250, toiletSource: 'manual' });
  await page.reload();
  await prepareInteractiveApp(page);
  const restored = await page.evaluate(async () => {
    const hydration = await import('/src/store/useHydrationStore.ts');
    const toilet = await import('/src/store/useToiletRiskStore.ts');
    return {
      hydration: hydration.getDailyTotal(hydration.useHydrationStore.getState().entries, new Date().toLocaleDateString('sv-SE')),
      toiletSource: toilet.useToiletRiskStore.getState().source,
      active: Boolean(toilet.useToiletRiskStore.getState().activeIncidentId),
    };
  });
  expect(restored).toEqual({ hydration: 250, toiletSource: 'manual', active: true });
  await page.evaluate(async () => {
    const toilet = await import('/src/store/useToiletRiskStore.ts');
    toilet.useToiletRiskStore.getState().resolveIncident();
  });
  expect(await page.evaluate(async () => {
    const toilet = await import('/src/store/useToiletRiskStore.ts');
    return toilet.useToiletRiskStore.getState().activeIncidentId;
  })).toBeNull();
});
