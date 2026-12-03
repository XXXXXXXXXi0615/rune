# DSH Pet Animation Pack — Attribution & Licence

This folder is a **separate, replaceable, removable** animation pack used only by the
Rune login gate pet (`src/components/login/LoginPet.tsx`). It is not part of Rune's
original art and must not be presented as an original Rune character.

## Source

- Project: **dsh-pet** — https://github.com/PC2005-cloud/dsh-pet
- Commit: `fb38ce620576f5ed3735a99536d2b1a4a9eb313f` (2026-11-17)
- WebM clips: `dsh-pet/assets/webm/` at that commit
- MOV clips (HEVC alpha): GitHub release tag **`assets-mov`** (2026-11-06),
  asset `dsh-pet-mov-assets-mov.zip`

## Character

- 「大肥魚」（鲸鱼娘）— community fan character of DeepSeek, **not** an official DeepSeek
  character and **not** a Rune original character.
- Prototype 「溟月」 by 上善无形 — https://space.bilibili.com/4456176
- DeepSeek version design by ZipZipPipe — https://space.bilibili.com/4168597

## Licence

- Repository **code**: MIT (not used by this pack).
- **Animation assets**: **CC BY-NC-SA 4.0**
  - Deed: https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans
  - Legal code: `LICENSE-CC-BY-NC-SA-4.0.txt` (also https://creativecommons.org/licenses/by-nc-sa/4.0/legalcode)

Terms that apply to this pack:

1. **Attribution** — keep the project, character authors and licence visible (this file,
   `PACK.json`, and the in-product note in the login pet settings panel).
2. **NonCommercial** — Rune is currently a private, non-commercial project. If Rune is
   ever used commercially, **remove this pack before shipping** or obtain a separate
   licence from the rights holders.
3. **ShareAlike** — if a modified version of these clips is published, it must be
   licensed under CC BY-NC-SA 4.0 as well. Upstream also asks public derivatives to link
   https://github.com/PC2005-cloud/dsh-pet.

Owner decision recorded on 2026-11-26 (decision **B**): integrate the pack under these
terms.

## What we ship

| Shipped file | Upstream | Change |
| --- | --- | --- |
| `webm/idle.webm` | `待机呼吸休闲.webm` | none (bytes identical) |
| `webm/look.webm` | `东张西望.webm` | none (bytes identical) |
| `webm/drag.webm` | `被鼠标拖拽悬空反馈.webm` | none (bytes identical) |
| `webm/react.webm` | `被吓一跳.webm` | none (bytes identical) |
| `mov/idle.mov` | `待机呼吸休闲.mov` | none (bytes identical) |
| `mov/look.mov` | `东张西望.mov` | none (bytes identical) |
| `mov/drag.mov` | `被鼠标拖拽悬空反馈.mov` | none (bytes identical) |
| `mov/react.mov` | `被吓一跳.mov` | none (bytes identical) |
| `poster/*.png` | frames of the WebM clips | extracted, downscaled to 320×180, `alpha < 8 → 0` |

No re-encoding or transcoding was performed. Exact sizes and SHA-256 for every shipped
file are in `PACK.json`.

## How to remove this pack

1. Delete `public/assets/login-pet/dsh/`.
2. In `src/components/login/LoginPet.tsx`, set `ANIMATION_PACK_ENABLED = false`
   (the pet then renders the poster-less fallback and hides itself), or delete
   `<LoginPet />` from `src/pages/AuthGate.tsx`.
3. Delete `src/components/login/LoginPet.tsx` / `LoginPet.css` for a full removal.
