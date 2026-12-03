# Private Garden Product Contract

**Status: DRAFT — Owner review required**  
**Product identity placeholder: Noctivelle**  
**Character: Rune**

## Purpose

Rune is a private interactive space with one actual user at present. Product decisions should optimize for that real operating context instead of assuming a public social network, a multi-tenant SaaS dashboard, or an anonymous mass audience.

The private-garden model prioritizes personal continuity, visual immersion, character interaction, and interfaces that can learn from an explicitly configured local context. It may remove repetitive beginner-facing explanation when the owner already understands the ritual or control.

## Product principles

1. Personal continuity comes before generic onboarding. Stable rituals, remembered presentation preferences, and recognizable character behavior are preferred over repeated tutorials.
2. Immersion is functional. Wallpaper, Moon Glass, typography, motion, sound, and Rune's voice should form one coherent private environment without obscuring controls or state.
3. Character interaction is opt-in presentation, not a hidden authority. Rune may be direct, opinionated, or challenging inside the agreed mode, but cannot claim permissions, observations, or knowledge the product does not possess.
4. Single-user does not mean consequence-free engineering. Destructive actions still require proportionate confirmation. Inputs, migrations, persistence, exports, recovery paths, and backups still require validation.
5. Accessibility remains part of the private contract. Keyboard operation, focus visibility, reduced motion, reduced transparency, readable contrast, accessible names, and touch targets are not optional polish.
6. Canonical data owners remain explicit. A more personal interface does not authorize presentation components to invent records, bypass repositories, or create shadow persistence.

## Security boundary

Local entry verification and data encryption are different guarantees.

- A local PIN, challenge, or gate can reduce accidental access through the normal interface.
- It does not, by itself, encrypt localStorage, IndexedDB, files, backups, browser profiles, or operating-system snapshots.
- Encryption claims require a documented key owner, protected key lifecycle, encrypted-at-rest scope, migration plan, backup and recovery behavior, and verification against direct storage inspection.
- Product copy must describe the implemented guarantee precisely and must not imply stronger protection.

## Monitoring boundary

Rune must not imply unauthorized background monitoring. The character may respond to data the user deliberately submits or to capabilities that are visibly enabled and technically verified. It must not claim to see unrelated applications, private behavior, health state, device activity, or hidden logs without an explicit, revocable permission and a truthful product capability.

## Review gate

This document is a draft. It becomes an active product contract only after owner review. Any future feature that changes storage, monitoring, encryption, multi-user assumptions, or external communication requires a separate engineering and privacy review.
