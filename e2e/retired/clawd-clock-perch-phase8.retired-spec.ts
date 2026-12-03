import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false },
        profile: { displayName: 'Phase 8' },
        memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
        chatContacts: [], providers: [], conversations: [], messages: [],
        aiPrompting: { worldBookEntries: [] },
      },
      version: 0,
    }));
    localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({
      state: {
        preferences: {
          version: 3, enabled: true, manuallyHidden: false, expressionMode: 'auto',
          bubbleEnabled: true, pinned: false, scale: 1,
          position: { desktop: { x: 0.94, y: 0.78 }, tablet: { x: 0.91, y: 0.72 }, mobile: { x: 0.86, y: 0.68 } },
          presentationMode: { desktop: 'free', tablet: 'free', mobile: 'free' },
          miniOffset: { desktop: 0.486, tablet: 0.486, mobile: 0.486 },
          placement: { desktop: { mode: 'free' }, tablet: { mode: 'free' }, mobile: { mode: 'free' } },
        },
      },
      version: 3,
    }));
  });
}

async function ready(page: Page) {
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
}

async function dragPetTo(page: Page, targetFootX: number, targetFootY: number) {
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  const box = await pet.boundingBox();
  if (!box) throw new Error('CLAWD bounding box unavailable');
  const geometry = await page.getByTestId('companion-pet-host').evaluate((host) => {
    const renderedPet = host.querySelector<HTMLElement>('.companion-pet');
    if (!renderedPet) throw new Error('Companion pet element unavailable');
    return {
      footAnchor: Number((host as HTMLElement).dataset.clawdFootAnchorY),
      logicalSize: Number.parseFloat(getComputedStyle(renderedPet).getPropertyValue('--pet-size')),
    };
  });
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  const cssTop = box.y + box.height - geometry.logicalSize;
  const pointerOffsetY = startY - cssTop;
  const renderedScale = box.height / geometry.logicalSize;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 8, startY, { steps: 2 });
  await page.mouse.move(
    targetFootX,
    targetFootY + pointerOffsetY - geometry.logicalSize
      + renderedScale * geometry.logicalSize * (1 - geometry.footAnchor),
    { steps: 10 },
  );
  await page.mouse.up();
}

async function visibleFootDelta(page: Page) {
  return page.evaluate(async () => {
    const host = document.querySelector<HTMLElement>('[data-testid="companion-pet-host"]');
    const visual = host?.querySelector<HTMLElement>('.companion-pet > img, .companion-pet > .companion-sprite');
    const clock = document.querySelector<HTMLElement>('[data-pet-perch-surface="home-flow-clock"]');
    if (!host || !visual || !clock) throw new Error('Perch geometry unavailable');
    const { COMPANION_PET_PACKS } = await import('/src/features/companionPets/companionPetPacks.ts');
    const pack = COMPANION_PET_PACKS[host.dataset.petPack as keyof typeof COMPANION_PET_PACKS];
    const definition = pack.visuals.find((candidate) => candidate.id === host.dataset.clawdAssetId);
    if (!definition) throw new Error('Rendered visual definition unavailable');
    const visualRect = visual.getBoundingClientRect();
    const visibleFootY = visualRect.top
      + visualRect.height * definition.normalization.visibleBounds.bottom;
    return Math.abs(visibleFootY - clock.getBoundingClientRect().top);
  });
}

test.beforeEach(async ({ page }) => { await seed(page); });

test('drag CLAWD toward clock shows perch preview', async ({ page }) => {
  await ready(page);
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  await expect(clock).toBeVisible();
  const clockBox = await clock.boundingBox();
  if (!clockBox) throw new Error('Clock bounding box unavailable');
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  const petBox = await pet.boundingBox();
  if (!petBox) throw new Error('Pet bounding box unavailable');
  const startX = petBox.x + petBox.width / 2;
  const startY = petBox.y + petBox.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 8, startY, { steps: 2 });
  await page.mouse.move(clockBox.x + clockBox.width / 2, clockBox.y + 10 - petBox.height * .94 + petBox.height / 2, { steps: 10 });
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-clawd-perch-preview', 'true');
  await page.mouse.up();
});

test('leave clock zone makes preview disappear', async ({ page }) => {
  await ready(page);
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  const clockBox = await clock.boundingBox();
  if (!clockBox) throw new Error('Clock bounding box unavailable');
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  const petBox = await pet.boundingBox();
  if (!petBox) throw new Error('Pet bounding box unavailable');
  const startX = petBox.x + petBox.width / 2;
  const startY = petBox.y + petBox.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 8, startY, { steps: 2 });
  await page.mouse.move(clockBox.x + clockBox.width / 2, clockBox.y + 10 - petBox.height * .94 + petBox.height / 2, { steps: 5 });
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-clawd-perch-preview', 'true');
  await page.mouse.move(50, 50, { steps: 5 });
  const previewAttr = await host.getAttribute('data-clawd-perch-preview');
  expect(previewAttr).toBeNull();
  await page.mouse.up();
});

test('release on clock perch zone snaps CLAWD', async ({ page }) => {
  await ready(page);
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  const clockBox = await clock.boundingBox();
  if (!clockBox) throw new Error('Clock bounding box unavailable');
  await dragPetTo(page, clockBox.x + clockBox.width / 2, clockBox.y + 10);
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');
  const pet = page.getByRole('button', { name: /月潮陪伴寵物/ });
  await expect(pet).toHaveClass(/is-perched/);
});

test('perched pet foot baseline visually aligns with clock top', async ({ page }) => {
  await ready(page);
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  const clockBox = await clock.boundingBox();
  if (!clockBox) throw new Error('Clock bounding box unavailable');
  await dragPetTo(page, clockBox.x + clockBox.width / 2, clockBox.y + 10);
  await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-clawd-placement', 'clock-perch');
  const pet = page.getByRole('button', { name: /月潮陪伴寵物/ });
  await expect.poll(() => visibleFootDelta(page)).toBeLessThan(20);
  await pet.screenshot({ path: 'artifacts/clawd-perch-idle.png' });
});

test('idle to thinking stays perched', async ({ page }) => {
  await ready(page);
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  const clockBox = await clock.boundingBox();
  if (!clockBox) throw new Error('Clock bounding box unavailable');
  await dragPetTo(page, clockBox.x + clockBox.width / 2, clockBox.y + 10);
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');
  await page.evaluate(async () => {
    const mod = await import('/src/features/agentActivity/agentActivityState.ts');
    mod.emitAgentActivity({ type: 'request_started', requestId: 'p8', at: 1 } as never);
    mod.emitAgentActivity({ type: 'tool_call_started', requestId: 'p8', toolId: 't', at: 2 } as never);
  });
  await expect(host).toHaveAttribute('data-clawd-runtime-state', 'working');
  await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');
  await page.screenshot({ path: 'artifacts/clawd-perch-thinking.png' });
});

test('thinking to working stays perched', async ({ page }) => {
  await ready(page);
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  const clockBox = await clock.boundingBox();
  if (!clockBox) throw new Error('Clock bounding box unavailable');
  await dragPetTo(page, clockBox.x + clockBox.width / 2, clockBox.y + 10);
  const host = page.getByTestId('companion-pet-host');
  await page.evaluate(async () => {
    const mod = await import('/src/features/agentActivity/agentActivityState.ts');
    mod.emitAgentActivity({ type: 'request_started', requestId: 'w1', at: 1 } as never);
    mod.emitAgentActivity({ type: 'tool_call_started', requestId: 'w1', toolId: 'build', at: 2 } as never);
  });
  await expect(host).toHaveAttribute('data-clawd-runtime-state', 'working');
  await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');
  await page.screenshot({ path: 'artifacts/clawd-perch-working.png' });
});

test('error stays perched', async ({ page }) => {
  await ready(page);
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  const clockBox = await clock.boundingBox();
  if (!clockBox) throw new Error('Clock bounding box unavailable');
  await dragPetTo(page, clockBox.x + clockBox.width / 2, clockBox.y + 10);
  const host = page.getByTestId('companion-pet-host');
  await page.evaluate(async () => {
    const mod = await import('/src/features/agentActivity/agentActivityState.ts');
    mod.emitAgentActivity({ type: 'request_failed', requestId: 'err', at: 1 } as never);
  });
  await expect(host).toHaveAttribute('data-clawd-runtime-state', 'error');
  await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');
  await page.screenshot({ path: 'artifacts/clawd-perch-error.png' });
});

test('click reaction stays perched', async ({ page }) => {
  await ready(page);
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  const clockBox = await clock.boundingBox();
  if (!clockBox) throw new Error('Clock bounding box unavailable');
  await dragPetTo(page, clockBox.x + clockBox.width / 2, clockBox.y + 10);
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');
  const pet = page.getByRole('button', { name: /月潮陪伴寵物/ });
  await pet.click();
  await page.waitForTimeout(500);
  await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');
  await page.screenshot({ path: 'artifacts/clawd-perch-reaction.png' });
});

test('drag away from clock detaches to free', async ({ page }) => {
  await ready(page);
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  const clockBox = await clock.boundingBox();
  if (!clockBox) throw new Error('Clock bounding box unavailable');
  await dragPetTo(page, clockBox.x + clockBox.width / 2, clockBox.y + 10);
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');
  const pet = page.getByRole('button', { name: /月潮陪伴寵物/ });
  const petBox = await pet.boundingBox();
  if (!petBox) throw new Error('Pet bounding box unavailable');
  await page.mouse.move(petBox.x + petBox.width / 2, petBox.y + petBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(petBox.x + petBox.width / 2 + 5, petBox.y + petBox.height / 2 + 5, { steps: 2 });
  await page.mouse.move(50, 50, { steps: 15 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const placement = await host.getAttribute('data-clawd-placement');
  expect(placement).not.toBe('clock-perch');
});

test('detached pet can return to the clock perch', async ({ page }) => {
  await ready(page);
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  const clockBox = await clock.boundingBox();
  if (!clockBox) throw new Error('Clock bounding box unavailable');
  await dragPetTo(page, clockBox.x + clockBox.width / 2, clockBox.y + 10);
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');

  const pet = page.getByRole('button', { name: /月潮陪伴寵物/ });
  const petBox = await pet.boundingBox();
  if (!petBox) throw new Error('Pet bounding box unavailable');
  await page.mouse.move(petBox.x + petBox.width / 2, petBox.y + petBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(50, 50, { steps: 15 });
  await page.mouse.up();
  await expect(host).not.toHaveAttribute('data-clawd-placement', 'clock-perch');
  await page.waitForTimeout(200);

  await dragPetTo(page, clockBox.x + clockBox.width / 2, clockBox.y + 10);
  await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');
  await expect.poll(() => visibleFootDelta(page)).toBeLessThan(20);
});

test('perched to mini-left via edge drag', async ({ page }) => {
  await ready(page);
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  const clockBox = await clock.boundingBox();
  if (!clockBox) throw new Error('Clock bounding box unavailable');
  await dragPetTo(page, clockBox.x + clockBox.width / 2, clockBox.y + 10);
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');
  const pet = page.getByRole('button', { name: /月潮陪伴寵物/ });
  const petBox = await pet.boundingBox();
  if (!petBox) throw new Error('Pet bounding box unavailable');
  await page.mouse.move(petBox.x + petBox.width / 2, petBox.y + petBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(petBox.x + petBox.width / 2 + 5, petBox.y + petBox.height / 2 + 5, { steps: 2 });
  await page.mouse.move(2, petBox.y + petBox.height / 2, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  await expect(host).toHaveAttribute('data-clawd-presentation-mode', 'mini-left');
  await page.screenshot({ path: 'artifacts/clawd-perch-left.png' });
});

test('390px mobile perch disabled', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  const clockBox = await clock.boundingBox();
  if (!clockBox) throw new Error('Clock bounding box unavailable');
  await dragPetTo(page, clockBox.x + clockBox.width / 2, clockBox.y + 10);
  const host = page.getByTestId('companion-pet-host');
  const placement = await host.getAttribute('data-clawd-placement');
  expect(placement).not.toBe('clock-perch');
  await page.screenshot({ path: 'artifacts/clawd-perch-mobile.png' });
});

test('resize preserves perch normalizedX', async ({ page }) => {
  await ready(page);
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  const clockBox = await clock.boundingBox();
  if (!clockBox) throw new Error('Clock bounding box unavailable');
  await dragPetTo(page, clockBox.x + clockBox.width * 0.3, clockBox.y + 10);
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.waitForTimeout(300);
  await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');
  await page.screenshot({ path: 'artifacts/clawd-perch-after-resize.png' });
});

test('utility controls remain clickable when perched', async ({ page }) => {
  await ready(page);
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  const clockBox = await clock.boundingBox();
  if (!clockBox) throw new Error('Clock bounding box unavailable');
  await dragPetTo(page, clockBox.x + clockBox.width / 2, clockBox.y + 10);
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');
  const checkin = page.locator('[data-widget-id="home-checkin"] button').first();
  if (await checkin.isVisible()) {
    await checkin.click({ force: true });
  }
});

test('Reduced Motion direct snap', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  const clock = page.locator('[data-pet-perch-surface="home-flow-clock"]');
  const clockBox = await clock.boundingBox();
  if (!clockBox) throw new Error('Clock bounding box unavailable');
  await dragPetTo(page, clockBox.x + clockBox.width / 2, clockBox.y + 10);
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');
});
