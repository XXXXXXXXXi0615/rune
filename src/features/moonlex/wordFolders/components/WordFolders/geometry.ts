export function fanTargets(width: number, height: number, count: number, expanded: number, highlight: number) {
  const w = Math.min(width * .52, 270), spread = width * (width < 560 ? .085 : .08); let rank = 0;
  return { width: w, items: Array.from({ length: count }, (_, i) => {
    const active = i === expanded, rest = i - (count - 1) / 2, slot = expanded >= 0 && !active ? rank++ - (count - 2) / 2 : rest;
    const scale = active ? Math.min(1.5, (width - 28) / (w * .84)) : expanded < 0 && i === highlight ? 1.025 : 1;
    const x = active ? 0 : slot * spread * (expanded >= 0 ? .85 : 1);
    let y = expanded >= 0 ? active ? height * .42 - w * .42 : height - w * .93 - 24 : Math.max(18, (height - w * .9) * .3) + Math.abs(rest) * w * .025;
    if (expanded < 0 && i === highlight) y -= w * .07;
    return { transform: `translate3d(calc(-50% + ${x}px),${y}px,0) rotate(${active ? 0 : slot * (width < 560 ? 6 : 8) * (expanded >= 0 ? .65 : 1)}deg) scale(${scale})`, opacity: expanded >= 0 && !active ? .23 : 1, z: active ? 100 : 10 + i };
  }) };
}

const COLLAGE_LAYOUT = [
  { x: -.56, y: 0, rotation: -7, scale: 1, z: 12 },
  { x: .50, y: .05, rotation: 5, scale: .96, z: 14 },
  { x: -.52, y: .52, rotation: 4, scale: .98, z: 17 },
  { x: .56, y: .57, rotation: -6, scale: 1, z: 16 },
  { x: -.56, y: 1.04, rotation: -3, scale: .97, z: 22 },
  { x: .49, y: 1.08, rotation: 7, scale: .99, z: 21 },
] as const;

/** Stable two-column, three-row GF-08 collage. No random placement or persistence. */
export function collageTargets(width: number, height: number, count: number, expanded: number, highlight: number) {
  const narrow = width < 560;
  const w = Math.min(width * (narrow ? .36 : .34), narrow ? 168 : 220);
  const baseY = Math.max(2, (height - w * 2.08) / 2);
  let rank = 0;
  return { width: w, items: Array.from({ length: count }, (_, i) => {
    const active = i === expanded;
    if (expanded >= 0) {
      const scale = active ? Math.min(1.5, Math.max(1.12, (height - 260) / (w * .51)), (width - 28) / (w * .84)) : 1;
      const slot = active ? 0 : rank++ - (count - 2) / 2;
      const x = active ? 0 : slot * width * .055;
      const y = active ? height - 24 - w * (1.05 - .155 * scale) : height - w * .88 - 24;
      return { transform: `translate3d(calc(-50% + ${x}px),${y}px,0) rotate(${active ? 0 : slot * 4}deg) scale(${scale})`, opacity: active ? 1 : .2, z: active ? 100 : 6 + i };
    }
    const pose = COLLAGE_LAYOUT[i] ?? COLLAGE_LAYOUT[i % COLLAGE_LAYOUT.length]!;
    const lifted = i === highlight;
    const x = pose.x * w;
    // Keep the owned hit area under a stationary pointer. Raising an overlapped
    // folder by translating it could move its only exposed edge away before
    // pointerdown (notably in WebKit). Scale + z-order still provide the lift.
    const y = baseY + pose.y * w;
    const scale = pose.scale * (lifted ? 1.045 : 1);
    return { transform: `translate3d(calc(-50% + ${x}px + var(--mlx-drag-x,0px)),calc(${y}px + var(--mlx-drag-y,0px)),0) rotate(${pose.rotation}deg) scale(${scale})`, opacity: 1, z: lifted ? 90 : pose.z };
  }) };
}
