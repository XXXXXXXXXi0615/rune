import { swipeDecision } from './swipe';
/** Positive drag reveals the previous folder; never wrap across either edge. */
export function folderSwipeTarget(index: number, count: number, dx: number, velocity: number, width: number): number {
  const decision = swipeDecision(dx, velocity, width);
  return decision ? Math.max(0, Math.min(count - 1, index + (decision === 'known' ? -1 : 1))) : index;
}
export function rubberBandFolder(dx: number, index: number, count: number, width: number): number {
  return (index === 0 && dx > 0) || (index === count - 1 && dx < 0) ? dx / (1 + Math.abs(dx) / Math.max(1, width) * 4) : dx;
}
export function singleFolderTargets(width: number, height: number, count: number, selected: number, fraction = .96, stageOne = false, viewportWidth = width) {
  const folderWidth = stageOne ? Math.min(viewportWidth*.7,300,width*.96) : Math.min(width * fraction, 380, fraction <= .78 ? Math.max(180,height - 100) : 10000), top = stageOne ? (height-(folderWidth*.81+56))/2-folderWidth*.09 : (height - folderWidth) / 2 - folderWidth * .07;
  return { width: folderWidth, captionTop:top+folderWidth*.9+12,dotsTop:top+folderWidth*.9+48, items: Array.from({ length: count }, (_, i) => ({ transform: `translate3d(${-folderWidth / 2 + (i - selected) * width * 1.06}px,${top}px,0) rotate(0deg) scale(1)`, opacity: 1, z: i === selected ? 100 : 10 })) };
}
