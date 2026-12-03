import { describe, expect, it } from 'vitest';
import {
  MOONLIT_ROOM,
  MOONLIT_ROOM_ASPECT,
  MOONLIT_ROOM_RUNE,
  ROOM_HOTSPOTS,
  ROOM_MAX_ZOOM_FACTOR,
  ROOM_MIN_HIT_PX,
  clampRoomCamera,
  findRoomHotspot,
  focusHotspotCamera,
  focusRoomCamera,
  furnitureLinePool,
  hitRoomHotspot,
  panRoomCamera,
  pickRoomLine,
  pointInHotspot,
  roomBaseScale,
  roomDaySeed,
  roomFitScale,
  roomLinePool,
  roomMaxScale,
  roomMinScale,
  roomOpeningOverflowX,
  runeHitSize,
  runeVisualSize,
  stageEventToRoom,
  stagePointToRoom,
  zoomRoomCamera,
} from './moonlitRoom';

/** Stage that matches the loft aspect, as in Layout C on a 390-wide phone. */
const phone = { width: 358, height: 358 / MOONLIT_ROOM_ASPECT };
/** Same aspect, slightly wider handset. */
const phoneWide = { width: 398, height: 398 / MOONLIT_ROOM_ASPECT };
/** A tall leftover viewport: Layout C must letterbox, not height-fill. */
const tall = { width: 390, height: 520 };
const desktop = { width: 1180, height: 1180 / MOONLIT_ROOM_ASPECT };

describe('Moonlit Room camera (Layout C)', () => {
  it('fits the whole room without cropping on a wide stage', () => {
    const scale = roomFitScale(desktop);
    expect(scale).toBeCloseTo(Math.min(desktop.width / MOONLIT_ROOM.width, desktop.height / MOONLIT_ROOM.height), 6);
    expect(MOONLIT_ROOM.width * scale).toBeLessThanOrEqual(desktop.width + 1e-6);
    expect(MOONLIT_ROOM.height * scale).toBeLessThanOrEqual(desktop.height + 1e-6);
  });

  it('opens at full-fit on a loft-aspect stage, with no forced pan', () => {
    for (const viewport of [phone, phoneWide, desktop]) {
      const fit = roomFitScale(viewport);
      const base = roomBaseScale(viewport);
      expect(base).toBeCloseTo(fit, 10);
      expect(base).toBeCloseTo(roomMinScale(viewport), 10);
      expect(MOONLIT_ROOM.width * base).toBeCloseTo(viewport.width, 6);
      expect(MOONLIT_ROOM.height * base).toBeCloseTo(viewport.height, 6);
      expect(roomOpeningOverflowX(viewport)).toBeLessThanOrEqual(1e-6);
    }
  });

  it('letterboxes a tall mismatched stage instead of height-filling it', () => {
    const fit = roomFitScale(tall);
    const base = roomBaseScale(tall);
    expect(base).toBeCloseTo(fit, 10);
    expect(MOONLIT_ROOM.width * base).toBeCloseTo(tall.width, 6);
    expect(MOONLIT_ROOM.height * base).toBeLessThan(tall.height);
    expect(roomOpeningOverflowX(tall)).toBeLessThanOrEqual(1e-6);
  });

  it('centres a scene that is smaller than the stage and clamps a larger one', () => {
    const letterbox = { width: 390, height: 620 };
    const centred = clampRoomCamera({ scale: roomFitScale(letterbox), x: -999, y: 999 }, letterbox);
    expect(centred.x).toBeCloseTo((letterbox.width - MOONLIT_ROOM.width * centred.scale) / 2, 6);
    expect(centred.y).toBeCloseTo((letterbox.height - MOONLIT_ROOM.height * centred.scale) / 2, 6);

    // Opening on a matching stage: the scene fills both axes, so the camera sits at the origin.
    const open = clampRoomCamera({ scale: roomBaseScale(phone), x: 500, y: 500 }, phone);
    expect(open.x).toBeCloseTo(0, 6);
    expect(open.y).toBeCloseTo(0, 6);

    // Zoomed in, both axes clamp.
    const zoomed = clampRoomCamera({ scale: roomMaxScale(phone), x: 500, y: 500 }, phone);
    expect(zoomed.x).toBe(0);
    expect(zoomed.y).toBe(0);
  });

  it('opens with the whole room flush to the loft-aspect stage', () => {
    const camera = focusRoomCamera(phone);
    expect(camera.scale).toBeCloseTo(roomBaseScale(phone), 6);
    expect(camera.x).toBeCloseTo(0, 6);
    expect(camera.y).toBeCloseTo(0, 6);
    const runeX = camera.x + MOONLIT_ROOM_RUNE.x * MOONLIT_ROOM.width * camera.scale;
    const runeY = camera.y + MOONLIT_ROOM_RUNE.feetY * MOONLIT_ROOM.height * camera.scale;
    expect(runeX).toBeGreaterThan(0);
    expect(runeX).toBeLessThan(phone.width);
    expect(runeY).toBeGreaterThan(0);
    expect(runeY).toBeLessThan(phone.height);
  });

  it('pins the focal point while zooming and never leaves the zoom range', () => {
    const start = focusRoomCamera(phone);
    const focal = { x: 120, y: 80 };
    const zoomed = zoomRoomCamera(start, phone, start.scale * 1.4, focal);
    const before = { x: (focal.x - start.x) / start.scale, y: (focal.y - start.y) / start.scale };
    const after = { x: (focal.x - zoomed.x) / zoomed.scale, y: (focal.y - zoomed.y) / zoomed.scale };
    expect(after.x).toBeCloseTo(before.x, 4);
    expect(after.y).toBeCloseTo(before.y, 4);

    expect(zoomRoomCamera(start, phone, start.scale * 99).scale).toBeCloseTo(roomMaxScale(phone), 6);
    expect(roomMaxScale(phone) / roomBaseScale(phone)).toBeCloseTo(ROOM_MAX_ZOOM_FACTOR, 6);
    expect(zoomRoomCamera(start, phone, 0.0001).scale).toBeCloseTo(roomMinScale(phone), 6);
  });

  it('pans only after zooming in, and stops at the room edges', () => {
    const start = focusRoomCamera(phone);
    const atFit = panRoomCamera(start, phone, 40, 25);
    expect(atFit.x).toBeCloseTo(0, 6);
    expect(atFit.y).toBeCloseTo(0, 6);

    const zoomed = zoomRoomCamera(start, phone, start.scale * 1.5);
    const moved = panRoomCamera(zoomed, phone, 40, 25);
    expect(moved.x).toBeGreaterThan(zoomed.x);
    expect(moved.x).toBeLessThanOrEqual(0);
    const far = panRoomCamera(zoomed, phone, 9999, 9999);
    expect(far.x).toBe(0);
    expect(far.y).toBe(0);
  });
});

describe('Moonlit Room hotspot mapping', () => {
  it('keeps every hotspot inside the bitmap and leaves a gap between coffee and record', () => {
    expect(ROOM_HOTSPOTS.map((item) => item.id).sort()).toEqual(['coffee', 'record', 'sofa', 'stairs-up']);
    for (const hotspot of ROOM_HOTSPOTS) {
      expect(hotspot.x).toBeGreaterThanOrEqual(0);
      expect(hotspot.y).toBeGreaterThanOrEqual(0);
      expect(hotspot.x + hotspot.width).toBeLessThanOrEqual(1);
      expect(hotspot.y + hotspot.height).toBeLessThanOrEqual(1);
      expect(hotspot.width).toBeGreaterThan(0.05);
      expect(hotspot.height).toBeGreaterThan(0.05);
    }
    const coffee = findRoomHotspot('coffee')!;
    const record = findRoomHotspot('record')!;
    const verticalGap = coffee.y - (record.y + record.height);
    expect(verticalGap).toBeGreaterThanOrEqual(0);
  });

  it('hits the sofa, coffee machine and record player at their centres, and misses the rug', () => {
    const sofa = findRoomHotspot('sofa')!;
    const coffee = findRoomHotspot('coffee')!;
    const record = findRoomHotspot('record')!;
    expect(hitRoomHotspot(sofa.x + sofa.width / 2, sofa.y + sofa.height / 2)?.id).toBe('sofa');
    expect(hitRoomHotspot(coffee.x + coffee.width / 2, coffee.y + coffee.height / 2)?.id).toBe('coffee');
    expect(hitRoomHotspot(record.x + record.width / 2, record.y + record.height / 2)?.id).toBe('record');
    expect(hitRoomHotspot(0.5, 0.85)).toBeUndefined();
    expect(pointInHotspot(sofa, 0.01, 0.01)).toBe(false);
  });

  it('maps a stage point through the opening camera back to the same room coordinate', () => {
    const camera = focusRoomCamera(phone);
    const roomX = 0.22;
    const roomY = 0.55;
    const stageX = camera.x + roomX * MOONLIT_ROOM.width * camera.scale;
    const stageY = camera.y + roomY * MOONLIT_ROOM.height * camera.scale;
    const back = stagePointToRoom(camera, stageX, stageY);
    expect(back.x).toBeCloseTo(roomX, 6);
    expect(back.y).toBeCloseTo(roomY, 6);
    expect(hitRoomHotspot(back.x, back.y)).toBeUndefined();
  });

  it('eases the camera toward a hotspot without leaving the zoom range or the room', () => {
    const sofa = findRoomHotspot('sofa')!;
    const camera = focusHotspotCamera(phone, sofa);
    expect(camera.scale).toBeGreaterThan(roomMinScale(phone));
    expect(camera.scale).toBeLessThanOrEqual(roomMaxScale(phone) + 1e-6);
    const cx = camera.x + (sofa.x + sofa.width / 2) * MOONLIT_ROOM.width * camera.scale;
    const cy = camera.y + (sofa.y + sofa.height / 2) * MOONLIT_ROOM.height * camera.scale;
    expect(cx).toBeGreaterThan(0);
    expect(cx).toBeLessThan(phone.width);
    expect(cy).toBeGreaterThan(0);
    expect(cy).toBeLessThan(phone.height);
  });

  it('keeps the Rune tap target at least 44px even on a small fit scale', () => {
    const scale = roomBaseScale(phone);
    const visual = runeVisualSize(scale);
    const hit = runeHitSize(scale);
    expect(hit.width).toBeGreaterThanOrEqual(ROOM_MIN_HIT_PX);
    expect(hit.height).toBeGreaterThanOrEqual(ROOM_MIN_HIT_PX);
    expect(hit.width).toBeGreaterThanOrEqual(visual.width);
    expect(hit.height).toBeGreaterThanOrEqual(visual.height);
    // A very small stage still gets a 44px hit box.
    const tiny = runeHitSize(roomFitScale({ width: 160, height: 160 / MOONLIT_ROOM_ASPECT }));
    expect(tiny.width).toBe(ROOM_MIN_HIT_PX);
    expect(tiny.height).toBe(ROOM_MIN_HIT_PX);
  });
});

describe('Moonlit Room pointer mapping', () => {
  it('maps a tap by visual fraction so a parent scale-in cannot miss the cell', () => {
    const camera = focusRoomCamera(phone);
    const layout = { width: phone.width, height: phone.height };
    const scale = 0.88;
    const visual = {
      left: (layout.width * (1 - scale)) / 2,
      top: (layout.height * (1 - scale)) / 2,
      width: layout.width * scale,
      height: layout.height * scale,
    };
    const nx = 43.5 / 48;
    const ny = 12.5 / 33;
    const event = { clientX: visual.left + visual.width * nx, clientY: visual.top + visual.height * ny };
    const naive = stagePointToRoom(camera, event.clientX - visual.left, event.clientY - visual.top);
    expect(naive.x).toBeCloseTo(nx * scale, 5);
    const point = stageEventToRoom(camera, event, visual, layout);
    expect(point.x).toBeCloseTo(nx, 5);
    expect(point.y).toBeCloseTo(ny, 5);
  });
});

describe('Moonlit Room lines', () => {
  it('selects deterministically and never repeats the previous line', () => {
    const pool = ['a', 'b', 'c'];
    expect(pickRoomLine(pool, 4)).toBe('b');
    expect(pickRoomLine(pool, 4, 'b')).toBe('c');
    expect(pickRoomLine(pool, 4, 'a')).toBe('b');
    expect(pickRoomLine([], 3)).toBe('');
    expect(pickRoomLine(['only'], 3, 'only')).toBe('only');
  });

  it('keeps every pool short and maps actions to the right pool', () => {
    expect(roomLinePool('chat')).toHaveLength(3);
    expect(roomLinePool('chat')[0]).toContain('不想說');
    expect(roomLinePool('headpat')[0]).toContain('手放下來');
    expect(roomLinePool('room')).toHaveLength(1);
    expect(roomLinePool('room')[0]).toContain('整間房間都在這');
    const furniture = [...furnitureLinePool('sofa'), ...furnitureLinePool('coffee'), ...furnitureLinePool('record')];
    expect(furniture.length).toBe(6);
    for (const pool of [roomLinePool('chat'), roomLinePool('headpat'), roomLinePool('room'), furniture]) {
      for (const line of pool) {
        expect(line.length).toBeLessThanOrEqual(40);
        expect(line.endsWith('。') || line.endsWith('？') || line.endsWith('！')).toBe(true);
      }
    }
  });

  it('derives a stable day seed from the local date', () => {
    const morning = new Date(2026, 10, 15, 8, 0, 0);
    const night = new Date(2026, 10, 15, 23, 59, 0);
    const nextDay = new Date(2026, 10, 16, 0, 1, 0);
    expect(roomDaySeed(morning)).toBe(roomDaySeed(night));
    expect(roomDaySeed(nextDay)).toBe(roomDaySeed(morning) + 1);
  });
});
