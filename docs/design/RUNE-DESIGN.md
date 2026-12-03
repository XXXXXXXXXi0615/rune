# Rune Design Constitution

Status: canonical for new UI and deliberate migrations. This document supersedes the visual direction in the legacy root `DESIGN.md`, which describes an unrelated Claude/Anthropic reference system. It does not silently reopen frozen features.

## 1. Visual theme and atmosphere

Rune is a warm, private celestial workspace: cream, pearl and warm beige form the floor; dusty blush and muted cocoa provide human warmth; pale amber gold marks precious moments; icy moon blue supplies clarity. Depth is quiet and tactile, never sterile or showroom-like.

## 2. Color roles

- Canvas: cream/pearl, not pure white or cool system gray.
- Content surface: calm, mostly opaque warm paper.
- Control surface: lightly translucent only when context behind it is useful.
- Primary accent: contextual Rune accent; never default Apple blue.
- Dusty blush: emotional or intimate emphasis, not error.
- Muted cocoa: text, dividers and grounded depth.
- Pale amber gold: reward, orbit and precious-state emphasis.
- Icy moon blue: focus, information and lunar clarity.
- Semantic success, warning, error and destructive colors must remain distinguishable from brand decoration.

## 3. Typography

Use the existing user-configurable typography owner. `--font-display` and `--font-body` remain writable by Appearance settings. Rune's handwritten wordmark is brand artwork, not a substitute UI font. The frozen Sidebar keeps its Huninn single-400 contract. Do not introduce SF typography as a Rune identity.

## 4. Surface material

Three layers exist: page canvas, opaque content surface, functional glass. Glass communicates control/elevation and background relationship; it is not decoration to spread across every card. Text-heavy and repeated content uses calmer opaque surfaces.

## 5. Orb and circular grammar

Circles mean locus, launch, status, celestial object or compact direct action. Rune Orb, Moon Orb and utility orbs must preserve their canonical owners. Do not make every icon button an orb. Orbs need one clear action, a 44px hit region, visible focus and immediate press response.

## 6. Cards and floating windows

Cards group content without pretending to float. Floating windows must justify elevation through movement, temporary utility or cross-page persistence. Use border, shadow and opacity proportionally; a content card must not inherit popover glass by convenience.

## 7. Navigation

Navigation derives from the canonical module registry and existing preferences. Never add a second registry or route owner. Placement stays predictable across sessions and breakpoints. The frozen Sidebar and Dock are not reopened by this constitution.

## 8. Rune character usage

Rune character art may react, guide or soften empty states. It must not replace labels, status truth or accessible names. Decorative art is `aria-hidden`/empty-alt; semantic information remains text. Asset selection runs through the existing brand/character owners.

## 9. Pixel World boundary

Pixel World may use authored pixel motion, game feedback and denser fantasy grammar inside its boundary. Its pixels, bounce and reward language must not leak into ordinary productivity surfaces. This phase does not redesign Pixel World.

## 10. Light and dark rules

Light mode stays warm, pearled and readable. Dark mode is moonlit cocoa/navy rather than pure Apple black by default. Both modes retain semantic contrast, borders and visible focus. Translucency must be tested over real wallpapers; opacity is increased whenever legibility depends on the background.

## 11. Responsive rules

Design mobile-first at 390px and verify 430px. Do not scale typography to satisfy touch size: expand wrappers and spacing. Desktop hover is additive; it cannot be the only state cue. Layout may reflow, but action names, order and ownership remain predictable.

## 12. Safe regions

Respect device insets, the canonical mobile dock reservation, active overlays, keyboard viewport and registered pet-safe regions. A visual gap is not automatically an interactive safe region. Floating UI must not cover primary controls at 390/430px.

## 13. Do / don't

Do use immediate pressed feedback, restrained motion, proportional confirmation, direct manipulation and stable placement. Do reuse canonical tokens and shared primitives.

Do not copy Apple branding, Apple blue, product layouts, system screens or wholesale SF visual identity. Do not glass every card, scatter raw durations, hide essential actions behind hover, or create parallel stores/registries.

## 14. Inspiration boundary

Apple informs tactile press response, functional glass, predictable control placement, direct manipulation, touch geometry, restrained motion and feedback proportional to action. Rune owns palette, atmosphere, celestial/orb grammar, wordmark, characters, Pixel World and business ownership.

## 15. Agent implementation rules

1. Read this file plus `RUNE-INTERACTION.md`, `RUNE-MOTION.md` and `RUNE-COMPONENTS.md` before UI work.
2. Audit the canonical owner, consumers, persistence, routes and feature freezes first.
3. Prefer tokens and shared primitives; a page-local exception needs a documented reason.
4. Never migrate a frozen surface without its explicit reopen condition.
5. Validate keyboard, focus, reduced motion, light/dark, 390/430px overflow and runtime errors in proportion to scope.
6. Preserve existing business/state ownership. A design-system migration is presentation-only unless separately authorized.

## 16. Visual Reference Fidelity & Owner Design Authority

Owner-designated **TARGET** images and videos define the implementation and acceptance intent. **CURRENT** describes the reported state, **INSPIRATION** suggests ideas, **BEFORE** records the measured pre-change state and **AFTER** records the implemented state. Confirm which label applies before treating an ambiguous reference as a target.

Measure and preserve layout geometry, typography, color and material, transparency, layer order, relative placement, decoration and artwork, interaction structure and specified motion. Record the regions requiring close fidelity and the allowed responsive adaptations. Resolve deliberate overlaps through container, stacking and layout analysis. Any change to the target, including simplification, replacing glass with a solid surface, moving or hiding information, or substituting a different design, requires explicit Owner review.

Preserve usable controls, focus, touch and accessibility. For conflicts with data integrity, security, accessibility, browser constraints or applicable Frozen contracts, document the exact conflict and smallest deviation for Owner decision. A TARGET does not reopen a Frozen owner. Follow the named Reopen and file whitelist.

Verify matched viewport, shell width, content and theme with labeled TARGET / BEFORE / AFTER evidence. Compare layout bounds, typography, contrast, material, layering, content completeness and interactions. Cover designated Light and Dark targets separately, with functional regressions and uncropped evidence of the affected surface. Mark missing coverage explicitly. Record Owner acceptance before declaring VISUAL ACCEPTED.
