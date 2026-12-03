# TIDECOUNT Editor — Feature Freeze

- **Status**: FROZEN
- **Effective**: 2026-08-01
- **Scope**: CountdownEditorSheet + subcomponents

## Frozen Components

| File | Component |
|------|-----------|
| `src/components/countdown/CountdownEditorSheet.tsx` | CountdownEditorSheet |
| `src/components/countdown/LunartideDatePickerPopover.tsx` | LunartideDatePickerPopover |
| `src/components/countdown/LunartideTimePickerPopover.tsx` | LunartideTimePickerPopover |
| `src/components/countdown/CountdownEditor.css` | All `.cde-*` and `.cde-popover-*` styles |
| `e2e/countdown-custom-picker.spec.ts` | Acceptance suite |
| `e2e/countdown-picker.spec.ts` | Interaction suite |

## Prohibited Changes (without reopen gate)

The following categories of change are **blocked** unless a reopen condition is met:

- Layout adjustments (grid, flex, positioning)
- Spacing changes (padding, margin, gap)
- Typography changes (font-size, font-weight, line-height, font-family)
- Color changes (accent, surface, text tokens)
- Border-radius adjustments
- Box-shadow adjustments
- Button size or padding changes
- Control arrangement / ordering
- Icon choice or sizing
- Adding or removing controls
- Any visual "polish", "cleanup", or "refinement"

## Reopen Conditions

The freeze **may** be lifted **only** when one of the following is demonstrated:

1. **Reproducible functional bug** — must include STR + expected vs actual
2. **Data loss** — events, store, or localStorage corruption
3. **Safari / iPhone / iPad device anomaly** — must include device + OS version + screenshot
4. **Accessibility regression** — WCAG 2.1 AA violation
5. **Security issue** — XSS, injection, or data exposure
6. **Browser / dependency breaking change** — must cite version + changelog
7. **Explicitly approved new Phase** — written approval referencing this document

## Release Baseline

| Gate | Result |
|------|--------|
| Chrome Playwright (custom-picker) | 14/14 passed |
| WebKit Playwright (custom-picker) | 14/14 passed |
| Playwright picker interaction suite | 13/13 Chrome passed |
| Vitest | 626 passed, 0 failed |
| TypeScript (`tsc -b`) | 0 errors |
| Build (`npm run build`) | 0 errors |
| `console.error` | 0 |
| `pageerror` | 0 |

## Unified Test Command

```bash
npm run test:tidecount-editor
```

Runs both picker Playwright suites.

## Related

- Ideas backlog: `docs/backlog/tidecount-editor-ideas.md`
- Parent rule index: `AGENTS.md` § Frozen Features
