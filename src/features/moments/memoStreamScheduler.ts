export interface MemoPlacement { id: string; lane: number; x: number; width: number }
/** One ephemeral schedule, shared by all lanes. Positions never enter a store. */
export function createMemoStreamSchedule(items: { id: string; width: number }[], width: number, lanes: number) {
  const active: MemoPlacement[] = [];
  let cursor = 0;
  const laneCount = Math.min(lanes, items.length);
  const next = () => {
    for (let i = 0; i < items.length; i++) {
      const item = items[cursor++ % items.length];
      if (!active.some(p => p.id === item.id)) return item;
    }
  };
  for (let lane = 0; lane < laneCount; lane++) { const item = next(); if (item) active.push({ ...item, lane, x: 0 }); }
  return {
    advance(seconds: number) {
      for (const p of active) p.x -= Math.max(0, seconds) * 24;
      for (let i = active.length - 1; i >= 0; i--) if (active[i].x + active[i].width < -24) active.splice(i, 1);
      for (let lane = 0; lane < laneCount; lane++) {
        const tail = Math.max(0, ...active.filter(p => p.lane === lane).map(p => p.x + p.width));
        if (tail <= width - 24) { const item = next(); if (item) active.push({ ...item, lane, x: width }); }
      }
      return active.map(p => ({ ...p }));
    },
  };
}
