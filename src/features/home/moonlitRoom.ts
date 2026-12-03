/**
 * Moonlit Room — scene geometry, furniture hotspots and local dialogue data.
 *
 * Two Owner-supplied floors share one bitmap coordinate system (1499×1049):
 * `ground` (living room, default) and `upper` (bedroom). Each floor owns its
 * hotspots, spawn point and walk layout; the component only swaps between them.
 * Pure functions only: the component owns DOM. No persistence.
 */

/** Room bitmap. The Owner-supplied artwork is used byte-identical. */
export const MOONLIT_ROOM = { width: 1500, height: 1049 } as const;

/** width / height of the loft, used to size the stage. */
export const MOONLIT_ROOM_ASPECT = MOONLIT_ROOM.width / MOONLIT_ROOM.height;

/**
 * Rune stands on the rug in front of the coffee table. Coordinates are
 * fractions of the room bitmap, so the actor and the touch target never depend
 * on viewport size or camera zoom.
 */
export const MOONLIT_ROOM_RUNE = { x: .50, feetY: .72, heightRatio: .22 } as const;

/** Sprite cell of the idle / gesture sheets, used for the hit-box aspect. */
export const RUNE_SPRITE_ASPECT = 672 / 768;

/** Smallest comfortable tap target, in CSS pixels. */
export const ROOM_MIN_HIT_PX = 44;

/** Upper bound for the user zoom, relative to the opening (fit) scale. */
export const ROOM_MAX_ZOOM_FACTOR = 1.9;

/** Gentle zoom when a furniture hotspot is opened. */
export const ROOM_HOTSPOT_ZOOM = 1.28;

export interface RoomViewport { width: number; height: number }
export interface RoomCamera { scale: number; x: number; y: number }

export type RoomFloorId = 'ground' | 'upper';

export type RoomHotspotId =
  | 'sofa'
  | 'coffee'
  | 'record'
  | 'stairs-up'
  | 'bed'
  | 'dresser'
  | 'telescope'
  | 'stairs-down';

/** Stair hotspots switch floors instead of opening furniture dialogue. */
export const STAIR_HOTSPOTS: readonly RoomHotspotId[] = ['stairs-up', 'stairs-down'];

export function isStairHotspot(id: RoomHotspotId): boolean {
  return STAIR_HOTSPOTS.includes(id);
}

export interface RoomHotspot {
  id: RoomHotspotId
  /** Accessible name, Traditional Chinese. */
  label: string
  /** Normalised bitmap rect: origin top-left, unit is the loft width / height. */
  x: number
  y: number
  width: number
  height: number
  lines: readonly string[]
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Scale at which the whole room fits the stage without cropping. */
export function roomFitScale(viewport: RoomViewport): number {
  if (viewport.width <= 0 || viewport.height <= 0) return 0;
  return Math.min(viewport.width / MOONLIT_ROOM.width, viewport.height / MOONLIT_ROOM.height);
}

/** Smallest scale: the whole room inside the stage, letterboxed if needed. */
export function roomMinScale(viewport: RoomViewport): number {
  return roomFitScale(viewport);
}

/**
 * Opening scale (Layout C): the whole room is visible. When the stage aspect
 * matches the loft, contain and cover coincide and nothing needs to be panned.
 */
export function roomBaseScale(viewport: RoomViewport): number {
  return roomFitScale(viewport);
}

export function roomMaxScale(viewport: RoomViewport): number {
  const base = roomBaseScale(viewport);
  return base ? base * ROOM_MAX_ZOOM_FACTOR : 0;
}

/** Horizontal overflow of the opening camera, in stage pixels. Zero on a matching stage. */
export function roomOpeningOverflowX(viewport: RoomViewport): number {
  const scale = roomBaseScale(viewport);
  return Math.max(0, MOONLIT_ROOM.width * scale - viewport.width);
}

/** Keeps the scene inside the stage, centring it when it is smaller on an axis. */
export function clampRoomCamera(camera: RoomCamera, viewport: RoomViewport): RoomCamera {
  const sceneWidth = MOONLIT_ROOM.width * camera.scale;
  const sceneHeight = MOONLIT_ROOM.height * camera.scale;
  const x = sceneWidth <= viewport.width
    ? (viewport.width - sceneWidth) / 2
    : clamp(camera.x, viewport.width - sceneWidth, 0);
  const y = sceneHeight <= viewport.height
    ? (viewport.height - sceneHeight) / 2
    : clamp(camera.y, viewport.height - sceneHeight, 0);
  return { scale: camera.scale, x, y };
}

/**
 * Opening camera: full-fit. On a loft-aspect stage this is a flush, unpanned
 * view of the whole room. On other shapes the room is letterboxed and centred.
 */
export function focusRoomCamera(viewport: RoomViewport, scale = roomBaseScale(viewport)): RoomCamera {
  if (!scale) return { scale: 0, x: 0, y: 0 };
  return clampRoomCamera({ scale, x: 0, y: 0 }, viewport);
}

/** Zoom that keeps the focal point (stage pixels) pinned under the cursor. */
export function zoomRoomCamera(camera: RoomCamera, viewport: RoomViewport, nextScale: number, focal?: { x: number; y: number }): RoomCamera {
  const min = roomMinScale(viewport);
  const max = roomMaxScale(viewport);
  const scale = clamp(nextScale, min, max);
  if (!camera.scale) return focusRoomCamera(viewport, scale);
  const origin = focal ?? { x: viewport.width / 2, y: viewport.height / 2 };
  const ratio = scale / camera.scale;
  return clampRoomCamera({
    scale,
    x: origin.x - (origin.x - camera.x) * ratio,
    y: origin.y - (origin.y - camera.y) * ratio,
  }, viewport);
}

/** Drag pan in stage pixels. */
export function panRoomCamera(camera: RoomCamera, viewport: RoomViewport, dx: number, dy: number): RoomCamera {
  return clampRoomCamera({ scale: camera.scale, x: camera.x + dx, y: camera.y + dy }, viewport);
}

/** Keyboard pan step: a tenth of the visible stage per press. */
export function roomPanStep(viewport: RoomViewport): number {
  return Math.max(24, Math.round(viewport.width / 10));
}

/** Centre a hotspot in the stage, slightly zoomed. */
export function focusHotspotCamera(viewport: RoomViewport, hotspot: RoomHotspot, zoom = ROOM_HOTSPOT_ZOOM): RoomCamera {
  const fit = roomFitScale(viewport);
  const scale = clamp(fit * zoom, roomMinScale(viewport), roomMaxScale(viewport));
  const cx = (hotspot.x + hotspot.width / 2) * MOONLIT_ROOM.width * scale;
  const cy = (hotspot.y + hotspot.height / 2) * MOONLIT_ROOM.height * scale;
  return clampRoomCamera({
    scale,
    x: viewport.width / 2 - cx,
    y: viewport.height / 2 - cy,
  }, viewport);
}

/** Convert a stage-pixel point into normalised room coordinates. */
export function stagePointToRoom(camera: RoomCamera, stageX: number, stageY: number): { x: number; y: number } {
  if (!camera.scale) return { x: 0, y: 0 };
  return {
    x: (stageX - camera.x) / (MOONLIT_ROOM.width * camera.scale),
    y: (stageY - camera.y) / (MOONLIT_ROOM.height * camera.scale),
  };
}

/**
 * Map a pointer event on the stage into normalised room coordinates.
 * Uses the visual rect's fraction times the layout size so a parent
 * scale (mapScaleIn) cannot shift the room cell under the tap.
 */
export function stageEventToRoom(
  camera: RoomCamera,
  event: { clientX: number; clientY: number },
  visual: { left: number; top: number; width: number; height: number },
  layout: { width: number; height: number },
): { x: number; y: number } {
  if (visual.width <= 0 || visual.height <= 0) return { x: 0, y: 0 };
  const layoutW = layout.width || visual.width;
  const layoutH = layout.height || visual.height;
  return stagePointToRoom(
    camera,
    ((event.clientX - visual.left) / visual.width) * layoutW,
    ((event.clientY - visual.top) / visual.height) * layoutH,
  );
}

export function pointInHotspot(hotspot: RoomHotspot, x: number, y: number): boolean {
  return x >= hotspot.x && x <= hotspot.x + hotspot.width && y >= hotspot.y && y <= hotspot.y + hotspot.height;
}

/** First hotspot that contains the normalised point, or undefined. */
export function hitRoomHotspot(x: number, y: number, list: readonly RoomHotspot[] = ROOM_HOTSPOTS): RoomHotspot | undefined {
  return list.find((hotspot) => pointInHotspot(hotspot, x, y));
}

export function findRoomHotspot(id: RoomHotspotId, list: readonly RoomHotspot[] = ROOM_HOTSPOTS): RoomHotspot | undefined {
  return list.find((hotspot) => hotspot.id === id);
}

/** Visual size of the Rune sprite at a given camera scale, in stage pixels. */
export function runeVisualSize(scale: number): { width: number; height: number } {
  const height = MOONLIT_ROOM.height * scale * MOONLIT_ROOM_RUNE.heightRatio;
  return { width: height * RUNE_SPRITE_ASPECT, height };
}

/** Tap target: never smaller than ROOM_MIN_HIT_PX on either axis. */
export function runeHitSize(scale: number): { width: number; height: number } {
  const visual = runeVisualSize(scale);
  return {
    width: Math.max(ROOM_MIN_HIT_PX, visual.width),
    height: Math.max(ROOM_MIN_HIT_PX, visual.height),
  };
}

export type RuneMood = 'idle' | 'talking' | 'headpat';
export type RoomDialogueAction = 'chat' | 'headpat' | 'room';

/**
 * Reviewed tone only: calm, precise, one useful sentence. Line pools stay
 * pending Owner copy sign-off — the Voice Contract approves expression
 * principles, not an automatically approved pool.
 */
export const ROOM_LINES = {
  greeting: [
    '門沒鎖。沙發那一側有月光，坐著就好。',
    '你回來了。房間維持原樣，沒有人動過。',
  ],
  chat: [
    '今天想說就說。不想說，坐著也算數。',
    '還沒做完的事先記下來。明天再處理，不會跑掉。',
    '燈我留著。你想待到幾點都行。',
  ],
  headpat: [
    '……手放下來。頭髮會被弄亂。',
    '一次就好。',
    '我不會躲。但別當成每天的例行公事。',
  ],
  room: [
    '整間房間都在這。想靠近再用手放大。',
  ],
} as const;

/**
 * Furniture lines, same tone. First-batch hotspots only: sofa, coffee machine,
 * record player. No persistence — picking a line is local and ephemeral.
 */
export const ROOM_HOTSPOTS: readonly RoomHotspot[] = [
  {
    id: 'sofa',
    label: '沙發',
    x: .375,
    y: .335,
    width: .295,
    height: .145,
    lines: [
      '坐著就好。這一側的月光比較穩。',
      '沙發還是老位置。沒人跟你搶。',
    ],
  },
  {
    id: 'coffee',
    label: '咖啡機',
    x: .748,
    y: .250,
    width: .078,
    height: .095,
    lines: [
      '水還熱。想喝就自己倒。',
      '杯子在旁邊。我就不主持儀式了。',
    ],
  },
  {
    id: 'record',
    label: '唱片機',
    x: .792,
    y: .170,
    width: .066,
    height: .072,
    lines: [
      '唱片停在上一面。要聽的話，自己開。',
      '唱針還在原處。想聽就自己開。',
    ],
  },
  {
    id: 'stairs-up',
    label: '上樓',
    x: .866,
    y: .062,
    width: .118,
    height: .268,
    lines: [
      '樓上。燈還亮著。',
      '想上去就上去。',
    ],
  },
] as const;

/** Second floor — bedroom, reading chair, balcony telescope. */
export const UPPER_ROOM_HOTSPOTS: readonly RoomHotspot[] = [
  {
    id: 'bed',
    label: '床',
    x: .168,
    y: .238,
    width: .198,
    height: .262,
    lines: [
      '被子沒疊。反正晚點還要躺。',
      '床頭燈留著。你要睡就自己關。',
    ],
  },
  {
    id: 'dresser',
    label: '衣櫃',
    x: .352,
    y: .118,
    width: .098,
    height: .208,
    lines: [
      '衣服都在裡面。別翻亂。',
      '左邊那格是空的。',
    ],
  },
  {
    id: 'telescope',
    label: '望遠鏡',
    x: .834,
    y: .242,
    width: .078,
    height: .142,
    lines: [
      '今晚看得見月亮。不用調。',
      '陽台風大。看完就進來。',
    ],
  },
  {
    id: 'stairs-down',
    label: '下樓',
    x: .664,
    y: .542,
    width: .128,
    height: .152,
    lines: [
      '走下去就回到客廳。',
      '樓下灯還亮著。',
    ],
  },
] as const;

export const MOONLIT_ROOM_ASSET_BASE = `${import.meta.env.BASE_URL}assets/home/moonlit-room`;

export interface RoomFloorConfig {
  id: RoomFloorId;
  label: string;
  art: string;
  alt: string;
  /** Rune feet position when the floor becomes active. */
  spawn: { x: number; y: number };
  hotspots: readonly RoomHotspot[];
}

export const MOONLIT_ROOM_FLOORS: Record<RoomFloorId, RoomFloorConfig> = {
  ground: {
    id: 'ground',
    label: '一樓',
    art: `${MOONLIT_ROOM_ASSET_BASE}/floors/ground.jpg`,
    alt: '月光下的一樓客廳：書桌、沙發、茶几與右側通往二樓的樓梯',
    spawn: { x: MOONLIT_ROOM_RUNE.x, y: MOONLIT_ROOM_RUNE.feetY },
    hotspots: ROOM_HOTSPOTS,
  },
  upper: {
    id: 'upper',
    label: '二樓',
    art: `${MOONLIT_ROOM_ASSET_BASE}/floors/upper.jpg`,
    alt: '月光下的二樓臥室：床、衣櫃、閱讀椅、通往陽台的望遠鏡與下樓樓梯',
    spawn: { x: .50, y: .74 },
    hotspots: UPPER_ROOM_HOTSPOTS,
  },
};

/** Deterministic, no persistence: same seed → same line, never the same twice in a row. */
export function pickRoomLine(pool: readonly string[], seed: number, previous?: string): string {
  if (!pool.length) return '';
  const index = Math.abs(Math.trunc(seed)) % pool.length;
  const line = pool[index]!;
  if (pool.length > 1 && line === previous) return pool[(index + 1) % pool.length]!;
  return line;
}

export function roomLinePool(action: RoomDialogueAction): readonly string[] {
  if (action === 'chat') return ROOM_LINES.chat;
  if (action === 'headpat') return ROOM_LINES.headpat;
  return ROOM_LINES.room;
}

export function furnitureLinePool(
  id: RoomHotspotId,
  list: readonly RoomHotspot[] = ROOM_HOTSPOTS,
): readonly string[] {
  return findRoomHotspot(id, list)?.lines ?? [];
}

/** Day number from a local date, used as the stable seed for line rotation. */
export function roomDaySeed(date: Date): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
}

/**
 * Option C overlay padding: centre the loft by itself. When the panel below
 * would overflow the overlay, shrink the top offset so the block can sit
 * higher (or at zero, leaving overflow-y to the overlay).
 */
export function stageOverlayPadTop(avail: number, roomHeight: number, belowHeight: number): number {
  if (avail <= 0 || roomHeight <= 0) return 0;
  const below = Math.max(0, belowHeight);
  let top = Math.max(0, (avail - roomHeight) / 2);
  if (top + roomHeight + below > avail) top = Math.max(0, avail - roomHeight - below);
  return top;
}

/** Apply Option C padding on the stage overlay inner. Safe to call from measure loops. */
export function applyStageOverlayPadding(inner: HTMLElement | null) {
  if (!inner) return 0;
  const overlay = inner.closest('.map-overlay') as HTMLElement | null;
  const stage = inner.querySelector('.moonlit-room__stage') as HTMLElement | null;
  if (!overlay || !stage) return 0;
  const style = getComputedStyle(overlay);
  const padTop = parseFloat(style.paddingTop) || 0;
  const padBottom = parseFloat(style.paddingBottom) || 0;
  const avail = overlay.clientHeight - padTop - padBottom;
  const roomHeight = stage.offsetHeight;
  // Measure the room column itself, not inner.scrollHeight: the inner is
  // stretched to the overlay with min-height, which would look like a huge
  // "below" panel and collapse the pad to zero.
  const room = inner.querySelector('.moonlit-room') as HTMLElement | null;
  const columnHeight = room?.offsetHeight || roomHeight;
  const belowHeight = Math.max(0, columnHeight - roomHeight);
  const top = stageOverlayPadTop(avail, roomHeight, belowHeight);
  inner.style.setProperty('--map-stage-pad-top', `${top}px`);
  inner.style.setProperty('--map-stage-min-height', `${Math.max(0, avail)}px`);
  inner.dataset.stagePad = String(Math.round(top));
  inner.dataset.stageAvail = String(Math.round(avail));
  // If the block fits, pin scroll at 0 so opening the panel cannot shift the room.
  if (top + roomHeight + belowHeight <= avail + 0.5) {
    overlay.scrollTop = 0;
    overlay.style.overflowY = 'hidden';
  } else {
    overlay.style.overflowY = 'auto';
  }
  return top;
}
