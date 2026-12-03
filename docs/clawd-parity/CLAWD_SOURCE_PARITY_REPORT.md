# CLAWD Source Parity Report

## Evidence lock

- Reference: `rullerzhou-afk/clawd-on-desk`
- Commit: `bca6a8d3f275df25d620367651502c6817a0c13b` (2026-08-16)
- Package: `clawd-on-desk@0.15.0`
- License: `AGPL-3.0-only`; `NOTICE` additionally attributes the completion sound to Freesound/CC0 and Lobe icons to MIT. The audited NOTICE does not separately establish provenance for every CLAWD character SVG.
- Truth order: source at the locked commit, then `docs/guides/state-mapping.md`, then README. No upstream source or asset was copied into Lunartide.

## Runtime states

| State | Entry / asset | Exit | Priority | Timing / sessions |
|---|---|---|---:|---|
| idle | no live activity / `clawd-idle-follow.svg` | any activity, idle animation, sleep | 1 | persistent |
| thinking | prompt or source-specific compact / `clawd-working-thinking.svg` | tool/completion/end | 2 | min 1s; persistent session state |
| working | tool / tier asset | post-tool/end/higher state | 3 | min 1s; 1 live=`typing`, 2=`headphones`, 3+=`building` |
| juggling | live subagent / tier asset | last subagent stops | 4 | 1 child=`headphones`, 2+=`juggling`; restores parent prior state |
| carrying | worktree create / `clawd-working-carrying.svg` | timer then dominant state | 4 | 3s one-shot |
| attention | successful Stop / `clawd-happy.svg` | timer then dominant state | 5 | 4s one-shot |
| sweeping | PreCompact / `clawd-working-sweeping.svg` | later event or timer | 6 | min 5.5s; auto-return 300s |
| notification | permission/user input/general notification / `clawd-notification.svg` | timer then dominant state | 7 | 5s one-shot; permission lock can force it |
| error | tool/stop/API failure / `clawd-error.svg` | timer then dominant state | 8 | 5s one-shot |
| sleeping | inactivity sequence / `clawd-sleeping.svg` | pointer or runtime event | 0 | presentation substates: yawning, dozing, collapsing, sleeping, waking |

`roam` has priority 1 and `dizzy` is a presentation reaction, but neither is an agent event state requested by the mapping contract. Update-check visuals may override only when their priority beats the dominant session.

## Arbitration contract

Sessions live in an insertion-ordered `Map` capped at 20, with eight recent events. Headless and superseded local-Codex sessions are excluded. Compare exact priority `error 8 > notification 7 > sweeping 6 > attention 5 > carrying/juggling 4 > working 3 > thinking 2 > idle/roam 1 > sleeping 0`; replacement uses strictly `>` so equal-priority ties retain the first eligible session. Permission lock forces notification. SessionEnd removes the session; subagent-scoped end behaves as SubagentStop.

Stale decisions use `max(updatedAt, ackedAt)`: generic session 10m, working-like 5m, detached idle 30s. Local Codex/OpenCode working-like has a 20m floor. A reachable live source may be demoted to idle; dead/unreachable/no-source sessions are deleted. Codex Stop probes process exit after 1/3/8/15s. Startup recovery is bounded to 5m and does not sleep over recovered active work.

## Animation, sleep, and eyes

The current CLAWD theme is SVG-owned; the renderer also supports GIF/APNG/WebP. Asset swaps preload and use a 3s load fallback. Behavioral completion is timer/theme-metadata driven, not a generic DOM `animationend` contract; interruption resolves through state priority and the dominant session. Lunartide's planner instead selects local GIF/WebP expressions and timed movement plans, without upstream session/event arbitration, mini, sleep sequence, click aggregation, or eye-part transforms.

Sleep: after 20s stillness choose one idle animation (look 6.5s, bubble 13.5s, reading 14s); at 60s schedule yawning (3s), then dozing; at 10m total stillness enter collapse then sleep. Pointer movement wakes dozing through a 350ms smooth wake and deep sleep through `waking` (1.5s). Runtime activity interrupts passive sleep. `collapseDuration` is absent in this theme and therefore source-normalizes to zero; transition correctness depends on the state implementation's immediate/fallback path, an upstream contract worth pinning in tests.

Eye tracking maps screen cursor from the configured eye origin (`.489`, `.756`), normalizes/clamps displacement to 3 SVG units, applies body displacement at `.33`, shadow stretch `.15` and shift `.3`. It is enabled only for idle, dozing, mini-idle and disabled during custom idle animations/reactions/non-tracking states. It is visually valuable but should be ported only after event/state parity, with Reduced Motion and asset-ID capability gates.

## Lunartide boundary

The mounted chain is `AppShell -> CompanionPetHost -> idleBehaviorPlanner/PetSafeRegionResolver`. It uses `public/assets/checkin-pet`, not the dormant CLAWD library as an upstream-compatible runtime. Phase 0 changed documentation only. Clock Perch is a Lunartide placement/safe-region concept, not found as an upstream clawd-on-desk state or event; keep it presentation-only and subordinate to the canonical local resolver.

