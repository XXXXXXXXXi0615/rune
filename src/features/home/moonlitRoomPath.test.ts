import { afterEach, describe, expect, it } from 'vitest';
import { MOONLIT_ROOM_RUNE } from './moonlitRoom';
import {
  ROOM_CELL,
  ROOM_GRID_COLS,
  ROOM_GRID_ROWS,
  ROOM_SPAWN,
  findRoomCellPath,
  idleFrameForFacing,
  isRoomCellWalkable,
  nearestWalkableCell,
  pathLength,
  planRoomWalk,
  resolveRoomFacing,
  roomCellKind,
  roomGridCoverage,
  roomHotspotApproach,
  roomPointToCell,
  roomSegmentWalkable,
  setRoomFloor,
  smoothRoomPath,
  walkStepToward,
} from './moonlitRoomPath';
import { stageOverlayPadTop } from './moonlitRoom';

describe('Moonlit Room walk grid', () => {
  it('keeps the spawn feet and every furniture approach on a walkable cell', () => {
    const spawn = roomPointToCell(ROOM_SPAWN.x, ROOM_SPAWN.y);
    expect(isRoomCellWalkable(spawn.col, spawn.row)).toBe(true);
    expect(ROOM_SPAWN.x).toBe(MOONLIT_ROOM_RUNE.x);
    expect(ROOM_SPAWN.y).toBe(MOONLIT_ROOM_RUNE.feetY);
    for (const id of ['sofa', 'coffee', 'record'] as const) {
      const point = roomHotspotApproach(id, 'ground');
      expect(point, `${id} approach exists`).toBeTruthy();
      const cell = roomPointToCell(point!.x, point!.y);
      expect(isRoomCellWalkable(cell.col, cell.row), `${id} approach is walkable`).toBe(true);
    }
  });

  it('marks the sofa body, coffee table and stairs as non-walkable', () => {
    const sofa = roomPointToCell(0.53, 0.42);
    expect(isRoomCellWalkable(sofa.col, sofa.row)).toBe(false);
    const table = roomPointToCell(0.53, 0.58);
    expect(isRoomCellWalkable(table.col, table.row)).toBe(false);
    const stair = roomPointToCell(0.90, 0.20);
    expect(roomCellKind(stair.col, stair.row)).toBe(ROOM_CELL.stairs);
    expect(isRoomCellWalkable(stair.col, stair.row)).toBe(false);
  });

  it('maps normalised points to cells inside the 48×33 grid', () => {
    expect(roomPointToCell(0, 0)).toEqual({ col: 0, row: 0 });
    expect(roomPointToCell(0.999, 0.999).col).toBe(ROOM_GRID_COLS - 1);
    expect(roomPointToCell(0.999, 0.999).row).toBe(ROOM_GRID_ROWS - 1);
    expect(roomPointToCell(-1, 2)).toEqual({ col: 0, row: ROOM_GRID_ROWS - 1 });
    const coverage = roomGridCoverage();
    expect(coverage.walkable).toBeGreaterThan(80);
    expect(coverage.stairs).toBeGreaterThan(20);
  });
});

describe('Moonlit Room pathfinding', () => {
  it('finds a floor path from spawn to each furniture approach, never through obstacles', () => {
    const start = roomPointToCell(ROOM_SPAWN.x, ROOM_SPAWN.y);
    for (const id of ['sofa', 'coffee', 'record'] as const) {
      const approach = roomHotspotApproach(id, 'ground')!;
      const goal = roomPointToCell(approach.x, approach.y);
      const cells = findRoomCellPath(start, goal);
      expect(cells, `path to ${id}`).toBeTruthy();
      expect(cells![0]).toEqual(start);
      expect(cells![cells!.length - 1]).toEqual(goal);
      for (const cell of cells!) {
        expect(isRoomCellWalkable(cell.col, cell.row), `${id} path stays on the floor`).toBe(true);
      }
    }
  });

  it('smooths a zigzag into a shorter line-of-sight path', () => {
    const zigzag = [
      { x: ROOM_SPAWN.x, y: ROOM_SPAWN.y },
      { x: ROOM_SPAWN.x, y: ROOM_SPAWN.y + 0.02 },
      { x: ROOM_SPAWN.x, y: ROOM_SPAWN.y + 0.04 },
      { x: ROOM_SPAWN.x, y: 0.74 },
    ];
    const smooth = smoothRoomPath(zigzag);
    expect(smooth.length).toBeLessThan(zigzag.length);
    expect(smooth[0]).toEqual(zigzag[0]);
    expect(smooth[smooth.length - 1]).toEqual(zigzag[zigzag.length - 1]);
    expect(roomSegmentWalkable(smooth[0]!, smooth[1]!)).toBe(true);
    expect(pathLength(smooth)).toBeLessThanOrEqual(pathLength(zigzag) + 1e-9);
  });

  it('does not pull a path through the sofa', () => {
    // A straight line from the left of the sofa to the right crosses the seat.
    const left = { x: 0.40, y: 0.42 };
    const right = { x: 0.66, y: 0.42 };
    expect(roomSegmentWalkable(left, right)).toBe(false);
  });

  it('plans a walk, snaps unwalkable floor taps, and refuses the stairs', () => {
    const from = { x: ROOM_SPAWN.x, y: ROOM_SPAWN.y };
    const open = planRoomWalk(from, { x: 0.40, y: 0.74 });
    expect(open.ok).toBe(true);
    if (open.ok) {
      expect(open.snapped).toBe(false);
      expect(open.path[0]).toEqual(from);
      expect(open.path[open.path.length - 1]).toEqual({ x: 0.40, y: 0.74 });
    }

    const table = planRoomWalk(from, { x: 0.53, y: 0.58 });
    expect(table.ok).toBe(true);
    if (table.ok) {
      expect(table.snapped).toBe(true);
      const end = roomPointToCell(table.path[table.path.length - 1]!.x, table.path[table.path.length - 1]!.y);
      expect(isRoomCellWalkable(end.col, end.row)).toBe(true);
    }

    const stairs = planRoomWalk(from, { x: 0.90, y: 0.20 });
    expect(stairs).toEqual({ ok: false, reason: 'stairs' });
  });

  it('finds the nearest walkable cell from a blocked point on the table', () => {
    const near = nearestWalkableCell(0.53, 0.58);
    expect(near).toBeTruthy();
    expect(isRoomCellWalkable(near!.col, near!.row)).toBe(true);
  });

  it('takes a keyboard step along the floor and stops before stairs', () => {
    const left = walkStepToward({ x: ROOM_SPAWN.x, y: ROOM_SPAWN.y }, -1, 0, 3);
    expect(left.ok).toBe(true);
    if (left.ok) expect(left.path[left.path.length - 1]!.x).toBeLessThan(ROOM_SPAWN.x);

    const intoStairs = walkStepToward({ x: 0.885, y: 0.42 }, 0, -1, 8);
    if (intoStairs.ok) {
      const end = intoStairs.path[intoStairs.path.length - 1]!;
      expect(end.y).toBeGreaterThan(0.26);
    } else {
      expect(intoStairs.reason).toBe('stairs');
    }
  });

  it('resolves facing the way the world actor does: vertical wins ties', () => {
    expect(resolveRoomFacing(1, 0)).toBe('right');
    expect(resolveRoomFacing(-1, 0)).toBe('left');
    expect(resolveRoomFacing(0, -1)).toBe('up');
    expect(resolveRoomFacing(0, 1)).toBe('down');
    expect(resolveRoomFacing(1, 1)).toBe('down');
    expect(resolveRoomFacing(2, -1)).toBe('right');
    expect(idleFrameForFacing('down')).toBe(0);
    expect(idleFrameForFacing('up')).toBe(1);
    expect(idleFrameForFacing('left')).toBe(2);
    expect(idleFrameForFacing('right')).toBe(3);
  });
});

describe('Moonlit Room upper floor', () => {
  afterEach(() => setRoomFloor('ground'));

  it('keeps the upper spawn, furniture approaches and stairs on the right cells', () => {
    setRoomFloor('upper');
    const spawn = roomPointToCell(0.50, 0.74);
    expect(isRoomCellWalkable(spawn.col, spawn.row), 'upper spawn').toBe(true);
    for (const id of ['bed', 'dresser', 'telescope'] as const) {
      const approach = roomHotspotApproach(id, 'upper');
      expect(approach, `${id} approach exists`).toBeTruthy();
      const cell = roomPointToCell(approach!.x, approach!.y);
      expect(isRoomCellWalkable(cell.col, cell.row), `${id} approach is walkable`).toBe(true);
      const path = findRoomCellPath(spawn, cell);
      expect(path, `path to ${id}`).toBeTruthy();
    }
    const down = roomPointToCell(0.72, 0.62);
    expect(roomCellKind(down.col, down.row)).toBe(ROOM_CELL.stairs);
  });

  it('restores the ground layout when switching back', () => {
    setRoomFloor('upper');
    setRoomFloor('ground');
    const stair = roomPointToCell(0.90, 0.20);
    expect(roomCellKind(stair.col, stair.row)).toBe(ROOM_CELL.stairs);
    const bedCell = roomPointToCell(0.26, 0.40);
    expect(isRoomCellWalkable(bedCell.col, bedCell.row)).toBe(true);
  });
});

describe('Moonlit Room overlay pad (option C)', () => {
  it('centres the room when the below panel is closed, and keeps that offset if the panel fits', () => {
    // 390×844: overlay padding 26+26, room ~250.
    const avail = 844 - 52;
    const room = 250.4;
    const closed = stageOverlayPadTop(avail, room, 0);
    expect(closed).toBeCloseTo((avail - room) / 2, 6);
    const open = stageOverlayPadTop(avail, room, 212.4);
    expect(open).toBeCloseTo(closed, 6);
    expect(open + room + 212.4).toBeLessThanOrEqual(avail);
  });

  it('nudges the room up on a short screen when the panel would be clipped', () => {
    const avail = 400;
    const room = 250;
    const below = 212;
    const pad = stageOverlayPadTop(avail, room, below);
    expect(pad).toBe(0);
    expect(pad + room + below).toBeGreaterThan(avail); // still overflows; caller may scroll
    const tight = stageOverlayPadTop(500, 250, 212);
    expect(tight).toBe(38);
    expect(tight + 250 + 212).toBe(500);
  });

  it('returns 0 for empty measurements', () => {
    expect(stageOverlayPadTop(0, 250, 0)).toBe(0);
    expect(stageOverlayPadTop(800, 0, 0)).toBe(0);
  });
});
