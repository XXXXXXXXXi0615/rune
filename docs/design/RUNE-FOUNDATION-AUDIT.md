# Rune Tactile Foundation Audit

Audit date: 2026-09-08. Scope: static repository audit before any page migration. Counts are directional because generated/legacy CSS and dormant source coexist in the dirty worktree.

## Existing primitives

- `src/styles/tokens.css`: global color, surface, spacing, radius, typography, motion and glass aliases; currently carries conspicuous iOS-neutral/blue values that conflict with the requested Rune identity.
- `src/components/ui/AppPrimitives.tsx` plus `src/themes/tide-island.css`: Button, Input, Select, Switch, Checkbox, Card, Dialog, Sheet, Accordion and Tabs. Useful keyboard/focus foundations exist, but the preset owns much of their styling.
- `UniversalSheet`, date/time pickers, `IOSSwitch`, many feature-local sheets/dialogs/popovers and several orb implementations duplicate overlay/control behavior.
- Framer Motion is installed but imported in only a few sources; CSS animation is dominant.

## Findings

| Area | Evidence | Finding |
|---|---:|---|
| Native buttons | ~2,233 JSX occurrences | migration surface is large; no bulk replacement |
| Motion | ~1,184 transitions; 342 keyframes | raw duration/easing vocabulary is highly fragmented |
| Glass | ~674 backdrop-filter declarations | glass is frequently page-local and often applied to content cards |
| Focus | 100 CSS files | present in pockets, not guaranteed per control |
| Pressed state | 67 CSS files | many clickable controls expose hover without an explicit active state |
| Reduced motion | 105 files | meaningful coverage, but far below all animated files |
| Elevation | ~1,339 box-shadows; 602 z-index declarations | no reliable small shared elevation/layer scale |
| Motion library | 3 Framer Motion import files | CSS is the actual canonical migration seam |

## Duplicated page-local patterns

Chat, Memory, Subscription, Diet, Period, Calendar, Inspiration, Settings, Focus and Usage each define their own modal/sheet/popover geometry. Switches and segmented controls exist as `AppSwitch`/`AppTabs`, `IOSSwitch`, theme switches and page-local tab rows. Rune Utility, TideActionOrb and other orb surfaces use separate press/elevation vocabularies.

## Controls below touch contract

Static candidates include 20–42px close/menu/action buttons in `LunartideMemoryPage.css`, `GachaMachineWindow.css`, `GachaCollectionWindow.css`, `ChatEngine.css`, `ChatWorkspace.css`, `Subscriptions.module.css`, `ObjectMemoryPage.css`, and `TideRail.css`. Some may sit inside larger wrappers; each needs runtime geometry verification at 390/430 before modification. The frozen Login Gate also has 42px actions, but it must not be changed without reopening its freeze.

## Glass misuse candidates

TIDEWATCH summary/dashboard content cards, Focus settlement content, several Home widgets and other repeated content surfaces combine translucent backgrounds with blur even when context-through-surface has no functional value. Audit them per feature; do not globally remove blur.

## Missing state candidates

Many CSS rules implement `:hover` and `:focus-visible` without `:active`; compact menu/close buttons are the highest-value audit target. Some page-local dialogs have Escape but no focus containment/return (`UniversalSheet` is one example). Loading semantics are uncommon outside `AppButton`.

## Candidate shared migrations

Start with unfrozen compact close/menu buttons, utility popovers and simple binary switches. Defer complex forms, drag surfaces, Chat, Dock, Sidebar, Rune Login Gate and Pixel World. Preserve each feature's canonical state and commit seam.

## Native feedback boundary

Capacitor core plus Android/iOS shells are present. There is no Capacitor Haptics package or canonical bridge. Existing `navigator.vibrate` utilities are fragmented, so native haptics remain documentation-only until a separately approved bridge exists.
