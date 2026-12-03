# CLAWD Click Reaction Contract

| Gesture | Exact behavior |
|---|---|
| single click | reveals session HUD; no character reaction |
| double click | clicks aggregated in 400ms; left/right half selects `clawd-react-left.svg` or `clawd-react-right.svg` for 2500ms, except a 50% random annoyed branch (`clawd-react-annoyed.svg`, 3500ms) |
| rapid 4+ click | waits the aggregation window, randomly selects `clawd-react-double.svg` or `clawd-react-double-jump.svg`, 3500ms |

Eligibility is checked when the timer fires: state must be idle, DND off, and no reaction active. Movement beyond 3px is a drag and does not count as click. Drag and external state change cancel the reaction; hover has no separate cancellation rule. Eye/cursor following pauses during reaction and resumes afterward; the runtime then resolves the current dominant state. There is no explicit cooldown beyond the reaction's `isReacting` duration and the 400ms aggregation window. “Repeated poking” is only the per-double-click 50% annoyed random branch: no counter, escalation ladder, or secret asset was found. Unsupported/not found: persistent poke count, deterministic hidden-reaction threshold, hover-cancel contract.

