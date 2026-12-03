# CLAWD Source Event Matrix

Source truth at `bca6a8d3f275df25d620367651502c6817a0c13b`. “Return” means re-resolve the dominant live session unless stated otherwise.

| Source agent / event | Normalized event | State / tier | Lifetime | Return |
|---|---|---|---|---|
| Claude/Codex/Kimi SessionStart | SessionStart | idle | persistent | retained until activity/end/stale cleanup |
| all SessionEnd | SessionEnd | remove session | terminal | next dominant; child scope stops child only |
| Claude/Codex/Kimi UserPromptSubmit | UserPromptSubmit | thinking | persistent | next event |
| Claude/Codex/Kimi PreToolUse | PreToolUse | working; total live-session tier | persistent | PostToolUse or higher event |
| Claude/Codex/Kimi PostToolUse | PostToolUse | thinking | persistent | next event |
| all PostToolUseFailure | PostToolUseFailure | error | one-shot 5s | dominant state |
| Claude/Codex/Kimi Stop | Stop | attention | one-shot 4s | dominant state; Codex also runs exit probes |
| StopFailure / ApiError | failure | error | one-shot 5s | dominant state |
| Claude/Codex/Kimi PreCompact | PreCompact | sweeping | one-shot/held | later event; fallback 300s |
| current hook PostCompact | PostCompact | thinking; manual compact may idle | persistent | next event |
| Claude/Codex PermissionRequest | PermissionRequest | notification | locked/one-shot | unlock then dominant |
| Codex request_user_input | CodexUserInputRequest | notification + read-only card | request lifetime | response/unlock then dominant |
| all Notification | Notification | notification | one-shot 5s | dominant state |
| Claude/Codex/Kimi SubagentStart | SubagentStart | juggling; 1 child headphones, 2+ juggling | persistent while any child live | restore parent prior state after last child |
| Claude/Codex/Kimi SubagentStop | SubagentStop | decrement tracker | terminal child event | juggling until last child, then prior/dominant |
| Claude WorktreeCreate | WorktreeCreate | carrying | one-shot 3s | dominant state |
| Gemini BeforeAgent | UserPromptSubmit equivalent | thinking | persistent | next event |
| Gemini BeforeTool/AfterTool | tool equivalents | working/thinking | persistent | next event |
| Gemini AfterAgent | Stop equivalent without happy | idle | persistent | next event |
| Gemini PreCompress | PreCompact-like signal | preserves current state | non-visual | unchanged |
| Pi turn/tool lifecycle | normalized prompt/tool/stop/failure | same canonical states | per mapped event | same canonical return |

Important drift: the prose state-mapping table associates `PostCompact` with attention, but current `hooks/clawd-hook.js` maps it to thinking and explicitly rejects treating compaction as completion; source wins. Agent adapters are not perfectly symmetric: Gemini PreCompress preserves state and AfterAgent idles, so parity must normalize per adapter, not merely string-match event names.

