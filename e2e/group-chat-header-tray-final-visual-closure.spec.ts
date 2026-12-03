import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import { decodePng } from './helpers/png';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Group Chat Header Drop-down — Phase 1 · Final Visual Closure.
 *
 * Closes the tray's material contract over the frozen Phase 1 behaviour: the
 * surface must read as pearl glass (light) / dark glass (dark) with the message
 * text behind it illegible. Behaviour (open/close/dismissal/geometry) stays
 * owned by `group-chat-header-tray-phase1.spec.ts`; this spec adds the
 * readability proof, the ellipsis contract and the dark/light matrix evidence.
 *
 * No group-chat functionality is added: the content contract remains the four
 * quick items + preview rail only.
 *
 * Acceptance A–E.
 */

type Kind = 'user' | 'ai';

const MEMBER_NAMES = ['星河', 'AHRI', 'Owl', '阿澈', 'Nova', '小滿', 'Kaede', '凛', 'Milo'];
const LONG_TITLE = '潮汐議事廳與星海研究小組聯合例行會議室';
const SHORT_TITLE = '潮汐廳';
const EVIDENCE = 'docs/reports/evidence/group-chat-header-tray-final-visual-closure';

const TRIGGER = '[data-testid="group-quick-settings-trigger"]';
const TRAY = '[data-testid="group-quick-tray"]';
const EDIT_CTA = '[data-testid="group-quick-settings-edit"]';

function identity(id: string, kind: Kind, displayName: string) {
  const now = Date.now();
  return {
    id, kind, displayName,
    avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '',
    mentionAliases: [id], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now,
  };
}

/** 24 messages, so real text sits behind the tray at every viewport. */
function messages(now: number) {
  return Array.from({ length: 24 }, (_, index) => {
    const isSelf = index % 2 === 0;
    const who = isSelf ? 'self' : `m${(index % 9) + 1}`;
    return {
      id: `tray-${index + 1}`, type: 'text', sender: isSelf ? 'me' : 'assistant', senderParticipantId: who,
      senderSnapshot: { identityId: who, displayName: isSelf ? '我' : MEMBER_NAMES[index % 9], fallbackSeed: who, kind: isSelf ? 'user' : 'ai' },
      content: `第 ${index + 1} 則訊息：潮汐表已經更新，請確認今晚的觀測排程與月相紀錄。`,
      time: new Date(now - (24 - index) * 60000).toISOString(), status: 'read',
    };
  });
}

async function seed(page: Page, theme: 'light' | 'dark', title = LONG_TITLE) {
  const now = Date.now();
  const memberIds = ['self', ...MEMBER_NAMES.map((_, index) => `m${index + 1}`)];
  const group = {
    id: 'tray-group', kind: 'group', type: 'group', title, customTitle: title,
    messages: messages(now), createdAt: now, updatedAt: now, lastMessageAt: now,
    participantIds: memberIds,
    participants: memberIds.map((memberId) => ({ id: memberId, name: memberId, avatarInitial: 'M', avatarColor: 'char', controlMode: memberId === 'self' ? 'user' : 'auto', isSelf: memberId === 'self' })),
    groupParticipants: memberIds.map((identityId, order) => ({ identityId, order, joinedAt: now, role: identityId === 'self' ? 'admin' : 'member', replyPolicy: 'mention' })),
    currentSpeakerParticipantId: 'self', replyPolicy: 'mention', muted: false, savedToContacts: true,
  };
  const direct = { id: 'tray-direct', kind: 'direct', type: 'direct', title: 'LUNARIS', messages: [], createdAt: now, updatedAt: now, participantIds: ['self', 'lunaris'] };

  await page.addInitScript(({ seededTheme, identities, conversations }) => {
    localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities }, version: 0 }));
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      theme: seededTheme,
      auth: { authEnabled: true, username: '測試', passwordHash: 'test', isUnlocked: false },
      profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
      conversations, activeConversationId: 'tray-group', messages: [], userName: '測試',
    }, version: 0 }));
    localStorage.setItem('lunartide_update_notes_v1', '[]');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, {
    seededTheme: theme,
    identities: [identity('self', 'user', '我'), identity('lunaris', 'ai', 'LUNARIS'), ...MEMBER_NAMES.map((name, index) => identity(`m${index + 1}`, 'ai' as const, name))],
    conversations: [direct, group],
  });
}

function monitor(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message: ConsoleMessage) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

async function openGroup(page: Page) {
  await page.route('**://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', (route) => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
  await page.goto('/chat/tray-group');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  const close = page.locator('[aria-label="關閉更新公告"]');
  if (await close.count()) await close.click();
  await expect(page.locator('.cw-pill-header')).toBeVisible();
}

/** Waits until the slide-down (or slide-up) has settled at a stable height. */
async function settleTray(page: Page, open: boolean) {
  const tray = page.locator(TRAY);
  let previous = -1;
  await expect.poll(async () => {
    const height = Math.round((await tray.boundingBox())?.height ?? 0);
    const opacity = await tray.evaluate((element) => getComputedStyle(element).opacity);
    const stable = open
      ? height > 120 && height === previous && opacity === '1'
      : height < 5 && height === previous;
    previous = height;
    return stable;
  }, { timeout: 5_000, intervals: [60, 80, 100, 140] }).toBe(true);
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
  return tray;
}

async function openTray(page: Page) {
  await page.locator(TRIGGER).click();
  await expect(page.locator(TRAY)).toHaveClass(/is-open/);
  return settleTray(page, true);
}

async function closeTray(page: Page) {
  await page.locator(TRIGGER).click();
  await expect(page.locator(TRAY)).not.toHaveClass(/is-open/);
  return settleTray(page, false);
}

// ── pixel analysis ──────────────────────────────────────────────────────────

type Rect = { x: number; y: number; width: number; height: number };

const linear = (channel: number) => {
  const value = channel / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};
const luminance = (r: number, g: number, b: number) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const contrastRatio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/**
 * Resolved CSS colours arrive either as `rgb()/rgba()` (0-255) or as the modern
 * `color(srgb …)` form that `color-mix()` computes to (0-1 channels) — both are
 * normalised to 0-255 here.
 */
function parseColor(color: string): { rgb: [number, number, number]; alpha: number } {
  const srgb = color.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/i);
  if (srgb) {
    return { rgb: [Number(srgb[1]) * 255, Number(srgb[2]) * 255, Number(srgb[3]) * 255], alpha: srgb[4] ? Number(srgb[4]) : 1 };
  }
  const rgb = color.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,\s/]\s*([\d.]+))?\s*\)/i);
  if (rgb) {
    return { rgb: [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])], alpha: rgb[4] ? Number(rgb[4]) : 1 };
  }
  throw new Error(`unsupported colour: ${color}`);
}
const round = (rect: Rect): Rect => ({
  x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height),
});

/** Percentile amplitude + high-frequency edge energy of the sampled rects. */
function sampleRects(buffer: Buffer, origin: Rect, rects: Rect[]) {
  const png = decodePng(buffer);
  const { data, channels, width, height } = png;
  const values: number[] = [];
  const rows: number[][] = [];
  const channelsSum = [0, 0, 0];
  let count = 0;
  for (const rect of rects) {
    const left = Math.max(0, Math.round(rect.x - origin.x));
    const top = Math.max(0, Math.round(rect.y - origin.y));
    const right = Math.min(width, Math.round(rect.x - origin.x + rect.width));
    const bottom = Math.min(height, Math.round(rect.y - origin.y + rect.height));
    for (let y = top; y < bottom; y++) {
      const row: number[] = [];
      for (let x = left; x < right; x++) {
        const offset = (y * width + x) * channels;
        const value = luminance(data[offset], data[offset + 1], data[offset + 2]);
        row.push(value);
        values.push(value);
        channelsSum[0] += data[offset]; channelsSum[1] += data[offset + 1]; channelsSum[2] += data[offset + 2];
        count++;
      }
      rows.push(row);
    }
  }
  values.sort((a, b) => a - b);
  const pick = (q: number) => values[Math.min(values.length - 1, Math.max(0, Math.round(q * (values.length - 1))))];
  let edges = 0;
  let edgeCount = 0;
  for (const row of rows) {
    for (let index = 1; index < row.length; index++) { edges += Math.abs(row[index] - row[index - 1]); edgeCount++; }
  }
  return {
    p02: pick(0.02),
    p98: pick(0.98),
    min: values[0],
    max: values[values.length - 1],
    mean: values.reduce((sum, value) => sum + value, 0) / values.length,
    edge: edges / Math.max(1, edgeCount),
    rgb: channelsSum.map((sum) => sum / Math.max(1, count)) as [number, number, number],
  };
}

async function trayGeometry(page: Page) {
  const box = (await page.locator(TRAY).boundingBox())!;
  return page.evaluate((trayBox) => {
    const tray = document.querySelector('[data-testid="group-quick-tray"]') as HTMLElement;
    const inner = tray.querySelector('.cw-quick-tray-inner') as HTMLElement;
    const cta = tray.querySelector('.cw-quick-tray-cta') as HTMLElement;
    const ctaRect = cta.getBoundingClientRect();
    const readColor = (element: HTMLElement | null) => element ? getComputedStyle(element).color : '';
    // Content-free strips of the tray: the inner padding above/below the content and
    // the grid gaps between the three content blocks. Sampling only these keeps the
    // ghost measurement free of the tray's own glyphs at any viewport.
    const rows = Array.from(inner.children).map((child) => child.getBoundingClientRect());
    const innerRect = inner.getBoundingClientRect();
    const bands: Array<{ x: number; y: number; width: number; height: number }> = [];
    let cursor = innerRect.top;
    for (const row of [...rows, null]) {
      const bottom = row ? row.top : innerRect.bottom;
      if (bottom - cursor >= 4) bands.push({ x: innerRect.left, y: cursor, width: innerRect.width, height: bottom - cursor });
      if (row) cursor = row.bottom;
    }
    return {
      box: trayBox,
      contentBands: bands,
      paddingBottom: parseFloat(getComputedStyle(inner).paddingBottom),
      paddingTop: parseFloat(getComputedStyle(inner).paddingTop),
      cta: { x: ctaRect.x, y: ctaRect.y, width: ctaRect.width, height: ctaRect.height },
      ink: {
        label: readColor(tray.querySelector('.cw-quick-tray-metric dt')),
        value: readColor(tray.querySelector('.cw-quick-tray-metric dd')),
        cta: readColor(cta),
      },
      surface: getComputedStyle(tray).backgroundColor,
      backdrop: getComputedStyle(tray).backdropFilter || getComputedStyle(tray).webkitBackdropFilter,
      edge: getComputedStyle(tray).borderTopColor,
      shadow: getComputedStyle(tray).boxShadow,
    };
  }, box);
}

type TrayGeometry = Awaited<ReturnType<typeof trayGeometry>>;

/**
 * Ghost measurement in the tray's bottom inner padding — a content-free strip that
 * sits directly over the live message list. The sampled 24px windows are chosen by
 * the *closed* reference (only windows that provably cover message contrast), so
 * the measurement can never be vacuous.
 *
 * Invariants (engine independent):
 *   content.cr ≥ 3     — the sampled strips really carry message text
 *   ghost.cr ≤ 1.10    — 2.7× below the 3:1 contrast floor at which text becomes
 *                        distinguishable, so nothing is readable behind the tray
 *   retention ≤ 10%    — at most a tenth of the underlying glyph edge structure
 *                        survives (the reported-legible baseline transmitted 40%)
 *
 * Note: the Playwright WebKit build renders no backdrop-filter at all (verified:
 * a plain element with blur(24px) paints identically to no filter), so on that
 * engine the fill alone carries the contract. That is exactly why the fill, not
 * the blur, is the guarantee.
 */
async function measureGhost(page: Page, geometry: TrayGeometry) {
  const { box, contentBands } = geometry;
  // The tray's rounded corners (22px) are excluded horizontally.
  const safe = { left: box.x + 22, right: box.x + box.width - 22 };
  const windows: Array<{ rect: Rect; cr: number }> = [];
  for (const band of contentBands) {
    const height = Math.max(4, Math.min(band.height, 10));
    for (let offset = 0; offset + 24 <= safe.right - safe.left; offset += 24) {
      windows.push({ rect: { x: safe.left + offset, y: band.y, width: 24, height }, cr: 0 });
    }
  }
  expect(windows.length, 'the tray must expose content-free bands to sample').toBeGreaterThan(0);

  const clip = round({
    x: safe.left,
    y: Math.min(...windows.map((window) => window.rect.y)),
    width: safe.right - safe.left,
    height: Math.max(...windows.map((window) => window.rect.y + window.rect.height)) - Math.min(...windows.map((window) => window.rect.y)),
  });

  const openShot = await page.screenshot({ clip });
  await closeTray(page);
  const closedShot = await page.screenshot({ clip });

  for (const window of windows) {
    const stats = sampleRects(closedShot, clip, [window.rect]);
    window.cr = contrastRatio(stats.p02, stats.p98);
  }
  const chosen = windows.filter((window) => window.cr >= 3).sort((a, b) => b.cr - a.cr).slice(0, 4);
  expect(
    chosen.length,
    `the sampled strips must cover real message text (best window CR: ${Math.max(...windows.map((window) => window.cr)).toFixed(2)})`,
  ).toBeGreaterThan(0);

  const rects = chosen.map((window) => window.rect);
  const content = sampleRects(closedShot, clip, rects);
  const ghost = sampleRects(openShot, clip, rects);

  await openTray(page);
  return {
    contentBands,
    sampledWindows: chosen.map((window) => ({ ...window.rect, closedCr: Number(window.cr.toFixed(3)) })),
    contentCr: contrastRatio(content.p02, content.p98),
    ghostCr: contrastRatio(ghost.p02, ghost.p98),
    edgeRetention: ghost.edge / Math.max(1e-6, content.edge),
    content,
    ghost,
  };
}

/**
 * The tray material read back from pixels: local surface luminance, the ink
 * contrast measured against each ink's own background, and the seam check
 * (an edge row compared with the row just inside it, not with the far side of
 * the tray).
 */
async function measureMaterial(page: Page, geometry: TrayGeometry) {
  const { box, paddingBottom, cta, ink } = geometry;
  const surface: Rect = {
    x: box.x + 24,
    y: box.y + box.height - 1 - paddingBottom + 2,
    width: box.width - 48,
    height: Math.max(4, paddingBottom - 4),
  };
  const ctaSurface: Rect = { x: cta.x + 3, y: cta.y + cta.height / 2 - 2, width: 6, height: 4 };
  const topEdge: Rect = { x: box.x + 24, y: box.y + 1, width: box.width - 48, height: 2 };
  const topInner: Rect = { x: box.x + 24, y: box.y + 8, width: box.width - 48, height: 4 };
  const bottomEdge: Rect = { x: box.x + 24, y: box.y + box.height - 4, width: box.width - 48, height: 2 };
  const bottomInner: Rect = { x: box.x + 24, y: box.y + box.height - 12, width: box.width - 48, height: 4 };

  const clip = round({ x: box.x, y: box.y, width: box.width, height: box.height });
  const shot = await page.screenshot({ clip });
  const surfaceStats = sampleRects(shot, clip, [surface]);
  const ctaStats = sampleRects(shot, clip, [ctaSurface]);
  const inkLum = (color: string) => {
    const { rgb } = parseColor(color);
    return luminance(rgb[0], rgb[1], rgb[2]);
  };
  const parseAlpha = (color: string) => parseColor(color).alpha;
  return {
    surface: surfaceStats,
    ctaSurface: ctaStats,
    surfaceValue: Number((parseAlpha(geometry.surface) * 100).toFixed(1)),
    ink,
    labelLum: Number(inkLum(ink.label).toFixed(4)),
    ctaLum: Number(inkLum(ink.cta).toFixed(4)),
    warmth: Number((surfaceStats.rgb[0] - surfaceStats.rgb[2]).toFixed(1)),
    labelCr: contrastRatio(surfaceStats.mean, inkLum(ink.label)),
    valueCr: contrastRatio(surfaceStats.mean, inkLum(ink.value)),
    ctaCr: contrastRatio(ctaStats.mean, inkLum(ink.cta)),
    edgeDelta: {
      top: Number((sampleRects(shot, clip, [topEdge]).mean - sampleRects(shot, clip, [topInner]).mean).toFixed(4)),
      bottom: Number((sampleRects(shot, clip, [bottomEdge]).mean - sampleRects(shot, clip, [bottomInner]).mean).toFixed(4)),
    },
    backdrop: geometry.backdrop,
    edge: geometry.edge,
    shadow: geometry.shadow,
  };
}

function writeEvidence(name: string, payload: unknown) {
  fs.mkdirSync(EVIDENCE, { recursive: true });
  const target = name.replace(/\.json$/, '') + `.${test.info().project.name}.json`;
  fs.writeFileSync(path.join(EVIDENCE, target), JSON.stringify(payload, null, 2));
}

// ── acceptance ──────────────────────────────────────────────────────────────

test.describe('Group Chat Header Drop-down Phase 1 — final visual closure', () => {
  test('A. light: the message text behind the tray is not readable', async ({ page }) => {
    const runtime = monitor(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, 'light');
    await openGroup(page);
    await openTray(page);
    const geometry = await trayGeometry(page);
    const ghost = await measureGhost(page, geometry);

    writeEvidence('ghost-light-390.json', ghost);
    expect(ghost.contentCr, 'sample must cover real message contrast').toBeGreaterThanOrEqual(3);
    expect(ghost.ghostCr, 'ghost contrast behind the tray').toBeLessThanOrEqual(1.1);
    expect(ghost.edgeRetention, 'glyph-edge retention').toBeLessThanOrEqual(0.1);

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('A + 5. dark: the text behind the tray is unreadable and the edges carry no bright seam', async ({ page }) => {
    const runtime = monitor(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, 'dark');
    await openGroup(page);
    await openTray(page);
    const geometry = await trayGeometry(page);
    const material = await measureMaterial(page, geometry);
    const ghost = await measureGhost(page, geometry);

    writeEvidence('ghost-dark-390.json', ghost);
    expect(ghost.contentCr, 'sample must cover real message contrast').toBeGreaterThanOrEqual(3);
    expect(ghost.ghostCr, 'ghost contrast behind the tray').toBeLessThanOrEqual(1.1);
    expect(ghost.edgeRetention, 'glyph-edge retention').toBeLessThanOrEqual(0.1);

    // Dark glass: dark surface, no bright line along either edge.
    expect(material.surface.mean).toBeLessThanOrEqual(0.06);
    expect(material.edgeDelta.top).toBeLessThanOrEqual(0.02);
    expect(material.edgeDelta.bottom).toBeLessThanOrEqual(0.02);
    expect(material.warmth).toBeLessThan(0);

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('B. tray text stays AA-readable in both themes', async ({ page }) => {
    const runtime = monitor(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const measured: Record<string, unknown> = {};

    for (const theme of ['light', 'dark'] as const) {
      await seed(page, theme);
      await openGroup(page);
      await openTray(page);
      const material = await measureMaterial(page, await trayGeometry(page));
      measured[theme] = material;
      writeEvidence('ink-contrast.json', measured);

      expect(material.labelCr, `${theme} metric label contrast`).toBeGreaterThanOrEqual(4.5);
      expect(material.valueCr, `${theme} metric value contrast`).toBeGreaterThanOrEqual(4.5);
      expect(material.ctaCr, `${theme} CTA contrast`).toBeGreaterThanOrEqual(4.5);
      // Glass is kept: translucent (never a fully opaque slab) with a real blur.
      expect(material.backdrop).toContain('blur');
      expect(material.surfaceValue).toBeGreaterThanOrEqual(95);
      expect(material.surfaceValue).toBeLessThan(100);

      if (theme === 'light') {
        // Pearl glass, not a neutral gray block: warm tint, high luminance.
        expect(material.warmth).toBeGreaterThanOrEqual(4);
        expect(material.surface.mean).toBeGreaterThanOrEqual(0.85);
      }
      await closeTray(page);
    }
    writeEvidence('ink-contrast.json', measured);

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('5. matrix: 390 / 430 / 1440 × light / dark', async ({ page }) => {
    test.setTimeout(240_000);
    const runtime = monitor(page);

    for (const theme of ['light', 'dark'] as const) {
      for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
        await page.setViewportSize(viewport);
        await seed(page, theme);
        await openGroup(page);
        await openTray(page);
        const geometry = await trayGeometry(page);
        const material = await measureMaterial(page, geometry);
        const ghost = await measureGhost(page, geometry);
        writeEvidence(`matrix-${theme}-${viewport.width}.json`, { viewport, material, ghost });

        // Contained in the viewport, no horizontal overflow.
        const box = geometry.box;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

        expect(ghost.contentCr, `${theme} ${viewport.width}: sample covers message contrast`).toBeGreaterThanOrEqual(3);
        expect(ghost.ghostCr, `${theme} ${viewport.width}: ghost contrast`).toBeLessThanOrEqual(1.1);
        expect(ghost.edgeRetention, `${theme} ${viewport.width}: glyph-edge retention`).toBeLessThanOrEqual(0.1);
        expect(material.labelCr, `${theme} ${viewport.width}: label contrast`).toBeGreaterThanOrEqual(4.5);
        expect(material.valueCr, `${theme} ${viewport.width}: value contrast`).toBeGreaterThanOrEqual(4.5);
        expect(material.ctaCr, `${theme} ${viewport.width}: CTA contrast`).toBeGreaterThanOrEqual(4.5);
        if (theme === 'dark') {
          // "No white seam": neither edge of the dark glass is brighter than its interior.
          expect(material.surface.mean, `${theme} ${viewport.width}: dark surface`).toBeLessThanOrEqual(0.06);
          expect(material.edgeDelta.top, `${theme} ${viewport.width}: top edge seam`).toBeLessThanOrEqual(0.03);
          expect(material.edgeDelta.bottom, `${theme} ${viewport.width}: bottom edge seam`).toBeLessThanOrEqual(0.03);
        } else {
          // "No muddy gray block": pearl warmth instead of a neutral fill.
          expect(material.warmth, `${theme} ${viewport.width}: pearl warmth`).toBeGreaterThanOrEqual(4);
        }

        await page.screenshot({ path: `${EVIDENCE}/tray-${viewport.width}-${theme}-${test.info().project.name}.png` });
        await closeTray(page);
      }
    }
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('C. a long group name ellipsizes without touching the controls or shifting layout', async ({ page }) => {
    const runtime = monitor(page);
    await page.setViewportSize({ width: 390, height: 844 });

    const geometry = () => page.evaluate(() => {
      const header = document.querySelector('.cw-pill-header') as HTMLElement;
      const title = document.querySelector('.cw-conversation-title-button') as HTMLElement;
      const small = document.querySelector('.cw-pill-title-copy > small') as HTMLElement;
      const trigger = document.querySelector('[data-testid="group-quick-settings-trigger"]') as HTMLElement;
      const more = document.querySelector('[aria-label="更多對話操作"]') as HTMLElement;
      const style = getComputedStyle(title);
      const box = (element: HTMLElement) => {
        const rect = element.getBoundingClientRect();
        return { x: rect.x, right: rect.right, y: rect.y, bottom: rect.bottom, width: rect.width, height: rect.height };
      };
      return {
        header: box(header),
        title: {
          ...box(title), text: title.textContent, aria: title.getAttribute('aria-label'),
          scrollWidth: title.scrollWidth, clientWidth: title.clientWidth,
          whiteSpace: style.whiteSpace, textOverflow: style.textOverflow, overflow: style.overflow, fontSize: style.fontSize,
        },
        small: { ...box(small), text: small.textContent, scrollWidth: small.scrollWidth, maxWidth: getComputedStyle(small).maxWidth },
        trigger: box(trigger),
        more: box(more),
      };
    });

    const measured: Record<string, unknown> = {};
    for (const width of [390, 430]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 932 });
      await seed(page, 'light', SHORT_TITLE);
      await openGroup(page);
      const short = await geometry();
      if (width === 390) await page.screenshot({ path: `${EVIDENCE}/header-short-title-390-${test.info().project.name}.png` });

      await seed(page, 'light', LONG_TITLE);
      await openGroup(page);
      const long = await geometry();
      if (width === 390) await page.screenshot({ path: `${EVIDENCE}/header-long-title-390-${test.info().project.name}.png` });

      // Single line, ellipsized, full name preserved in the accessible name.
      expect(long.title.whiteSpace, `${width}: nowrap`).toBe('nowrap');
      expect(long.title.textOverflow, `${width}: ellipsis`).toBe('ellipsis');
      expect(long.title.overflow, `${width}: clipped`).toBe('hidden');
      expect(long.title.scrollWidth, `${width}: ellipsis active`).toBeGreaterThan(long.title.clientWidth);
      expect(long.title.height, `${width}: single line`).toBeLessThanOrEqual(parseFloat(long.title.fontSize) * 1.6);
      expect(long.title.aria, `${width}: accessible name carries the full group name`).toContain(LONG_TITLE);

      // No overlap with the settings / overflow controls.
      expect(long.title.right, `${width}: title vs settings trigger`).toBeLessThanOrEqual(long.trigger.x);
      expect(long.trigger.right, `${width}: settings trigger vs overflow`).toBeLessThanOrEqual(long.more.x);
      expect(long.title.right, `${width}: title inside the header`).toBeLessThanOrEqual(long.header.right - 8);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

      // Layout-neutral: the header box does not move when the name grows.
      expect(long.header.height, `${width}: header height`).toBeCloseTo(short.header.height, 0);
      expect(long.header.y, `${width}: header top`).toBeCloseTo(short.header.y, 0);

      // The participant preview keeps its own budget instead of being compressed.
      expect(long.small.maxWidth, `${width}: preview budget`).toBe(short.small.maxWidth);
      expect(long.small.width, `${width}: preview width`).toBeCloseTo(short.small.width, 0);
      expect(long.small.text, `${width}: preview content`).toContain('10 位成員');

      measured[width] = { short, long };
    }
    writeEvidence('header-title-geometry.json', measured);

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('D. opening the tray leaves route, scroll, composer and message geometry untouched', async ({ page }) => {
    const runtime = monitor(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, 'light');
    await openGroup(page);

    const settleScroll = async () => {
      let previous = -1;
      await expect.poll(async () => {
        const current = await page.evaluate(() => Math.round((document.querySelector('.message-list') as HTMLElement).scrollTop));
        const stable = current === previous;
        previous = current;
        return stable;
      }, { timeout: 5_000, intervals: [80, 80, 120] }).toBe(true);
    };
    await settleScroll();
    await page.evaluate(() => { (document.querySelector('.message-list') as HTMLElement).scrollTop = 120; });
    await settleScroll();

    const snapshot = () => page.evaluate(() => {
      const read = (selector: string) => {
        const element = document.querySelector(selector);
        if (!element) return null;
        const rect = element.getBoundingClientRect();
        return { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) };
      };
      return {
        url: location.pathname,
        list: read('.message-list'),
        canvas: read('.cw-message-canvas'),
        composer: read('.chat-composer-shell'),
        firstChunk: read('.message-chunk'),
        scrollTop: Math.round((document.querySelector('.message-list') as HTMLElement).scrollTop),
        scrollHeight: document.documentElement.scrollHeight,
      };
    });

    const before = await snapshot();
    await openTray(page);
    const opened = await snapshot();
    await closeTray(page);
    const closed = await snapshot();

    expect(opened).toEqual(before);
    expect(closed).toEqual(before);

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('E. toggle, outside click and Escape dismiss; clicks inside the tray do not', async ({ page }) => {
    const runtime = monitor(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, 'light');
    await openGroup(page);
    const tray = page.locator(TRAY);

    // Toggle.
    await openTray(page);
    await page.locator(TRIGGER).click();
    await expect(tray).not.toHaveClass(/is-open/);
    await expect(page.locator(TRIGGER)).toHaveAttribute('aria-expanded', 'false');
    await settleTray(page, false);

    // A click inside the tray keeps it open.
    await openTray(page);
    await tray.locator('.cw-quick-tray-rail').click({ position: { x: 6, y: 6 } });
    await expect(tray).toHaveClass(/is-open/);
    await tray.locator('.cw-quick-tray-metric').first().click();
    await expect(tray).toHaveClass(/is-open/);

    // Outside click.
    await page.mouse.click(20, 760);
    await expect(tray).not.toHaveClass(/is-open/);
    await settleTray(page, false);

    // Escape returns focus to the opener.
    await openTray(page);
    await page.keyboard.press('Escape');
    await expect(tray).not.toHaveClass(/is-open/);
    await expect(page.locator(TRIGGER)).toBeFocused();

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('4. the tray content stays frozen to the Phase 1 contract', async ({ page }) => {
    const runtime = monitor(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, 'light');
    await openGroup(page);
    const tray = await openTray(page);

    await expect(tray.locator('.cw-quick-tray-metric')).toHaveCount(3);
    await expect(tray.locator(EDIT_CTA)).toBeVisible();
    await expect(tray.locator('.cw-quick-tray-rail > .identity-avatar')).toHaveCount(6);
    for (const forbidden of ['.gc-avatar-crop-controls', '.gc-members-stats', 'textarea', 'input[type="range"]', 'input[type="text"]']) {
      await expect(tray.locator(forbidden)).toHaveCount(0);
    }
    for (const copy of ['群公告', '角色關係', '成員管理', '專案']) {
      await expect(tray).not.toContainText(copy);
    }
    // Editing still routes to the canonical Group Settings surface.
    await tray.locator(EDIT_CTA).click();
    await expect(page.locator('.mc-group-drawer')).toBeVisible();

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });
});
