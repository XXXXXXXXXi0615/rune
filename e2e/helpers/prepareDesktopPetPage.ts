import type { Page } from '@playwright/test';

const CURRENT_VERSION = '2026.06.15';

export async function enableDesktopPet(
  page: Page,
  visibleRoutes: string[] = ['/'],
) {
  await page.addInitScript((routes) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');

    localStorage.setItem('lunartide-desktop-pet-v1', JSON.stringify({
      state: {
        enabled: true,
        visibilityMode: 'global',
        visibleRoutes: routes,
        reactionMode: 'automatic_then_restore',
        animationSpeed: 'normal',
      },
      version: 1,
    }));

    localStorage.setItem('lunartide-tidebound-pet', JSON.stringify({
      state: {
        selectedPetId: 'clawd',
        placementMode: 'desktop-only',
        desktopScale: 1,
        animationEnabled: true,
        enabled: true,
        dialogAvoidance: true,
        autoMovementPaused: false,
        contextSettings: { time: false, tidebound: false, music: false, chat: false, weather: false },
        controlMode: 'follow',
        manualEmotion: 'calm',
        manualAction: 'idle',
        roomPositions: {},
        roomPositionsByPet: {},
        desktopPositions: {},
        normalizedPositionsByPet: {},
        positionMigrationCount: 0,
        petPreferences: {},
        favoritePresentationIdsByPet: { clawd: [], jiyi: [] },
        recentPresentationIdsByPet: { clawd: [], jiyi: [] },
        scale: 1,
        interactionPreferences: {
          emotionMode: 'auto-interaction',
          aiControlEnabled: false,
          clickReactions: true,
          allowGrab: true,
          struggleIntensity: 'light',
          repeatTapReaction: true,
          haptics: true,
          reduceMotion: false,
          allowInteractionAwareness: false,
          allowSidebarOverlap: true,
        },
      },
      version: 6,
    }));
  }, visibleRoutes);
}

export async function suppressOverlays(page: Page) {
  await page.addInitScript((version) => {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    const todayStr = `${y}-${m}-${d}`;
    const now = Date.now();

    // — Daily Tide / Check-in Panel —
    const checkinRaw = localStorage.getItem('lunartide-check-in');
    if (checkinRaw) {
      try {
        const ck = JSON.parse(checkinRaw);
        if (ck && ck.state) {
          ck.state.dismissedTodayDate = todayStr;
          localStorage.setItem('lunartide-check-in', JSON.stringify(ck));
        }
      } catch { /* ignore parse error */ }
    } else {
      localStorage.setItem('lunartide-check-in', JSON.stringify({
        state: {
          records: [],
          corrections: [],
          settlements: [],
          policy: {
            mode: 'report',
            clockInDeadline: '10:00',
            clockOutDeadline: '23:59',
            graceMinutes: 30,
            makeupHours: 48,
            consequenceLevel: 'standard',
            requireReport: true,
          },
          milestoneRewards: [
            { day: 3, claimed: false, claimedAt: null, rewardType: 'stamp' },
            { day: 7, claimed: false, claimedAt: null, rewardType: 'stamp' },
            { day: 14, claimed: false, claimedAt: null, rewardType: 'asset' },
            { day: 30, claimed: false, claimedAt: null, rewardType: 'asset' },
            { day: 60, claimed: false, claimedAt: null, rewardType: 'explore' },
            { day: 100, claimed: false, claimedAt: null, rewardType: 'explore' },
          ],
          dismissedTodayDate: todayStr,
        },
        version: 1,
      }));
    }

    // — Release Notices —
    const noticesRaw = localStorage.getItem('lunartide-release-notices');
    if (noticesRaw) {
      try {
        const nr = JSON.parse(noticesRaw);
        if (nr && nr.state && Array.isArray(nr.state.notices)) {
          nr.state.notices = nr.state.notices.map((n: any) => ({
            ...n,
            readAt: n.readAt || now,
            dismissedUntil: n.dismissedUntil || (now + 86400000),
          }));
          localStorage.setItem('lunartide-release-notices', JSON.stringify(nr));
        }
      } catch { /* ignore parse error */ }
    }

    // — Update Center —
    localStorage.setItem('lunartide_update_seen_version_v1', version);

    // — Focus Settlement —
    try {
      const focusRaw = localStorage.getItem('focus_settlement');
      if (focusRaw) {
        const fs = JSON.parse(focusRaw);
        if (fs && !fs.dismissedAt) {
          fs.dismissedAt = new Date().toISOString();
          localStorage.setItem('focus_settlement', JSON.stringify(fs));
        }
      }
    } catch { /* ignore parse error */ }
  }, CURRENT_VERSION);
}

/**
 * Full preparation for desktop pet E2E tests:
 *  1. Suppress all overlays (check-in, release notices, update center, focus)
 *  2. Enable the desktop pet with given visible routes
 *  3. Set auth to unlocked
 *  4. Seed lunartide_data for a clean test baseline
 */
export async function prepareDesktopPetPage(
  page: Page,
  visibleRoutes: string[] = ['/'],
) {
  await suppressOverlays(page);
  await enableDesktopPet(page, visibleRoutes);

  await page.addInitScript(() => {
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify({
        state: {
          auth: { authEnabled: false },
          memoryEntries: [],
          activityLogs: [],
          subscriptions: [],
          agentTools: [],
          chatContacts: [],
          providers: [],
          conversations: [],
          messages: [],
          activeConversationId: null,
          aiPrompting: { worldBookEntries: [] },
          checkInData: {
            lastCheckIn: new Date().toISOString().split('T')[0],
            streak: 1,
            monthlyDays: [],
          },
        },
        version: 0,
      }));
    }
    localStorage.removeItem('lunartide_module_preferences_v2');
  });
}
