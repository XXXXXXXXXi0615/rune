import { test as base, expect, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { prepareInteractiveApp } from './unlock';
import { completeEntryChallenge } from './entryChallenge';

// Only isolated browser contexts are seeded. Login still uses the real verifier.
const credential = 'header-regression-fixture';
export async function seedHeader(page: Page) {
  await page.addInitScript(({ hash }) => {
    // Exit navigates to an opaque about:blank origin, which has no storage.
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    if (localStorage.getItem('lunartide_data')) return;
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ version: 3, state: {
      auth: { authEnabled: true, username: 'shuri', passwordHash: hash, accessString: '', onboardingComplete: true, isUnlocked: false },
      theme: 'light', userName: 'shuri',
      profile: { displayName: 'shuri', avatarInitial: 'S', avatarColor: 'user', status: '', bio: '', signature: '' },
      partner: { id: 'agent-default', name: 'agent', displayName: '智能體', avatarInitial: '智', avatarColor: 'char', status: '', bio: '', personalityNote: '', signature: '' },
      providers: [], conversations: [], messages: [], todos: [], memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], aiPrompting: { worldBookEntries: [] },
    } }));
  }, { hash: createHash('sha256').update(credential).digest('hex') });
}
export async function readyHeader(page: Page) {
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  if (await page.getByTestId('rune-access-input').isVisible()) {
    await page.getByTestId('rune-access-input').fill(credential);
    await page.getByTestId('rune-access-input').press('Enter');
    await completeEntryChallenge(page);
  }
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
  await prepareInteractiveApp(page);
}
export async function openHeader(page: Page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-testid="rune-access-input"], [data-testid="app-shell-ready"]')).toBeVisible();
  await readyHeader(page);
}

// Strict error collection: no generic ERR_* or module-import suppression.
// Only errors whose URL identifies an external service are reported separately.
export const test = base.extend<{ headerAudit: void }>({
  headerAudit: [async ({ page }, use, info) => {
    const application: string[] = [];
    const external: unknown[] = [];
    const isExternal = (url: string) => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url) || url === 'http://127.0.0.1:47832/events';
    page.on('pageerror', error => application.push(error.message));
    page.on('console', message => {
      if (message.type() !== 'error') return;
      const item = { text: message.text(), url: message.location().url };
      if (isExternal(item.url)) external.push(item);
      else if (info.title.startsWith('B —') && item.url.endsWith('/branding/rune/rune-orb-neutral.png') && /404/.test(item.text)) external.push({ ...item, expectedFaultInjection: true });
      else application.push(JSON.stringify(item));
    });
    page.on('requestfailed', request => external.push({ url: request.url(), failure: request.failure(), external: isExternal(request.url()) }));
    await use();
    await info.attach('runtime-network-audit', { body: JSON.stringify({ application, network: external }, null, 2), contentType: 'application/json' });
    expect(application, 'unexpected application errors').toEqual([]);
  }, { auto: true }],
});
