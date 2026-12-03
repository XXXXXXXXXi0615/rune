import type { ReactNode } from 'react';
import { useUsageTracker } from '@/hooks/useUsageTracker';
import { UsageControlPanel } from '@/components/usage/UsageControlPanel';
import { UsageLockGate } from '@/components/usage/UsageLockGate';

/**
 * Usage surface host.
 *
 * Daily Status chrome cleanup: the Time Lock settings entry was retired. The
 * Usage presentation no longer renders a TIME LOCK block, a 每日上限 / 剩餘
 * summary or a 設定時間鎖 CTA, so there is no modal entry to open. The
 * underlying `useUsageStore.lockSettings` owner, its persistence and the
 * enforcement gate are untouched — only the presentation entry is gone.
 *
 * `themeSlot` is passed straight through to the Daily Status capsule so the
 * appearance toggle lives inside capsule ② instead of a detached header group.
 */
export function UsageHost({ showControl = true, showPairIdentity = false, themeSlot, focusSlot }: { showControl?: boolean; showPairIdentity?: boolean; themeSlot?: ReactNode; focusSlot?: ReactNode }) {
  // Activate usage tracking
  useUsageTracker();

  return (
    <>
      <UsageControlPanel showTrigger={showControl} showPairIdentity={showPairIdentity} themeSlot={themeSlot} focusSlot={focusSlot} />
      <UsageLockGate />
    </>
  );
}
