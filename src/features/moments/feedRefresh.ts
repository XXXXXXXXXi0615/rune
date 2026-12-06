import type { MomentPost } from './domain';

/** Pull distance (px) the user must reach before release triggers a refresh. */
export const PULL_REFRESH_THRESHOLD = 64;
/** Maximum visual travel of the pull indicator. */
export const PULL_REFRESH_MAX = 112;
/** Scroll offset (px) under which the reader counts as "at the top" and sees new posts directly. */
export const FEED_TOP_TOLERANCE = 96;

export type PullPhase = 'idle' | 'pulling' | 'armed' | 'refreshing';

/** Rubber-band resistance: travel grows sub-linearly with finger movement, capped at max. */
export function pullTravel(fingerDelta: number, max = PULL_REFRESH_MAX): number {
  if (fingerDelta <= 0) return 0;
  return Math.round(max * (1 - Math.exp(-fingerDelta / (max * 1.6))));
}

export function pullPhaseFor(travel: number, refreshing: boolean): PullPhase {
  if (refreshing) return 'refreshing';
  if (travel <= 0) return 'idle';
  return travel >= PULL_REFRESH_THRESHOLD ? 'armed' : 'pulling';
}

/** Posts present now that the reader had not seen when they last stood at the top. */
export function unseenPostIds(posts: readonly MomentPost[], seen: ReadonlySet<string>): string[] {
  return posts.filter((post) => !seen.has(post.id)).map((post) => post.id);
}

export function newPostsLabel(count: number): string {
  return `有 ${count} 則新貼文`;
}
