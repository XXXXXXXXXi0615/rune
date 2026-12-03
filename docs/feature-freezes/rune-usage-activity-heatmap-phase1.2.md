# Rune Daily Status — Usage Activity Heatmap Phase 1.2 Freeze

Status: **FROZEN**  
Effective: **2026-10-16**  
Scope: presentation-only replacement of the `最近 7 天` chart inside `UsageStatusContent`

## 1. Reopened contract

This phase supersedes only §2.1 of
[`rune-usage-visual-phase1.1.md`](./rune-usage-visual-phase1.1.md): the fixed
seven-column bar rhythm is replaced by Arc UI Activity Heatmap. The radial
daily-limit ring, Boundary status, continuous-use status, Routine settings and
today usage records remain owned by their existing components and stores.

## 2. Canonical ownership

- Usage truth remains `useUsageStore` with `lunartide-usage` persistence.
- `projectUsageRecords(dailyRecords, currentSession, now)` remains the only
  projection used by the surface.
- The heatmap receives exactly the existing seven local dates, oldest first.
- Each Arc `count` is the rounded display-minute projection of that day's real
  `totalDurationMs`.
- No new store, schema, persistence key, tracking source or historical backfill
  exists.

## 3. Presentation and interaction contract

- Local Arc source lives under `src/components/arc/activity-heatmap/` and uses
  the official `motion` dependency and motion-token registry item.
- Rune bridges theme roles through `.usage-activity-heatmap`; Arc does not own
  application theme or Usage data.
- Grid semantics are `role="grid"` plus seven labelled `gridcell` elements.
- Arrow keys, Home/End, Enter/Space selection, Escape tooltip dismissal and the
  five accessible level controls retain the Arc contract.
- `prefers-reduced-motion: reduce` removes the reveal sweep and spatial glide
  without removing content or focus feedback.
- 360px, 390px and 430px layouts may scroll inside Arc's local scroller when
  required, but the document must not gain horizontal overflow.
- The UI does not offer 30/90/365-day controls while only seven real days exist.

## 4. Preserved boundaries

Unchanged: daily-limit ring, deep-night enforcement, continuous-use state,
Routine editor, today's module records, Usage store/schema/persistence,
Boundary policy, tracking lifecycle, Check-in and Hydration.

## 5. Acceptance

- `e2e/usage-activity-heatmap.spec.ts`: Chromium + WebKit × 360/390/430 ×
  Light/Dark, plus keyboard, selection, ARIA structure and Reduced Motion.
- `e2e/usage-nightwatch-glass-accordion.spec.ts`: disclosure independence and
  unchanged Usage values.
- TypeScript and production build must pass.
- Historical Phase 1.1 visual suites are retained under `e2e/retired/`; they
  describe the superseded bar chart and are not current acceptance gates.

```
RUNE DAILY STATUS
USAGE ACTIVITY HEATMAP PHASE 1.2 = FROZEN
```
