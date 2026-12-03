# CLAWD Mini Mode Contract

- Capability-gated by theme. Entry is either dragging within 30px of a left/right screen edge or the context/tray menu. The edge threshold uses one quarter of current pet width; both edges are implemented.
- The normal dimensions are retained. Mini is achieved by placing the window off-edge with theme `offsetRatio=.486`, not by inventing a fixed mini width/height. Y is clamped to the active work area.
- Drag entry slides 100ms, then plays `mini-enter`; menu entry crabwalks at `.12 px/ms`, waits 50ms, jumps in a 350ms parabola with 40px peak, preloads 300ms, then uses the SVG cycle duration or 3200ms fallback.
- Rest is `mini-idle` (or `mini-sleep` under DND). Hover changes to `mini-peek` and moves X by 25px over 200ms; leave reverses over 200ms.
- notification -> `mini-alert` 4s; attention/task completion -> `mini-happy` 4s; working/thinking/juggling -> `mini-working` when available. Return is hover-aware mini-peek/mini-idle.
- Clicking mini exits immediately via a 350ms jump. Exit restores persisted `preMiniX/preMiniY`, clamps it, and adds 100px anti-resnap clearance. `miniEdge`, pre-mini coordinates and mini position are persisted/restored. Resize, orientation, display topology and multi-monitor seams are re-resolved with hit-window clipping.
- There is no independent mini pixel dimension or separate mini store. Geometry derives from current theme size and OS work area.

