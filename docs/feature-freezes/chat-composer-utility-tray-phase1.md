# Chat Composer Utility Tray Phase 1 Freeze

Status: **FROZEN**  
Frozen on: **2026-09-20**

## Canonical ownership

- `src/components/chat/ChatInput.tsx`
  - Composer layout and input behavior
  - Utility Tray
  - Voice secondary panel
  - Utility-layer dismissal and focus return
- `src/pages/ChatPage.tsx`
  - Existing image and sticker entry flows
- `src/components/chat/AttachmentSheet.tsx`
  - Existing direct-entry attachment behavior
- `src/styles/chat.css`
  - Utility Tray and composer presentation

## Frozen product contract

The bottom composer contains, in order:

`[ utility trigger ] [ text input ] [ send ]`

The Utility Tray contains exactly:

- 圖片
- 貼圖
- 語音

The Voice secondary panel contains exactly:

- 真實錄音
- 文字演繹

Only one utility layer may be open at a time. Toggle, outside click, Escape, and
focus return remain owned by `ChatInput.tsx`.

## Standalone Git checkpoint — DEFERRED

Status: **DEFERRED** (2026-09-20). The Phase 1 product contract above is unchanged and stays
FROZEN. This section records the checkpoint decision only.

A standalone Git checkpoint for Phase 1 cannot be safely created:

- shared owners were modified by subsequent composer phases (`ChatInput.tsx`, `ChatPage.tsx`,
  `ChatWorkspace.tsx`, `chat.css` now carry the Call Entry Relocation Phase 1 tray/call extension
  and earlier composer workstreams in the same files and hunks);
- clean Phase 1 isolation is no longer provable (the Validation baseline below records the
  Phase 1-time checks; it is not a stageable hunk set);
- the Phase 1 behavioral contract remains FROZEN;
- Phase 1 source will be captured by a later consolidated Composer checkpoint.

Do not stage or commit Phase 1 as an isolated change. The consolidated boundary decision lives in
`docs/reports/chat-composer-consolidation-audit.md`.

## Freeze boundary

Reopening requires an explicit reason and a separately authorized phase. Without that
reopen, do not:

- restore the exposed `+` control;
- restore a permanent right-side microphone;
- create a second utility tray;
- create another attachment owner;
- change the message schema;
- change transport;
- change provider or credential ownership;
- change Guest Lounge;
- add composer persistence; or
- add more Utility Tray items.

## Validation baseline

- Focused Chromium/WebKit: **6/6 passed**
- Composer, attachment, local-send, and Rune perch regression: **62/62 passed**
- Fake microphone runtime: **3/3 passed**
- Responsive: **360 / 390 / 430 / 1440 passed**
- Themes: **light / dark passed**
- TypeScript: **passed**
- Production build: **passed**
- Scoped ESLint: **passed**
- Scoped diff check: **passed**
- Frozen boundary hashes: **9/9 passed**

## Evidence

- Report: `docs/reports/chat-composer-utility-tray-phase1.md`
- Focused acceptance: `e2e/chat-composer-utility-tray-phase1.spec.ts`
- Responsive screenshots: `docs/reports/evidence/chat-composer-utility-tray-phase1/`

This freeze records the accepted three-item Utility Tray. Later work that adds another
entry or relocates another feature into the tray is outside this checkpoint and must not
be included in the Phase 1 commit.
