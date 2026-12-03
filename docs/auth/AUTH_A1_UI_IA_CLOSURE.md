# AUTH-A1 — Moon Gate and Guest Lounge presentation contract

AUTH-A1 changes presentation and information architecture only. The server-owned design remains in `INVITATION_ONBOARDING_CONTRACT.md`.

## Current entry

- First run: Rune identity and existing artwork → `邀請碼` input → Continue → `或` → `進入待客廳`. The existing local validator still decides whether to show the generated Access String. The generated Access String and its returning-login path are retained for current users; neither is a server invitation or registration.
- Returning device: existing Access String unlock stays in place. Guest Lounge remains the secondary unauthenticated path.
- Invitation presentation states on the Gate root: `idle`, `focused`, `invalid`, `accepted`, `submitting`. Local validation moves directly from focus/idle to invalid or accepted; no artificial network delay is introduced. `submitting` reflects the existing local Access String establishment step after Enter Rune, and that step retains its duplicate-submit guard.
- The error is announced in the existing reserved alert slot and linked to the input by `aria-describedby`. The code is not echoed in error copy.
- Guest Lounge with transport: reception article, temporary-conversation disclosure, then the canonical guest composer. Without transport or after a transport error: reception statement, short unavailable explanation, and a 44px `返回登入` action. The composer and redundant footer are absent. The reception article is display-only and never becomes a request message.

## Later extension points (documentation only)

- **AUTH-B1 — server invitation redemption:** replace the `isValidInvitationCode` call at `AuthGate.handleInvitationSubmit` only after the server redemption/session contract and migration are implemented. The current constant remains authoritative for this local phase. Do not treat the current `accepted` presentation state as server acceptance.
- **AUTH-B2 — OWNER/ADMIN Invitation Center:** add a separately authorized admin surface and server-enforced role checks. No creation, listing, or revocation control belongs on Moon Gate or Guest Lounge.
- **AUTH-B3 — request access and account onboarding:** define server request state, moderation, account binding, and data migration before adding a request-access entry. This phase has no inactive CTA or persistence placeholder.

The guest transport and request builder remain `guestConversationAdapter.ts` → canonical `sendChatMessage`; auth state remains in `useAppStore`. No new guest transcript, store, invitation record, or route is introduced.
