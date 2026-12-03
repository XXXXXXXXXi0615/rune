import { create } from 'zustand';
import { rememberRecentPage, type RecentPageId, type RecentPageRecord } from '@/features/navigation/recentPages';

interface RuneUtilityState {
  open: boolean;
  switcherOpen: boolean;
  recentPages: RecentPageRecord[];
  visitOrder: number;
  openLauncher: () => void;
  closeLauncher: () => void;
  toggleLauncher: () => void;
  openSwitcher: () => void;
  closeSwitcher: () => void;
  rememberPage: (id: RecentPageId) => void;
  dismissPage: (id: RecentPageId) => void;
  resetSession: () => void;
}

// Document-lifetime UI metadata only. No persistence or business content.
export const useRuneUtilityStore = create<RuneUtilityState>((set) => ({
  open: false, switcherOpen: false, recentPages: [], visitOrder: 0,
  openLauncher: () => set({ open: true, switcherOpen: false }),
  closeLauncher: () => set({ open: false }),
  toggleLauncher: () => set(state => ({ open: !state.open, switcherOpen: false })),
  openSwitcher: () => set({ open: false, switcherOpen: true }),
  closeSwitcher: () => set({ switcherOpen: false }),
  rememberPage: id => set(state => {
    const recentPages = rememberRecentPage(state.recentPages, id, state.visitOrder + 1, Date.now());
    return recentPages === state.recentPages ? state : { recentPages, visitOrder: state.visitOrder + 1 };
  }),
  dismissPage: id => set(state => ({ recentPages: state.recentPages.filter(r => r.routeIdentity !== id) })),
  resetSession: () => set({ open: false, switcherOpen: false, recentPages: [], visitOrder: 0 }),
}));
