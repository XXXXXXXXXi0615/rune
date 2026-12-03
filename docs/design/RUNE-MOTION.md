# Rune Motion Contract

## Intent tokens

| Intent | CSS token | Default | Use |
|---|---|---:|---|
| `motion.instant` | `--rune-motion-instant` | 80ms | press/release and tiny acknowledgement |
| `motion.quick` | `--rune-motion-quick` | 140ms | hover, border, color and compact control change |
| `motion.standard` | `--rune-motion-standard` | 220ms | selection, switch and local state transition |
| `motion.surface` | `--rune-motion-surface` | 320ms | sheet, popover and bounded surface entrance |

Springs are authored as easing curves: `--rune-spring-control` for control response and `--rune-spring-surface` for entrances. They are not permission for bounce everywhere.

## Discipline

Motion explains cause, continuity, hierarchy or state. Press feedback is small and immediate: `--rune-press-scale` plus `--rune-press-offset`. Hover lift is restricted to hover-capable precise pointers. Surface motion uses opacity plus a short spatial delta; large travel and decorative overshoot are avoided outside Pixel World.

Never introduce raw duration values in new page CSS when an intent token fits. Legacy values migrate when a surface is already in scope; this phase does not mass-rewrite them.

## Reduced motion

`prefers-reduced-motion: reduce` preserves visibility, focus, selected state and operation. Spatial transitions become effectively immediate; loading indicators may rotate slowly because they communicate ongoing work. Do not remove feedback entirely, and do not rely on animation completion to commit state.

## Audit finding

The current repository contains roughly 1,184 transition declarations and 342 `@keyframes` blocks across many raw values (`100/120/140/150/160/180/200/250/300/350ms` and multiple easings). About 105 files mention reduced motion, so coverage exists but is not systemic. Migration should begin with high-frequency shared controls and overlay entrances, not Pixel World or frozen surfaces.
