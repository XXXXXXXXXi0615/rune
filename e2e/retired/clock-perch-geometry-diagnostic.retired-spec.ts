import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page, packId: 'clawd' | 'logos', scale: number) {
  await page.addInitScript(({ packId, scale }) => {
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, profile: { displayName: 'Perch geometry' }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
    localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({ state: { preferences: { version: 4, selectedPetPackId: packId, enabled: true, scale, position: { desktop: { x: .94, y: .78 }, tablet: { x: .91, y: .72 }, mobile: { x: .86, y: .68 } }, presentationMode: { desktop: 'free', tablet: 'free', mobile: 'free' }, miniOffset: { desktop: .486, tablet: .486, mobile: .486 }, placement: { desktop: { mode: 'free' }, tablet: { mode: 'free' }, mobile: { mode: 'free' } } } }, version: 4 }));
  }, { packId, scale });
}

async function dragToClock(page: Page) {
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  const [petBox, clockBox] = await Promise.all([pet.boundingBox(), clock.boundingBox()]);
  if (!petBox || !clockBox) throw new Error('missing geometry');
  const startX = petBox.x + petBox.width / 2;
  const startY = petBox.y + petBox.height / 2;
  const geometry = await page.getByTestId('companion-pet-host').evaluate((host) => {
    const pet = host.querySelector<HTMLElement>('.companion-pet')!;
    return {
      footAnchor: Number((host as HTMLElement).dataset.clawdFootAnchorY),
      logicalSize: Number.parseFloat(getComputedStyle(pet).getPropertyValue('--pet-size')),
    };
  });
  const cssTop = petBox.y + petBox.height - geometry.logicalSize;
  const pointerOffsetY = startY - cssTop;
  const renderedScale = petBox.height / geometry.logicalSize;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 8, startY, { steps: 2 });
  await page.mouse.move(
    clockBox.x + clockBox.width / 2,
    clockBox.y + 10 + pointerOffsetY - geometry.logicalSize
      + renderedScale * geometry.logicalSize * (1 - geometry.footAnchor),
    { steps: 10 },
  );
  await page.mouse.up();
}

async function measure(page: Page) {
  return page.evaluate(async () => {
    const host = document.querySelector<HTMLElement>('[data-testid="companion-pet-host"]')!;
    const pet = host.querySelector<HTMLElement>('.companion-pet')!;
    const visual = pet.querySelector<HTMLElement>(':scope > img, :scope > .companion-sprite')!;
    const clock = document.querySelector<HTMLElement>('[data-pet-perch-surface="home-flow-clock"]')!;
    const hostRect = host.getBoundingClientRect();
    const petRect = pet.getBoundingClientRect();
    const visualRect = visual.getBoundingClientRect();
    const clockRect = clock.getBoundingClientRect();
    const css = getComputedStyle(pet);
    const footAnchor = Number(host.dataset.clawdFootAnchorY);
    const visibleHeight = Number(host.dataset.clawdVisibleHeight);
    const { COMPANION_PET_PACKS } = await import('/src/features/companionPets/companionPetPacks.ts');
    const pack = COMPANION_PET_PACKS[host.dataset.petPack as keyof typeof COMPANION_PET_PACKS];
    const visualDefinition = pack?.visuals.find((candidate) => candidate.id === host.dataset.clawdAssetId);
    const visibleBottom = visualDefinition?.normalization.visibleBounds.bottom ?? 1;
    const hostFoot = petRect.top + petRect.height * footAnchor;
    const visibleFoot = visualRect.top + visualRect.height * visibleBottom;
    return { dpr: devicePixelRatio, placement: host.dataset.clawdPlacement, pack: host.dataset.petPack, asset: host.dataset.clawdAssetId, hostRect: { top: hostRect.top, height: hostRect.height }, petRect: { top: petRect.top, bottom: petRect.bottom, height: petRect.height }, visualRect: { top: visualRect.top, bottom: visualRect.bottom, height: visualRect.height }, clockTop: clockRect.top, footAnchor, visibleHeight, visibleBottom, hostFoot, visibleFoot, hostDelta: hostFoot - clockRect.top, visibleDelta: visibleFoot - clockRect.top, horizontalDelta: Math.abs((petRect.left + petRect.width / 2) - (clockRect.left + clockRect.width / 2)), transform: css.transform, scale: css.getPropertyValue('--companion-scale'), visualScaleY: css.getPropertyValue('--clawd-visual-scale-y'), visualY: css.getPropertyValue('--clawd-visual-y') };
  });
}

for (const config of [
  { width: 1440, height: 900, dpr: 1 },
  { width: 1440, height: 900, dpr: 2 },
  { width: 1024, height: 768, dpr: 1 },
  { width: 1024, height: 768, dpr: 2 },
]) {
  test.describe(`${config.width}x${config.height} DPR ${config.dpr}`, () => {
    test.use({
      viewport: { width: config.width, height: config.height },
      deviceScaleFactor: config.dpr,
    });

    for (const packId of ['clawd', 'logos'] as const) {
      for (const scale of [1, 1.2]) {
        test(`${packId} scale ${scale} visible foot aligns`, async ({ page }) => {
          const consoleErrors: string[] = [];
          const pageErrors: string[] = [];
          page.on('console', (message) => {
            if (message.type() === 'error') consoleErrors.push(message.text());
          });
          page.on('pageerror', (error) => pageErrors.push(error.message));
          await page.addInitScript(() => {
            (window as typeof window & { __perchUnhandled?: string[] }).__perchUnhandled = [];
            window.addEventListener('unhandledrejection', (event) => {
              (window as typeof window & { __perchUnhandled: string[] }).__perchUnhandled.push(String(event.reason));
            });
          });
          await seed(page, packId, scale);
          await page.goto('/');
          await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
          await dragToClock(page);
          await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-clawd-placement', 'clock-perch');

          await expect.poll(async () => Math.abs((await measure(page)).visibleDelta)).toBeLessThan(20);
          await expect.poll(async () => (await measure(page)).horizontalDelta).toBeLessThan(2);
          const geometry = await measure(page);
          expect(geometry.horizontalDelta).toBeLessThan(2);
          expect(geometry.dpr).toBe(config.dpr);
          expect(consoleErrors).toEqual([]);
          expect(pageErrors).toEqual([]);
          expect(await page.evaluate(() => (window as typeof window & { __perchUnhandled: string[] }).__perchUnhandled)).toEqual([]);
        });
      }
    }
  });
}
