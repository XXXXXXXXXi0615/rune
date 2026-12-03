/**
 * Moonlit Room — walkable grid, A* pathfinding and approach points.
 *
 * Pure TypeScript, no new dependencies. The loft stays a single bitmap;
 * this overlay only describes the floor. Stairs are marked but never walked.
 * Sit / sleep poses are out of scope until the Owner supplies art.
 */

import { MOONLIT_ROOM, MOONLIT_ROOM_RUNE, type RoomFloorId, type RoomHotspotId } from './moonlitRoom';

export const ROOM_GRID_COLS = 48;
export const ROOM_GRID_ROWS = 33;

export const ROOM_CELL = { blocked: 0, walkable: 1, stairs: 2 } as const;
export type RoomCellKind = (typeof ROOM_CELL)[keyof typeof ROOM_CELL];

export type RoomRuneFacing = 'down' | 'up' | 'left' | 'right';

/** Frame order of `character-rune-idle-4dir.runtime.png`. */
export const ROOM_RUNE_IDLE_DIRECTIONS = ['down', 'up', 'left', 'right'] as const;

export const ROOM_WALK_FPS = 8;
export const ROOM_WALK_FRAMES = 4;
/** Normalised room units per second (~a third of the loft per second). */
export const ROOM_WALK_SPEED = 0.32;
/** Arrive when the remaining distance is within half a cell. */
export const ROOM_WALK_ARRIVE = 0.018;
/** Snap an unwalkable tap to the nearest floor cell, wherever it is in the loft. */
export const ROOM_SNAP_MAX_CELLS = 48;

export interface RoomPoint { x: number; y: number }
export interface RoomCell { col: number; row: number }

export type RoomWalkPlan =
  | { ok: true; path: RoomPoint[]; snapped: boolean }
  | { ok: false; reason: 'stairs' | 'blocked'; path?: undefined; snapped?: undefined };

export const ROOM_WALK_LINES = {
  stairs: '樓梯在那邊。點一下就能換樓層。',
  blocked: '那邊走不過去。',
} as const;

/**
 * Feet position in front of each furniture hotspot, per floor. Stair hotspots
 * are excluded: they switch floors immediately and never walk Rune onto a step.
 */
export const ROOM_APPROACH_BY_FLOOR: Record<RoomFloorId, Partial<Record<RoomHotspotId, RoomPoint>>> = {
  ground: {
    sofa: { x: .52, y: .47 },
    coffee: { x: .69, y: .50 },
    record: { x: .72, y: .50 },
  },
  upper: {
    bed: { x: .50, y: .58 },
    dresser: { x: .46, y: .38 },
    telescope: { x: .80, y: .40 },
  },
};

const COLS = ROOM_GRID_COLS;
const ROWS = ROOM_GRID_ROWS;
const CELL = new Uint8Array(COLS * ROWS);

const indexOf = (col: number, row: number) => row * COLS + col;

type Rect = readonly [number, number, number, number];

interface FloorLayout {
  walkable: readonly Rect[];
  blocked: readonly Rect[];
  stairs: readonly Rect[];
}

/** Ground floor — living room. Cells are 48×33 over the 1499×1049 bitmap. */
const GROUND_LAYOUT: FloorLayout = {
  walkable: [
    [4, 5, 44, 25],   // tiled floor, inside the west and south walls
  ],
  blocked: [
    [3, 5, 5, 15],    // west bookcase
    [4, 5, 10, 12],   // desk + monitor bank
    [8, 11, 10, 16],  // office chair
    [18, 10, 30, 14], // sofa
    [19, 16, 26, 20], // coffee table + ottoman
    [33, 4, 41, 14],  // kitchen / coffee counter
    [4, 18, 7, 25],   // lower-left cabinet + plant
    [42, 18, 45, 24], // lantern plant by the stairs
  ],
  stairs: [
    [41, 2, 47, 12],  // staircase to the upper floor
  ],
};

/** Upper floor — bedroom with a balcony behind the right-hand door. */
const UPPER_LAYOUT: FloorLayout = {
  walkable: [
    [3, 5, 36, 25],   // bedroom floor
    [40, 5, 45, 19],  // balcony
    [37, 12, 39, 15], // balcony doorway
  ],
  blocked: [
    [8, 7, 16, 16],   // bed
    [5, 8, 8, 11],    // bedside tables
    [16, 3, 21, 10],  // wardrobe
    [21, 4, 25, 11],  // bookcase
    [26, 8, 30, 13],  // reading chair
    [30, 10, 33, 13], // round table
    [3, 18, 7, 25],   // lower-left chest
    [7, 24, 17, 25],  // low cabinet along the south wall
  ],
  stairs: [
    [32, 18, 37, 23], // staircase down to the living room
  ],
};

const LAYOUTS: Record<RoomFloorId, FloorLayout> = {
  ground: GROUND_LAYOUT,
  upper: UPPER_LAYOUT,
};

function fill(c0: number, r0: number, c1: number, r1: number, kind: RoomCellKind) {
  const left = Math.max(0, Math.min(c0, c1));
  const right = Math.min(COLS - 1, Math.max(c0, c1));
  const top = Math.max(0, Math.min(r0, r1));
  const bottom = Math.min(ROWS - 1, Math.max(r0, r1));
  for (let row = top; row <= bottom; row += 1) {
    for (let col = left; col <= right; col += 1) CELL[indexOf(col, row)] = kind;
  }
}

function paintFloor(layout: FloorLayout) {
  CELL.fill(ROOM_CELL.blocked);
  for (const [c0, r0, c1, r1] of layout.walkable) fill(c0, r0, c1, r1, ROOM_CELL.walkable);
  for (const [c0, r0, c1, r1] of layout.blocked) fill(c0, r0, c1, r1, ROOM_CELL.blocked);
  for (const [c0, r0, c1, r1] of layout.stairs) fill(c0, r0, c1, r1, ROOM_CELL.stairs);
}

let activeFloor: RoomFloorId = 'ground';
paintFloor(GROUND_LAYOUT);

/**
 * Swap the walkable grid to another floor. Called before paint by the room
 * component, so a tap always resolves against the floor the user sees.
 */
export function setRoomFloor(floor: RoomFloorId) {
  if (floor === activeFloor) return;
  activeFloor = floor;
  paintFloor(LAYOUTS[floor]);
}

export function activeRoomFloor(): RoomFloorId {
  return activeFloor;
}

export function roomHotspotApproach(id: RoomHotspotId, floor: RoomFloorId = activeFloor): RoomPoint | undefined {
  return ROOM_APPROACH_BY_FLOOR[floor][id];
}

export function roomCellKind(col: number, row: number): RoomCellKind {
  if (col < 0 || row < 0 || col >= COLS || row >= ROWS) return ROOM_CELL.blocked;
  return CELL[indexOf(col, row)] as RoomCellKind;
}

export function isRoomCellWalkable(col: number, row: number): boolean {
  return roomCellKind(col, row) === ROOM_CELL.walkable;
}

export function roomPointToCell(x: number, y: number): RoomCell {
  const col = Math.min(COLS - 1, Math.max(0, Math.floor(x * COLS)));
  const row = Math.min(ROWS - 1, Math.max(0, Math.floor(y * ROWS)));
  return { col, row };
}

export function roomCellCenter(col: number, row: number): RoomPoint {
  return { x: (col + 0.5) / COLS, y: (row + 0.5) / ROWS };
}

export function resolveRoomFacing(dx: number, dy: number, fallback: RoomRuneFacing = 'down'): RoomRuneFacing {
  if (!dx && !dy) return fallback;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'up' : 'down';
}

export function idleFrameForFacing(facing: RoomRuneFacing): number {
  const index = ROOM_RUNE_IDLE_DIRECTIONS.indexOf(facing);
  return index < 0 ? 0 : index;
}

/** Chebyshev search for the nearest walkable cell, or null if the loft has none in range. */
export function nearestWalkableCell(x: number, y: number, maxCells = ROOM_SNAP_MAX_CELLS): RoomCell | null {
  const origin = roomPointToCell(x, y);
  if (isRoomCellWalkable(origin.col, origin.row)) return origin;
  let best: RoomCell | null = null;
  let bestDist = Infinity;
  const limit = Math.max(0, Math.min(maxCells, Math.max(COLS, ROWS)));
  for (let radius = 1; radius <= limit; radius += 1) {
    const c0 = origin.col - radius;
    const c1 = origin.col + radius;
    const r0 = origin.row - radius;
    const r1 = origin.row + radius;
    for (let col = c0; col <= c1; col += 1) {
      for (let row = r0; row <= r1; row += 1) {
        if (col !== c0 && col !== c1 && row !== r0 && row !== r1) continue;
        if (!isRoomCellWalkable(col, row)) continue;
        const center = roomCellCenter(col, row);
        const dist = Math.hypot(center.x - x, center.y - y);
        if (dist < bestDist) {
          bestDist = dist;
          best = { col, row };
        }
      }
    }
    if (best) return best;
  }
  return best;
}

const SQRT2 = Math.SQRT2;
const ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

function octile(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  return (dx + dy) + (SQRT2 - 2) * Math.min(dx, dy);
}

/**
 * A* on the coarse floor grid. Eight-direction, no corner cutting.
 * Returns cell centres including start and goal, or null if there is no path.
 */
export function findRoomCellPath(start: RoomCell, goal: RoomCell): RoomCell[] | null {
  if (!isRoomCellWalkable(start.col, start.row) || !isRoomCellWalkable(goal.col, goal.row)) return null;
  if (start.col === goal.col && start.row === goal.row) return [start];

  const size = COLS * ROWS;
  const came = new Int32Array(size).fill(-1);
  const gScore = new Float64Array(size).fill(Infinity);
  const fScore = new Float64Array(size).fill(Infinity);
  const startIndex = indexOf(start.col, start.row);
  const goalIndex = indexOf(goal.col, goal.row);
  gScore[startIndex] = 0;
  fScore[startIndex] = octile(start.col, start.row, goal.col, goal.row);

  const open: number[] = [startIndex];
  const inOpen = new Uint8Array(size);
  inOpen[startIndex] = 1;

  const pushOpen = (index: number) => {
    if (inOpen[index]) return;
    inOpen[index] = 1;
    open.push(index);
  };

  while (open.length) {
    let bestAt = 0;
    for (let i = 1; i < open.length; i += 1) if (fScore[open[i]!] < fScore[open[bestAt]!]) bestAt = i;
    const current = open[bestAt]!;
    open[bestAt] = open[open.length - 1]!;
    open.pop();
    inOpen[current] = 0;
    if (current === goalIndex) break;

    const col = current % COLS;
    const row = (current / COLS) | 0;

    for (const [dx, dy] of ORTH) {
      const nc = col + dx;
      const nr = row + dy;
      if (!isRoomCellWalkable(nc, nr)) continue;
      const ni = indexOf(nc, nr);
      const tentative = gScore[current] + 1;
      if (tentative >= gScore[ni]) continue;
      came[ni] = current;
      gScore[ni] = tentative;
      fScore[ni] = tentative + octile(nc, nr, goal.col, goal.row);
      pushOpen(ni);
    }
    for (const [dx, dy] of DIAG) {
      const nc = col + dx;
      const nr = row + dy;
      if (!isRoomCellWalkable(nc, nr)) continue;
      if (!isRoomCellWalkable(col + dx, row) || !isRoomCellWalkable(col, row + dy)) continue;
      const ni = indexOf(nc, nr);
      const tentative = gScore[current] + SQRT2;
      if (tentative >= gScore[ni]) continue;
      came[ni] = current;
      gScore[ni] = tentative;
      fScore[ni] = tentative + octile(nc, nr, goal.col, goal.row);
      pushOpen(ni);
    }
  }

  if (came[goalIndex] < 0 && startIndex !== goalIndex) return null;
  const cells: RoomCell[] = [];
  let cursor = goalIndex;
  while (cursor >= 0) {
    cells.push({ col: cursor % COLS, row: (cursor / COLS) | 0 });
    if (cursor === startIndex) break;
    cursor = came[cursor]!;
  }
  if (cells[cells.length - 1]!.col !== start.col || cells[cells.length - 1]!.row !== start.row) return null;
  cells.reverse();
  return cells;
}

/** Supercover line: every grid cell the segment touches must be walkable. */
export function roomSegmentWalkable(a: RoomPoint, b: RoomPoint): boolean {
  const samples = Math.max(2, Math.ceil(Math.hypot((b.x - a.x) * COLS, (b.y - a.y) * ROWS) * 2) + 1);
  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const cell = roomPointToCell(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
    if (!isRoomCellWalkable(cell.col, cell.row)) return false;
  }
  return true;
}

/** String-pull: drop waypoints when the straight line stays on the floor. */
export function smoothRoomPath(points: readonly RoomPoint[]): RoomPoint[] {
  if (points.length <= 2) return points.slice();
  const out: RoomPoint[] = [points[0]!];
  let i = 0;
  while (i < points.length - 1) {
    let k = points.length - 1;
    while (k > i + 1 && !roomSegmentWalkable(points[i]!, points[k]!)) k -= 1;
    out.push(points[k]!);
    i = k;
  }
  return out;
}

function polylineFromCells(start: RoomPoint, cells: RoomCell[], goal: RoomPoint): RoomPoint[] {
  const points: RoomPoint[] = [start];
  for (let i = 1; i < cells.length - 1; i += 1) points.push(roomCellCenter(cells[i]!.col, cells[i]!.row));
  if (cells.length === 1) {
    if (Math.hypot(goal.x - start.x, goal.y - start.y) > 1e-6) points.push(goal);
    return points;
  }
  points.push(goal);
  return points;
}

/**
 * Plan a walk from `from` to `target` (normalised loft coordinates).
 * Unwalkable floor-adjacent taps snap to the nearest walkable cell.
 * Stairs never snap — the caller should play the stairs line.
 */
export function planRoomWalk(from: RoomPoint, target: RoomPoint): RoomWalkPlan {
  const fromCell = isRoomCellWalkable(...tuple(from))
    ? roomPointToCell(from.x, from.y)
    : nearestWalkableCell(from.x, from.y);
  if (!fromCell) return { ok: false, reason: 'blocked' };

  const targetCell = roomPointToCell(target.x, target.y);
  if (roomCellKind(targetCell.col, targetCell.row) === ROOM_CELL.stairs) {
    return { ok: false, reason: 'stairs' };
  }

  let snapped = false;
  let goal = target;
  let goalCell = targetCell;
  if (!isRoomCellWalkable(goalCell.col, goalCell.row)) {
    const near = nearestWalkableCell(target.x, target.y);
    if (!near) return { ok: false, reason: 'blocked' };
    snapped = true;
    goalCell = near;
    goal = roomCellCenter(near.col, near.row);
  }

  const cells = findRoomCellPath(fromCell, goalCell);
  if (!cells) return { ok: false, reason: 'blocked' };
  const raw = polylineFromCells(
    isRoomCellWalkable(roomPointToCell(from.x, from.y).col, roomPointToCell(from.x, from.y).row) ? from : roomCellCenter(fromCell.col, fromCell.row),
    cells,
    snapped ? goal : target,
  );
  return { ok: true, path: smoothRoomPath(raw), snapped };
}

function tuple(point: RoomPoint): [number, number] {
  const cell = roomPointToCell(point.x, point.y);
  return [cell.col, cell.row];
}

/** Take a few walkable steps in a cardinal direction, used for keyboard walking at full-fit. */
export function walkStepToward(from: RoomPoint, dx: number, dy: number, steps = 3): RoomWalkPlan {
  const facing = resolveRoomFacing(dx, dy);
  const dir = facing === 'left' ? [-1, 0] : facing === 'right' ? [1, 0] : facing === 'up' ? [0, -1] : [0, 1];
  const start = isRoomCellWalkable(...tuple(from)) ? roomPointToCell(from.x, from.y) : nearestWalkableCell(from.x, from.y);
  if (!start) return { ok: false, reason: 'blocked' };
  let col = start.col;
  let row = start.row;
  let moved = false;
  for (let step = 0; step < steps; step += 1) {
    const nextCol = col + dir[0];
    const nextRow = row + dir[1];
    if (roomCellKind(nextCol, nextRow) === ROOM_CELL.stairs) {
      if (!moved) return { ok: false, reason: 'stairs' };
      break;
    }
    if (!isRoomCellWalkable(nextCol, nextRow)) break;
    col = nextCol;
    row = nextRow;
    moved = true;
  }
  if (!moved) return { ok: false, reason: 'blocked' };
  return planRoomWalk(from, roomCellCenter(col, row));
}

export function pathLength(path: readonly RoomPoint[]): number {
  let length = 0;
  for (let i = 1; i < path.length; i += 1) {
    length += Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.y - path[i - 1]!.y);
  }
  return length;
}

/** Debug overlay: every non-blocked cell, plus stairs. */
export function listRoomDebugCells(): { col: number; row: number; kind: RoomCellKind }[] {
  const cells: { col: number; row: number; kind: RoomCellKind }[] = [];
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const kind = CELL[indexOf(col, row)] as RoomCellKind;
      if (kind === ROOM_CELL.blocked) continue;
      cells.push({ col, row, kind });
    }
  }
  return cells;
}

/** @internal Exported for tests that assert grid coverage, not for rendering. */
export function roomGridCoverage(): { walkable: number; stairs: number } {
  let walkable = 0;
  let stairs = 0;
  for (let i = 0; i < CELL.length; i += 1) {
    if (CELL[i] === ROOM_CELL.walkable) walkable += 1;
    else if (CELL[i] === ROOM_CELL.stairs) stairs += 1;
  }
  return { walkable, stairs };
}

export const ROOM_GRID_CELL_WIDTH = MOONLIT_ROOM.width / COLS;
export const ROOM_GRID_CELL_HEIGHT = MOONLIT_ROOM.height / ROWS;

/** The spawn feet must stay on a walkable cell — asserted by tests. */
export const ROOM_SPAWN = { x: MOONLIT_ROOM_RUNE.x, y: MOONLIT_ROOM_RUNE.feetY } as const;
