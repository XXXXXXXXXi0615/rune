import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ timeout: 120_000 });
const runtimeErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const errors: string[] = [];
  runtimeErrors.set(page, errors);
  page.on('console', (message) => { if (message.type() === 'error' && !/ERR_(FAILED|CONNECTION_CLOSED)/.test(message.text())) errors.push('console.error: ' + message.text()); });
  page.on('pageerror', (error) => errors.push('pageerror: ' + error.message));
});
test.afterEach(({ page }) => expect(runtimeErrors.get(page) || []).toEqual([]));

const ROUTES = [
  { name: 'Home', path: '/', pet: 'visible' },
  { name: 'Chat', path: '/chat', pet: 'visible' },
  { name: 'Music', path: '/music', pet: 'absent' },
  { name: 'Calendar', path: '/calendar', pet: 'hidden' },
  { name: 'Settings', path: '/settings', pet: 'hidden' },
  { name: 'Rune Stash', path: '/stash', pet: 'visible' },
  { name: 'Journal', path: '/journal', pet: 'visible' },
] as const;

async function installState(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, theme: 'dark', conversations: [], providers: [], aiRoles: {} }, version: 2 }));
    localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items: [
      { id: 'pet-color', type: 'color', title: 'Moonmilk', value: '#F4E9DC', tags: [], favorite: false, createdAt: 1, updatedAt: 1 },
      { id: 'pet-text', type: 'text', title: 'Safe region', value: 'Keep clear', tags: [], favorite: false, createdAt: 2, updatedAt: 2 },
    ] }, version: 1 }));
    localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({ state: { preferences: { enabled: true, manuallyHidden: false, pinned: false, position: { mobile: { x: .82, y: .58 }, tablet: { x: .82, y: .58 }, desktop: { x: .82, y: .58 } } } }, version: 5 }));
    window.addEventListener('unhandledrejection', (event) => console.error('__UNHANDLED_REJECTION__', event.reason));
  });
}

async function ready(page: Page, path: string, width: number) {
  await page.setViewportSize({ width, height: width >= 1000 ? 900 : 844 });
  await page.goto(path);
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await page.waitForTimeout(220);
}

async function auditGeometry(page: Page) {
  return page.evaluate(() => {
    const pet = document.querySelector<HTMLElement>('.companion-pet');
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    if (!pet) return { visible: false, inCanvas: false, offscreen: false, horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, dockOverlap: false, headerOverlap: false, orbOverlap: false, controlOverlaps: [] as string[] };
    const petRect = pet.getBoundingClientRect();
    const canvasWidth = Math.min(viewportWidth, 430);
    const canvasLeft = Math.max(0, (viewportWidth - canvasWidth) / 2);
    const overlaps = (node: Element | null) => {
      if (!(node instanceof HTMLElement)) return false;
      const style = getComputedStyle(node);
      const rect = node.getBoundingClientRect();
      if (style.display === 'none' || style.visibility === 'hidden' || rect.width <= 0 || rect.height <= 0) return false;
      return petRect.right > rect.left && petRect.left < rect.right && petRect.bottom > rect.top && petRect.top < rect.bottom;
    };
    const modal = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
    const controlRoot = modal ?? document.querySelector<HTMLElement>('#app main');
    const controls = Array.from(controlRoot?.querySelectorAll<HTMLElement>(':is(button,a[href],input,textarea,select,[role="button"],[role="tab"])') ?? [])
      .filter((node) => !node.closest('.companion-pet-host') && node.getBoundingClientRect().width < canvasWidth * .9 && overlaps(node))
      .map((node) => node.getAttribute('aria-label') || node.textContent?.trim().slice(0, 32) || String(node.className))
      .slice(0, 8);
    return {
      visible: getComputedStyle(pet).visibility !== 'hidden' && petRect.width > 0 && petRect.height > 0,
      inCanvas: petRect.left >= canvasLeft - 1 && petRect.right <= canvasLeft + canvasWidth + 1,
      offscreen: petRect.left < -1 || petRect.top < -1 || petRect.right > viewportWidth + 1 || petRect.bottom > viewportHeight + 1,
      horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      dockOverlap: overlaps(document.querySelector('.mobile-tab-bar')),
      headerOverlap: Array.from(document.querySelectorAll('.route-status-island,.rune-signature-wordmark,.rune-brand-logo,.app-top-bar,.system-top-bar')).some(overlaps),
      orbOverlap: overlaps(document.querySelector('[data-testid="rune-orb-host"]')),
      controlOverlaps: controls,
    };
  });
}

for (const viewport of [{ width: 390, label: '390' }, { width: 430, label: '430' }, { width: 1440, label: 'desktop' }]) {
  test(viewport.label + ' cross-page global pet geometry matrix', async ({ page }) => {
    await installState(page);
    for (const route of ROUTES) {
      await ready(page, route.path, viewport.width);
      if (route.pet === 'visible') {
        await expect(page.locator('.companion-pet'), route.name + ': pet visible').toBeVisible();
      } else if (route.pet === 'absent') {
        await expect(page.locator('.companion-pet')).toHaveCount(0);
      } else {
        await expect(page.locator('.companion-pet')).not.toBeVisible();
      }
      const audit = await auditGeometry(page);
      if (route.pet !== 'visible') {
        expect(audit.visible, route.name + ': current presentation policy').toBe(false);
        continue;
      }
      expect(audit.visible, route.name + ': pet visible').toBe(true);
      expect(audit.inCanvas, route.name + ': canonical canvas').toBe(true);
      expect(audit.offscreen, route.name + ': offscreen').toBe(false);
      expect(audit.horizontalOverflow, route.name + ': horizontal overflow').toBeLessThanOrEqual(1);
      expect(audit.dockOverlap, route.name + ': dock overlap').toBe(false);
      expect(audit.headerOverlap, route.name + ': header overlap').toBe(false);
      expect(audit.orbOverlap, route.name + ': Rune Orb overlap').toBe(false);
      expect(audit.controlOverlaps, route.name + ': interactive overlaps').toEqual([]);
    }
  });
}

test('dynamic surface open close rapid toggle and resize stay stable', async ({ page }) => {
  await installState(page);
  await ready(page, '/stash', 390);
  await page.evaluate(() => {
    const pet = document.querySelector('.companion-pet');
    (window as Window & { __petPositionMutations?: number }).__petPositionMutations = 0;
    if (pet) new MutationObserver(() => { (window as Window & { __petPositionMutations?: number }).__petPositionMutations! += 1; }).observe(pet, { attributes: true, attributeFilter: ['style'] });
  });
  const persistedBefore = await page.evaluate(() => localStorage.getItem('lunartide-companion-pet-v1'));
  await page.getByRole('button', { name: '新增素材' }).click();
  await page.waitForTimeout(240);
  const openAudit = await auditGeometry(page);
  expect(openAudit.visible).toBe(true);
  expect(openAudit.controlOverlaps).toEqual([]);
  const relocated = await page.locator('.companion-pet').evaluate((node) => ({ left: node.getBoundingClientRect().left, top: node.getBoundingClientRect().top }));
  await page.getByRole('button', { name: '關閉' }).click();
  await page.waitForTimeout(220);
  const afterClose = await page.locator('.companion-pet').evaluate((node) => ({ left: node.getBoundingClientRect().left, top: node.getBoundingClientRect().top }));
  expect(Math.hypot(afterClose.left - relocated.left, afterClose.top - relocated.top), 'closing does not force a jump home').toBeLessThan(2);
  for (let index = 0; index < 4; index += 1) {
    await page.getByRole('button', { name: '新增素材' }).click();
    await page.getByRole('button', { name: '關閉' }).click();
  }
  await page.waitForTimeout(260);
  const mutationCount = await page.evaluate(() => (window as Window & { __petPositionMutations?: number }).__petPositionMutations || 0);
  expect(mutationCount, 'rapid toggle relocation count stays bounded').toBeLessThanOrEqual(6);
  await page.setViewportSize({ width: 430, height: 844 });
  await page.waitForTimeout(260);
  expect((await auditGeometry(page)).inCanvas).toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(260);
  const resizedAudit = await auditGeometry(page);
  expect(resizedAudit.inCanvas).toBe(true);
  expect(resizedAudit.offscreen).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem('lunartide-companion-pet-v1'))).toBe(persistedBefore);
});

test('manual only drag release and idle relocation do not thrash', async ({ page }) => {
  await installState(page);
  await ready(page, '/stash', 1440);
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-companion-mode', 'manual-only');
  const assetBefore = await host.getAttribute('data-companion-rendered-asset');
  const pet = page.locator('.companion-pet');
  const box = await pet.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x - 90, box!.y - 70, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(220);
  expect(await page.evaluate(() => localStorage.getItem('lunartide-companion-pet-v1'))).toContain('position');
  expect(await host.getAttribute('data-companion-rendered-asset')).toBe(assetBefore);
  const samples: Array<{ left: number; top: number }> = [];
  for (let index = 0; index < 7; index += 1) {
    samples.push(await pet.evaluate((node) => ({ left: node.getBoundingClientRect().left, top: node.getBoundingClientRect().top })));
    await page.waitForTimeout(80);
  }
  const unique = new Set(samples.map((sample) => sample.left.toFixed(1) + ',' + sample.top.toFixed(1)));
  expect(unique.size, 'no idle relocation loop or visible teleport jitter').toBeLessThanOrEqual(2);
});
