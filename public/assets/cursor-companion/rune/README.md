# Rune Cursor Companion V1 — asset record

## Approved source

| | |
|---|---|
| File | RuneCursorCompanionIdle.png |
| Delivered by | Owner (approved visual reference for Rune Cursor Companion V1) |
| Dimensions | 1254 × 1254 px |
| Format | PNG, 8-bit/channel RGBA (colour type 6), non-interlaced |
| Bytes | 794,841 |
| SHA-256 | 8c8d80c58f465fbe5f28cd22c7819d49313b28f6c4482ecbfbc37f2f93e88b03 |

This file is copied byte-for-byte from the owner-supplied image. It is **not**
re-encoded, recoloured, redrawn, or background-cleaned. The attached preview and
this copy have the same SHA-256.

## Phase 1 validation results

- **Alpha / background:** true alpha channel. All four corner pixels are
  alpha = 0. The transparent background contains 1,096,198 fully transparent
  pixels (69.7% of the canvas); there is **no opaque black or white background**
  and zero fully opaque black pixels. The character body is mostly alpha = 253
  with anti-aliased edges; this is an export characteristic, not a background.
- **Transparent margins:** at alpha >= 8 the visible content bounding box is
  x = 272..983, y = 110..1191 (712 × 1082 px). Margins are 272 px left, 270 px
  right, 110 px top, and 62 px bottom.
- **Ghost pixels:** 18,150 source pixels have alpha 1–2. They are visually
  invisible, are not an opaque background, and are left untouched in the
  canonical original. The runtime crop starts at alpha >= 8 to avoid carrying
  a huge invisible margin.
- **Edge quality / clipping:** the entire visible character (hair top through
  feet) is inside the canvas; no hair, earring, chained detail, or shoe is
  clipped. The runtime derivatives are produced with a premultiplied-alpha area
  filter to avoid dark/white fringes.
- **Readability evidence:**
  docs/reports/evidence/rune-cursor-companion-v1/rune-cursor-companion-readability-48-52-64.png
  shows the sprite at the actual runtime display heights 48 / 52 / 64 px on dark
  and light surfaces.
- **No replacement artwork was generated.** V1 uses exactly this static idle
  image. No blink, walk, click, hover, sleep, or sprite-sheet animation is
  present.

## Runtime derivatives

The crop is exactly the visible content bbox: x = 272..984, y = 110..1192
(exclusive right/bottom) → 712 × 1082 px. The 1x derivative is the display
raster for the default 52 px visual height.

| Derivative | Pixel size | Bytes | SHA-256 |
|---|---|---|---|
| RuneCursorCompanionIdle.runtime-1x.png | 34 × 52 | 4,261 | 9887292151273b09a67d1ed1ac966be66e931765c596c61ff34dbd46ef26a8b5 |
| RuneCursorCompanionIdle.runtime-2x.png | 68 × 104 | 14,759 | 41abd6be4c4b187e171083a5fdef9aa6f8d0b40241e274fa09266a26e5c3b825 |
| RuneCursorCompanionIdle.runtime-3x.png | 103 × 156 | 30,999 | 62d6c2ec1421127c299e490b655f1183d4db37e0725446186f4f746a2a807361 |

The 1x/2x/3x files are selected through srcSet so the browser can use the
appropriate density. No canonical Rune sprite, Rune Room character asset, or
animation atlas is touched or overwritten.

## Runtime component

- Component: src/components/cursor/RuneCursorCompanion.tsx
- Styles: src/components/cursor/RuneCursorCompanion.css
- Geometry/data: src/features/cursor/runeCursorCompanionGeometry.ts
- Preference: src/features/cursor/useRuneCursorCompanionStore.ts
- AppShell integration: src/components/layout/AppShell.tsx
- Toggle: Rune Stash → Cursor Library (src/components/stash/CursorLibrary.tsx)
