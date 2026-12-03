# CLAWD Asset Inventory

All upstream runtime files below are SVGs under `themes/clawd/assets/` at the locked commit; the theme viewBox is `-15 -25 45 45`. Timing is runtime-owned unless noted.

| Role | Files | Lifecycle |
|---|---|---|
| agent core | `clawd-idle-follow`, `clawd-working-thinking`, `clawd-working-typing`, `clawd-headphones-groove`, `clawd-working-building`, `clawd-working-juggling` | loop/persistent |
| one-shot states | `clawd-happy`, `clawd-error`, `clawd-notification`, `clawd-working-sweeping`, `clawd-working-carrying` | timers 4s/5s/5s/300s/3s |
| idle | `clawd-idle-look`, `clawd-idle-bubble`, `clawd-idle-reading` | finite scheduling 6.5s/13.5s/14s |
| sleep | `clawd-idle-yawn`, `clawd-idle-doze`, `clawd-collapse-sleep`, `clawd-sleeping`, `clawd-wake` | sequence; 3s yawn, 10m deep threshold, 1.5s wake |
| reaction | `clawd-react-drag`, `clawd-react-left`, `clawd-react-right`, `clawd-react-annoyed`, `clawd-react-double`, `clawd-react-double-jump`, `clawd-dizzy` | drag-held or 2.5/3.5/6s timers |
| mini | `clawd-mini-idle`, `clawd-mini-alert`, `clawd-mini-happy`, `clawd-mini-enter`, `clawd-mini-peek`, `clawd-mini-typing`, `clawd-mini-crabwalk`, `clawd-mini-enter-sleep`, `clawd-mini-sleep` | persistent or mini transition timers |
| auxiliary | `clawd-working-debugger`, completion/confirm audio | update visual / sound |

Lunartide active assets are WebP payloads with `.gif` names plus `idle-static.png` under `public/assets/checkin-pet`: idle, waving, waiting, jumping, running, running-left/right, look-left/right, failed and review. They are not byte-, format-, state-, or lifecycle-equivalent to upstream. No upstream asset was imported. README GIF examples are not treated as current theme runtime truth.

