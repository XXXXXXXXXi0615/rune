# AUTH-A0 — Invite-only onboarding contract

Status: **architecture contract only**. No backend, route, store, or UI change is authorized by this document. The frozen Moon Gate and Guest Lounge remain as implemented until a later phase explicitly reopens them.

## Current architecture (audited 2026-09-24)

| Concern | Current owner and behavior |
| --- | --- |
| Invitation validation | `src/features/auth/runeLogin.ts` exports `RUNE_INVITATION_CODE` and `isValidInvitationCode`. `src/pages/AuthGate.tsx` calls it on first-run submission. The comparison trims and uppercases input against one source-code constant. |
| Authenticated/unlocked state | `src/store/useAppStore.ts` owns `auth`, `establishRuneAccess`, `unlockAuth`, `lockAuth`, and `resetAuth`; `src/App.tsx` gates routes with `auth.authEnabled && (!auth.passwordHash || !auth.isUnlocked)`. This is a local device unlock, not a server-authenticated account. |
| First-login state | `auth.onboardingComplete` in `useAppStore`, normalized by `src/store/storage.ts`; `AuthGate` uses `!auth.onboardingComplete` to choose first-run invitation versus returning Access String. |
| Guest Lounge | `src/components/auth/GuestLounge.tsx`, mounted inside `AuthGate` on `/login`, owns transient open/status/input/messages. It has no independent route or auth store. |
| Guest transport | `AuthGate` selects a configured provider with `resolveChatProvider`; `src/features/auth/guestConversationAdapter.ts` resolves request credentials and calls `sendChatMessage` in `src/ai/client.ts`. The adapter supplies only guest messages and a restricted instruction, removes tools/telemetry, and sets `persistUsage: false`. Without an available provider the Lounge shows an unavailable state. |
| Persistence/session | Zustand `persist` in `useAppStore` writes `lunartide_data` via `STORAGE_KEY`; `storage.ts` normalizes auth on hydration. It retains `username`, `passwordHash`, `accessString`, and `onboardingComplete`, but persists `isUnlocked: false`. Unlock actions write `sessionStorage` keys `lunartide_session` and `lunartide_auth_unlocked` (legacy fallback); normalization restores unlock only with a password hash and a session flag. Guest messages are component memory only and clear on reload/unmount. |

Current invitation classification: **hardcoded in production client source**. The invitation code is not locally generated, not locally persisted as an invitation record, not test-only, and not backend-backed. Tests exercise the production constant; they do not own it. No invitation ID, issuer, expiry, use counter, revocation, or role exists. The locally generated 20-character **Access String** is a separate returning-device credential; it is not an invitation. Its raw value is currently stored in the persisted auth object as well as its SHA-256 `passwordHash`. That local design must not be represented as a multi-user security boundary.

### Current route and state flow

```text
App route gate: missing passwordHash or not unlocked → /login
  ├─ !auth.onboardingComplete → Moon Gate first-run invitation form
  │    ├─ invalid local comparison → invitation_invalid; stay on form
  │    └─ valid local comparison → generate local Access String (draft)
  │         → user chooses Enter Rune → hash Access String locally
  │         → establishRuneAccess (persist local auth + session unlock)
  │         → navigate /
  └─ auth.onboardingComplete → returning Access String form
       ├─ local hash mismatch → returning_invalid
       └─ local hash match → unlockAuth (session unlock) → navigate /

Guest Lounge: /login trigger → available configured provider → transient guest exchange;
unavailable provider → unavailable/error state, with no conversation send.
```

There is no server account, server session, atomic redemption, or verified multi-user role in this flow. `authEnabled === false` is an existing local route-gate bypass and cannot be trusted as a future server authorization decision.

## Future architecture and ownership

The backend is the sole authority for invitations, account identity, session validity, roles, and redemption. The frontend owns form presentation, transient raw-code input, pending/error/success states, and navigation based on the authenticated server response. Client-side checks may help with input shape, but may never mark an invitation valid, consume it, create an account, or grant access. Protected APIs must independently verify the session and permissions on every request; a client route guard is only presentation.

### Invitation record (server-owned)

| Field | Contract |
| --- | --- |
| `id` | Opaque stable server ID. |
| `codeHash` | Server-only verifier of a high-entropy random raw code; never returned in list/detail responses. Hash or keyed digest design must resist offline guessing. |
| `createdBy` | Server-verified OWNER/ADMIN account ID; immutable audit attribution. |
| `createdAt` | Server timestamp. |
| `expiresAt` | Server timestamp; required or explicitly unlimited by policy. Never trust a client clock. |
| `maxUses` | Positive integer limit. |
| `usedCount` | Nonnegative server counter; `0 <= usedCount <= maxUses`. |
| `status` | `active | expired | exhausted | revoked`. |
| `role?` | Optional allowlisted role to grant on redemption; only authorized admins can set it. It must not permit privilege escalation beyond issuer policy. |
| `adminNote?` | Optional admin-only note, never shown on Moon Gate or Guest Lounge. |

`expired` means server time reached `expiresAt`; `exhausted` means `usedCount >= maxUses`; `revoked` is an explicit irreversible admin action. Only `active` is redeemable. Status transitions are resolved by the server; stale frontend status is informational. Server responses for the Invitation Center may include record metadata and usage but never `codeHash` or an already issued raw code. Creation returns the raw code **once** for copying; it cannot be recovered later from the hash.

### Redemption and session semantics

1. Client submits a raw **邀請碼** over an authenticated transport channel (TLS) to the server redemption endpoint. The raw code stays in form memory and request body; it is not a persistent user credential.
2. Server applies normalization only if the issued-code format specifies it, verifies the hash, rate limits attempts, checks expiry/revocation/use limit, and checks any account binding and role policy.
3. In one database transaction, server locks or conditionally updates the invitation, increments `usedCount` exactly once, and creates or activates the account plus a server session. Competing final-use requests cannot both succeed. Failure rolls back all effects; failed attempts consume zero uses.
4. Server returns the account/session result and a first-login/onboarding flag derived from that account. The client routes to the future first-login flow or normal app flow from this response. Subsequent logins use a separately defined account credential/session mechanism, never the invitation code.
5. Session renewal, logout, expiry, and revocation are server enforced. Any client auth projection is hydrated from a server session check; local `isUnlocked`, `onboardingComplete`, and `authEnabled` cannot confer server access.

The endpoint must define an idempotency strategy for retries after a lost success response (for example, an idempotency key scoped to the redemption attempt/account), without allowing a second account or second use. An invalid, expired, exhausted, or revoked code must not create or activate an account or session. Public errors should avoid revealing whether a guessed code exists; admin status inspection can be specific.

### Trust boundaries and data migration

- **Invitation creation/list/revocation:** server OWNER/ADMIN authorization on every endpoint. Hiding buttons is insufficient. `createdBy` comes from the authenticated session, never the request body.
- **Moon Gate:** unauthenticated invitation redemption, Guest Lounge entry, and optional request-access entry only. Request access is a separate moderated workflow; it grants no invitation or session by itself.
- **Guest Lounge:** guest conversation only while a dedicated guest transport is available. It never exposes invitation generation, Invitation Center, admin controls, account data, or authenticated context. A future guest transport must be server mediated or otherwise protect provider credentials; client-configured provider availability is today's local behavior, not a multi-user permission model.
- **Local persistence:** preserve existing `lunartide_data` and legacy device credentials until an explicit, tested migration. Never silently convert the hardcoded code or local `passwordHash`/`accessString` into a server identity. Account linking/import requires an authenticated, user-visible decision and a deterministic ownership/conflict policy. Do not overwrite another user's local data, and do not delete recoverable data during the switch.
- **Cutover:** implement and test server invitation/session authority first; then integrate a thin frontend projection with the existing route owner. Remove acceptance of the client constant only when server redemption is live. Do not leave parallel acceptance paths or a second auth store. Validate legacy returning users, refresh/logout, failed/offline redemption, and local data recovery before changing the frozen Moon Gate.

## Future surfaces and UI states

| Surface | States and permissions |
| --- | --- |
| Moon Gate | Empty/entry; submitting; accepted and routing to first-login or normal-login destination; invalid/unavailable response; network retry. Provides Guest Lounge entry and optional request-access entry. It does not generate invitations. |
| Guest Lounge | Closed; open with transport available; replying; transport unavailable; request error. Send is enabled only when guest transport is available. No admin or invitation controls. |
| Invitation Center | OWNER/ADMIN only: create invitation, choose expiry and max uses, copy the newly issued code, revoke, inspect usage/status. Include loading, empty, create pending/success/failure, copy success/failure, revoke pending/success/failure, and stale/reload states. Non-admins cannot fetch its data. |

User-facing term: **邀請碼**. Do not label invitation tokens **密鑰**, **API Key**, or **Secret Key**. The Access String is a distinct legacy local credential and must not be renamed into an invitation code.

## Security invariants and AUTH-A1 gate

1. Server authority for invitation validity, consumption, role, account, and session is mandatory before multi-user onboarding ships.
2. Raw invitation codes are never logged, placed in URLs, analytics, local/session storage, or persisted as user credentials. Hashes and admin notes are never sent to unauthenticated clients.
3. Redemption is atomic and bounded by expiry, revocation, and `maxUses`; concurrent requests cannot exceed the limit.
4. OWNER/ADMIN checks are server-side for every Invitation Center operation; guest and unauthenticated callers cannot create, list, or revoke invitations.
5. Guest transport is availability-gated and isolated from authenticated context, tools, and private data.
6. Existing local user data remains recoverable through a separately approved migration. A future server session never derives its authority from the current local unlock flags.

AUTH-A0 stops here. AUTH-A1 may close Moon Gate and Guest Lounge presentation/IA under its explicit phase scope, while preserving the current local auth and guest transport semantics. Server redemption, Invitation Center, and request-access/account onboarding require separately approved AUTH-B1/B2/B3 work and migration acceptance before multi-user release.
