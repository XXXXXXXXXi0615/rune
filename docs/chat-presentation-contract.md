# Chat Current Presentation Contract

Status: Rune Chat Theme Phase 1.0A current regression baseline.

## Canonical canvas and responsive geometry

- Chat renders inside the application-owned canvas: `#app` is `width: 100%` with a canonical `max-width: 430px`, even when the browser viewport is 1440px wide.
- Chat Background is a fullscreen surface inside that canvas. `.cbg-modal` owns the full canvas width and `100dvh`; `.cbg-modal__body` owns the scrollable content column and is capped at 640px.
- At 390px and 430px, Chat Background remains fullscreen and overflow-safe. The former 88%-height sheet and 640px desktop-dialog width are retired expectations.
- Chat Theme Studio uses its desktop split preview/control layout at browser widths of 768px and above. Below 768px it uses the single-column mobile layout with a sticky live preview.

## Presentation ownership

- `useChatBackgroundStore` owns uploaded Chat backgrounds, global/conversation scope, fallback priority, and persistence under `lunartide_chat_bg_v2`.
- `ChatBackgroundLayer` is rendered only inside `.cw-message-canvas`; it does not own or filter the message list.
- `useChatThemeStore` independently owns Chat Theme values, saved themes, active theme, recent copied colors, and Rune Default under `lunartide-chat-theme-v1`.
- Rune Stash remains the canonical source library. Chat Theme copies values only; it stores no live reference to a Stash item, so later Stash deletion cannot invalidate an active or saved theme.
- The Theme Studio live preview uses the production `MessageBubble` component. Preview messages are local fixtures and never write Message or Conversation records.
- A theme background in `current` mode delegates to the effective Chat Background. A `solid` theme background is owned by Chat Theme and does not mutate Chat Background state.

## Paired header contract

- Direct-chat identity is presented by visible title copy (`user × agent`) plus the Agent avatar/Quick Card entry.
- Within the canonical 430px Chat canvas, the user avatar and resonance control remain in the DOM for structural compatibility but are intentionally hidden; their former visibility assertions are retired.
- Empty direct conversations alone use the `新對話` title. Group conversations retain their group avatar stack and overflow count.

## Companion boundary

- Chat is a `VISIBLE` Companion page under `docs/companion-presentation-contract.md`.
- The blocking Theme Studio consumes the complete canonical canvas, leaving no legal relocation target. While it is open, it uses the existing transient critical-overlay suppression seam; closing restores the Pet at the same persisted position and does not force a jump-back.
- Rune Stash Quick Float remains event-driven through `data-pet-safe-region`. The resolver waits for actual legal geometry and ignores background controls while an `aria-modal` surface owns interaction.

## Current baseline

Run:

```bash
npm run test:chat-presentation
```

This command covers Chat Theme Phase 1, current Chat Background geometry and persistence, current paired-header identity presentation, Rune Stash integration, and Chat/Companion critical-surface behavior in Chromium and WebKit. Historical assertions for the retired 640px background dialog, paired user-avatar/resonance visibility, and fixed-delay Pet relocation are not current product gates.
