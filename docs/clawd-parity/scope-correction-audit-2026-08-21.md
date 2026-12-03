# CLAWD Scope Correction Audit — 2026-08-21

## Upstream pin and license boundary

- Reference: `rullerzhou-afk/clawd-on-desk`
- Audited commit: `e4961f2568d5fdb5e3365597e6b050fae76f61ae` (2026-08-21)
- Code license: AGPL-3.0.
- Artwork contract: `assets/LICENSE` says artwork is excluded from the code license, is All Rights Reserved, and may not be copied, modified, distributed, or used outside personal use of Clawd on Desk without permission.
- Decision: no upstream binary GIF/SVG was imported. Importing those files would create an unresolved artwork permission issue; copying upstream code would introduce AGPL obligations. Lunartide retains its existing production-approved `abderrahimghazali/clawd-pet@b208f0c` MIT SVG family.

## Reference inventory and production decision

| Semantic ID | Upstream filename | Upstream state | Existing Lunartide approved equivalent | Upstream license/provenance | Production approved | Manual preview | Runtime only |
|---|---|---|---|---|---|---|---|
| idle | clawd-idle.gif | idle | clawd-idle-living.svg | clawd-on-desk@e4961f2, artwork ARR | No import; MIT equivalent retained | Yes | No |
| idle-reading | clawd-idle-reading.gif | idle random | none | same | No | No | No |
| thinking | clawd-thinking.gif | thinking | clawd-working-thinking.svg | same | No import; MIT equivalent retained | Yes | No |
| typing | clawd-typing.gif | working | clawd-working-typing.svg | same | No import; MIT equivalent retained | Yes | No |
| headphones-groove | clawd-headphones-groove.gif | working / one subagent | clawd-music.svg | same | No import; MIT equivalent retained | Yes | No |
| building | clawd-building.gif | working 3+ | clawd-working-building.svg | same | No import; MIT equivalent retained | Yes | No |
| juggling | clawd-juggling.gif | juggling 2+ | clawd-working-juggling.svg | same | No import; MIT equivalent retained | Yes | No |
| error | clawd-error.gif | error | clawd-error.svg | same | No import; MIT equivalent retained | Yes | No |
| happy | clawd-happy.gif | attention | clawd-happy.svg | same | No import; MIT equivalent retained | Yes | No |
| notification | clawd-notification.gif | notification | clawd-notification.svg | same | No import; MIT equivalent retained | Yes | No |
| sweeping | clawd-sweeping.gif | sweeping | clawd-working-sweeping.svg | same | No import; MIT equivalent retained | Yes | No |
| carrying | clawd-carrying.gif | carrying | clawd-working-carrying.svg | same | No import; MIT equivalent retained | Yes | No |
| sleeping | clawd-sleeping.gif | sleeping | clawd-sleeping.svg | same | No import; MIT equivalent retained | Yes | No |
| mini-idle | clawd-mini-idle.gif | mini default | clawd-idle-living.svg normalized mini | same | No import; MIT equivalent retained | Yes | No |
| mini-peek | clawd-mini-peek.gif | mini hover | clawd-peeking.svg | same | No import; MIT equivalent retained | Yes | No |
| mini-alert | clawd-mini-alert.gif | mini notification | clawd-notification.svg normalized mini | same | No import; MIT equivalent retained | Yes | No |
| mini-happy | clawd-mini-happy.gif | mini complete | clawd-happy.svg normalized mini | same | No import; MIT equivalent retained | Yes | No |
| click-annoyed | clawd-react-annoyed.gif | repeated poke | clawd-angry.svg | same | No import; MIT equivalent retained | Yes | No |
| click-double-jump | clawd-react-double-jump.gif | double click | clawd-surprised.svg / clawd-dizzy.svg | same | No import; MIT equivalents retained | Yes | No |

## Lunartide ownership

- One render owner: `AppShell -> ReadyGate -> CompanionPetHost`.
- One approved animation catalog: `CLAWD_ANIMATION_CATALOG` in `productionClawdAssetManifest.ts`.
- Settings and quick palette both consume that catalog.
- Manual preview is an ephemeral browser event consumed by the already-mounted host. It does not update `ClawdRuntimeController`, agent activity, or persisted expression state. At expiry, the host renders the latest derived runtime asset.
- `checkinPetAssets.ts` remains for Check-in and legacy expression typing/fallback compatibility, but no longer owns the CLAWD quick palette.
