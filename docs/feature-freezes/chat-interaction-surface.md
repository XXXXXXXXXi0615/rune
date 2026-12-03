# Chat Interaction Surface Freeze

Status: **FROZEN**<br>
Effective phase: **Consolidated Freeze — Composer Utility Tray Phase 1 + Message Action Bar Phase 1 + Call Entry Relocation Phase 1**<br>
Frozen on: **2026-09-18**<br>
Canonical surface: `/chat/:conversationId` composer, message actions, and conversation header

## Frozen ownership

- Composer layout, Utility Tray, Voice submenu, Call submenu, dismissal, focus return:
  `src/components/chat/ChatInput.tsx`
- Message action bar presentation (`MessageActionPopover`), call handler wiring, and image/sticker
  flow selection: `src/pages/ChatPage.tsx`
- Conversation header composition: `src/pages/Chat/ChatWorkspace.tsx`
- Presentation stylesheet: `src/styles/chat.css`
- Message gestures remain owned by the existing `MessageBubble` context-menu / long-press callbacks.
- Message, image, sticker, and voice persistence remain owned by the existing application stores
  and handlers. No message schema, route, provider, credential, transport, or call-runtime owner
  changed in these three phases.
- `src/pages/ChatPage.tsx` is the legitimate modification owner of this interaction surface. It
  is not part of the protected boundary below; its request path must continue to build configs
  through the canonical credential-aware resolver (`resolveProviderRequestConfig`).

## Accepted composer contract

- The bottom composer is a single row: `[utility trigger] [input] [send]`.
- The utility trigger opens an upward Utility Tray containing only 圖片, 貼圖, 語音, 通話.
- 語音 opens the second-level Voice panel with 真實錄音 and 文字演繹.
- 通話 opens the second-level Call panel with 語音通話 and 視訊通話.
- Single-open-layer: Utility Tray, Voice panel, Call panel, and the Attachment panel are mutually
  exclusive; opening one closes the previous one.
- Outside pointer interaction closes the active layer without moving focus. Escape closes the
  active layer and returns focus to the utility trigger.
- Image and sticker tray actions enter the existing attachment implementations directly.
- The exposed plus button and the permanent trailing microphone are retired. Send remains the
  trailing primary action. Text input, Enter/IME behavior, local persistence, image messages,
  sticker messages, recording, and scripted voice ownership are unchanged.

## Accepted message action contract

- Desktop right-click and mobile long-press open one horizontal action bar anchored to the
  selected bubble.
- Desktop primary actions: 回覆, 複製, 釘選, 待辦, 記憶庫, 更多.
- Narrow-viewport primary actions: 回覆, 複製, 釘選, 待辦, 更多; 記憶庫 moves into 更多.
- 刪除 exists only under 更多 and keeps the existing delete dialog confirmation semantics.
- The bar is overlay-only: it prefers the space above the bubble, flips below when required,
  clamps to the viewport, and remains above the composer. Opening, closing, or operating it does
  not reflow the message list.
- Outside click and Escape close the bar; Escape returns focus to the selected message row.
  Arrow Left / Right, Home, End, and Enter support keyboard operation.

## Accepted header contract

- The conversation header contains Back, a single conversation avatar, the conversation title/status,
  and 更多.
- Direct conversation title is the **counterpart only**, resolved by
  `resolveDirectChatCounterpartTitle` (`src/features/chat/headerIdentity.ts`):
  counterpart.displayName → counterpart.id → character/persona name. The local user identity never
  appears in the direct title.
- Group conversations keep the existing conversation/group title owner; the direct-chat rule does not
  apply to them.
- The title stays single-line with ellipsis; the secondary status line keeps its existing content
  (including 尚未連結模型) and neither shortens nor changes the header height.
- There is no permanent call button in the header. Call entry lives in the Composer Utility Tray.

## Call ownership (frozen chain)

```text
ChatInput (call panel, presentation only)
→ ChatPage.handleStartCall(kind)
→ useChatCallStore.initiateOutgoingCall(...)
→ ChatCallHost / GlobalChatCallHost
→ existing voice/video call runtime
```

Do not copy or re-implement the call runtime inside the Composer. `ChatInput` presents the
panel and invokes the `onStartCall` prop only; the chain above stays the single call owner.
`safe area`, permission flow, session store, and transport remain owned by the call runtime.

## Coexistence boundaries (do not modify from this surface)

These fingerprints were verified during the consolidated freeze and must be identical before and
after any approved reopen of this surface. Baselines originate from
`docs/reports/rune-guest-lounge-phase1.2-freeze-checkpoint-audit.md`,
`docs/reports/evidence/rune-guest-lounge-phase1.2/protected-source-hashes.json`, and the
pre-change audit recorded in `docs/reports/chat-call-entry-relocation-phase1.md`.

| Boundary | File | SHA-256 |
| --- | --- | --- |
| Provider runtime | `src/ai/providerRuntime.ts` | `3ddd919905cfdae8baa89f569376a7393affd0c6c499450d815d6ad0b5228197` |
| Provider runtime | `src/ai/providerAdapter.ts` | `7762fe9a92354980658c26aa8ed2dcace4734880292918b8797287257d8afdbe` |
| Provider runtime | `src/ai/requestAdapter.ts` | `a9aceaab39e6ec781dbdc9e2e0c58bd4f2c24d721f04cd62e4f9052aa81f880c` |
| Credential runtime | `src/ai/credentialStore.ts` | `e36f8f6eda1061b112c6474112f904811ed11d8e1922c975f15b988459756f8c` |
| Credential runtime | `src/ai/credentialMigration.ts` | `e1b9e01cba54c385abd1c2a51c20703405ef16ded7059f20c5acb2f2926f83ae` |
| Transport seam | `src/ai/client.ts` | `733d8e645eb37d725ba40229b3e73359ee4080989502cb2e1b950eadc40c06ae` |
| Call runtime | `src/store/useChatCallStore.ts` | `ab43cc401786e860050227b093d6d21a328709e7e44fe1a54ad4009745cd8eb2` |
| Call runtime | `src/components/chat/call/ChatCallHost.tsx` | `a4e42c23b421d6c4909ee72edef57ecc1ed417f49f7c0a188467ba8e85de6001` |
| Call runtime | `src/components/chat/call/GlobalChatCallHost.tsx` | `6a02522265e4548c5dac8ea8eca8fa02c6401211b06a527caa47ae92f3498bf3` |
| Call runtime | `src/components/chat/call/ActiveCallView.tsx` | `7993264aeda4ce8af86b0769a5f04c4e5cdc5c220d58f04e05263c2cfe62ee77` |
| Call runtime | `src/types/call.ts` | `a34d7d8017aad9238baefe69c6883b70d65428ebf9330f4bac3d7e6248c101f3` |
| Guest Lounge | `src/components/auth/GuestLounge.tsx` | `75674b16deefd29bb3e9753657f9a812c84f276fc1b06b2f5e62a79505eb8313` |
| Guest Lounge | `src/components/auth/GuestLounge.css` | `165b81a2895e1407b7a979704ba60f66f47b3f9ba4e036a05eae39a35cf505c9` |
| Guest Lounge | `src/features/auth/guestConversationAdapter.ts` | `490c4c4141f34ab8677ef0721facb82725f35432fa27dc77e9958e8d19f0153f` |
| Login Gate | `src/pages/AuthGate.tsx` | `5d484a77fc68cc2d5945ed0eecd0154d846788098ed0806e194cc966f08e4832` |
| Login Gate | `src/pages/rune-login-gate.css` | `13023c60dcdede480f6050a1b84e3d945a94264317ba455790d21c325df8af41` |
| Login Gate | `src/components/branding/runeBrandAssets.ts` | `0fae36d1038d85e2760c145d868e25ddc3e7e1856da5ebc927afa802bd4fc4bb` |
| DiaryPanel | `src/components/memory/DiaryPanel.tsx` | `7152448a88d29428021d7f382072a5b3645fd5d733f1ea81d2779a4ecfd8cebb` |
| Recovery artifact | `docs/recovery/pre-loss/chatpage-full.diff` | `13e132de01b79b199ba2f22afa71cafe7e69d95d11f0b818214df261089a379f` |
| Recovery artifact | `docs/recovery/pre-loss/diary.diff` | `809124df3d6a8ac4a77cfc76fae0d61ea687e27cf7afab775a6463afbf26e90e` |

## Validation baseline

- Three-phase acceptance, Chromium + WebKit: **42/42 passed**
  (utility tray 3 + action bar 7 + call entry 11 scenarios per engine).
- Consolidated regression group, Chromium + WebKit: all tests pass on the current source.
  Parallel run: 147 passed / 8 failed / 3 skipped, every failure timing-sensitive and re-verified
  serially (action-menu Chromium 7/7; WebKit group 45 passed + 3 documented skips + 0 failed).
  Full serial run: 154 passed / 1 failed / 3 skipped, the single failure an intermittent
  `chat-composer-cleanup` WebKit geometry case that passed 3/3 on repeat. Full details in
  `docs/reports/chat-interaction-surface-freeze-checkpoint-audit.md`.
- Responsive matrix 360 / 390 / 430 / 1440, light and dark: covered by the call-entry acceptance
  matrix and the action-bar acceptance tests; no horizontal overflow, no composer reflow, no
  action-bar overflow, no call-panel overflow, no companion pointer interception, no header reflow.
- TypeScript: pass. Production build: pass. `git diff --check`: pass.
- Runtime errors in acceptance runs: console.error 0, pageerror 0.
- Evidence: `docs/reports/evidence/chat-composer-utility-tray-phase1/`,
  `docs/reports/evidence/chat-message-action-bar-phase1/`,
  `docs/reports/evidence/chat-call-entry-relocation-phase1/`.

Run before and after any approved reopen:

```bash
npx playwright test e2e/chat-composer-utility-tray-phase1.spec.ts e2e/chat-message-action-bar-phase1.spec.ts e2e/chat-call-entry-relocation-phase1.spec.ts --project=chromium --project=webkit
npx playwright test e2e/chat-header-identity-simplification-phase1.spec.ts --project=chromium --project=webkit
npx playwright test e2e/chat-composer-attachment-final.spec.ts e2e/chat-composer-cleanup.spec.ts e2e/chat-local-send.spec.ts e2e/chat-perch-rune.spec.ts e2e/chat-action-menu-visual-closure.spec.ts e2e/chat-paired-header.spec.ts e2e/chat-call-phase2b.spec.ts e2e/chat-bubble-skin-phase1a.spec.ts --project=chromium --project=webkit
npm run typecheck && npm run build
git diff --check
```

## Phase amendment — Chat Header Identity Simplification Phase 1

Effective: **2026-09-18**. This amendment was authorized as an explicitly approved phase that names
this surface (reopen condition 5) and changes the header contract only.

- Direct Chat Header title is now the counterpart only, resolved by
  `resolveDirectChatCounterpartTitle` (`src/features/chat/headerIdentity.ts`):
  counterpart.displayName → counterpart.id → character/persona name. The local user identity is no
  longer part of any direct title path.
- `ChatWorkspace.tsx` remains the canonical presentation owner; `ChatPage.tsx`'s title memo uses the
  same resolver with a `characters` subscription, so both paths agree.
- Group conversations keep their existing title owner; the conversation-details dialog keeps its
  participant summary (it is not part of the header title).
- The header presentation contract (Back, avatar, single-line ellipsized title, status, More) and
  the 64–76px header height are unchanged.
- Acceptance: `e2e/chat-header-identity-simplification-phase1.spec.ts` 12/12 across Chromium and
  WebKit (A short name / B long-name ellipsis / C unconfigured / D configured / E group regression /
  F light+dark and 360/390/430/1440 matrices, zero local-identity occurrences in the title).
- Unit: `src/features/chat/headerIdentity.test.ts` (precedence and no self-identity composition).
- Evidence: `docs/reports/evidence/chat-header-identity-simplification-phase1/`.
- Report: `docs/reports/chat-header-identity-simplification-phase1.md`.

## Reopen conditions

Reopen only when one of the following is demonstrated:

1. A reproducible functional defect in the frozen composer, message action, or header contract
   (STR + expected vs actual).
2. A supported viewport/browser regression (viewport + browser + screenshot).
3. An accessibility regression (WCAG 2.1 AA violation).
4. A security issue in the call entry chain or the credential-aware request path.
5. An explicitly approved new phase that names this surface.

Unrelated Chat work (moments, themes, gacha, transport, provider, credential, or call-runtime
changes) is not a reopen condition, and this freeze does not authorize additional visual polish.
