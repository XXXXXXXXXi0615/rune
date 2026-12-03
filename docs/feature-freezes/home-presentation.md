# Home Presentation Freeze

Status: **FROZEN**  
Effective: 2026-08-25

The mobile-only Home presentation is closed. Do not change its layout, spacing,
control ownership, visual hierarchy, or interaction arrangement without an
explicit Home reopen request.

## Frozen contract

- Top status hierarchy: centered Route Status Island with theme and avatar controls; no detached Home Usage/clock orb.
- Flow Day Clock: canonical 2 x 2 geometry and existing time/Gan-Zhi semantics.
- Launcher: canonical registry order, four columns, fixed tile/label geometry, unique 24 x 24 SVG metaphors.
- Launcher dark material: Home-scoped translucent neutral tiles.
- Photo Wall: canonical store/persistence, board dimensions, size selector, empty-state CTA and non-empty FAB flow.
- Dock: geometry, scale, collapse behavior and persistence.
- Shell: `.app-main` remains the sole vertical scroll owner; MobileShellOverlay remains canonical.
- CLAWD: runtime, drag and safe-region algorithms remain untouched.

## Reopen condition

Only an explicit user request that names Home presentation or one of the frozen
surfaces above may reopen this contract. API Usage work does not implicitly
reopen Home.

## Required regression

```bash
npx playwright test e2e/home-launcher-visual-closure.spec.ts e2e/home-clock-mobile-2x2.spec.ts e2e/mobile-launcher-dock-final.spec.ts e2e/mobile-status-island.spec.ts --project=chromium --project=webkit
npm exec tsc -- --noEmit
npm run test -- --run
npm run build
```

## Named amendment — W1 Weather Strip (2026-11-29)

Owner approved the W1 Home Weather B strip (lightweight information row) under the Home clock.
Scope: `src/components/home/HomeWidgetStack.tsx` renders `HomeWeatherStrip` immediately after
`MoonGlassClock` inside the clock widget shell; new production module
`src/features/weather/` (service/codes/rain rule/session) and
`src/components/home/HomeWeatherStrip.tsx/.css`.

The clock component (`MoonGlassClock`) and its internal time/date/lunar/Gan-Zhi/solar-term
typography and geometry are untouched. Other Home widgets, Header, Dock, wallpaper and the
global Theme owners are untouched. The strip is information-layer only; it does not create a
second Daily Status surface. The prototype controller and synthetic fixture UI are not
imported by production.

Weather selection is session-local (no Store, no storage key); the existing in-memory
10-minute forecast cache / 5-minute geocoding cache and request dedup are reused. No new
production schema is introduced by this amendment.

Acceptance: `e2e/home-weather-production.spec.ts` (Chromium/WebKit) and the opt-in live spec;
see `docs/reports/rune-home-weather-production.md`.
