import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const BUILTIN_RUNE_CURSOR_PACK_ID = 'builtin:rune-default';
export const RUNE_CURSOR_STORAGE_KEY = 'lunartide-rune-cursor-v1';

export interface CursorFrame {
  assetId: string;
  mimeType: 'image/png';
  hotspotX: number;
  hotspotY: number;
}

export interface CursorPack {
  id: string;
  name: string;
  default: CursorFrame;
  pointer?: CursorFrame;
  wait?: CursorFrame;
  installedAt: number;
}

interface RuneCursorState {
  installedPacks: Record<string, CursorPack>;
  activePackId: string;
  installPack: (pack: CursorPack) => void;
  removePack: (packId: string) => void;
  setActivePack: (packId: string) => boolean;
  resetToBundledCursor: () => void;
}

const validHotspot = (value: number) => Number.isInteger(value) && value >= 0;
const validFrame = (frame: CursorFrame | undefined): frame is CursorFrame => Boolean(
  frame
  && frame.assetId.trim()
  && frame.mimeType === 'image/png'
  && validHotspot(frame.hotspotX)
  && validHotspot(frame.hotspotY),
);

export function isValidCursorPack(pack: CursorPack): boolean {
  return Boolean(
    pack.id
    && pack.id !== BUILTIN_RUNE_CURSOR_PACK_ID
    && pack.name.trim()
    && validFrame(pack.default)
    && (!pack.pointer || validFrame(pack.pointer))
    && (!pack.wait || validFrame(pack.wait)),
  );
}

export const useRuneCursorStore = create<RuneCursorState>()(
  persist(
    (set, get) => ({
      installedPacks: {},
      activePackId: BUILTIN_RUNE_CURSOR_PACK_ID,
      installPack: (pack) => {
        if (!isValidCursorPack(pack)) throw new Error('Invalid Rune cursor pack');
        set((state) => ({ installedPacks: { ...state.installedPacks, [pack.id]: pack } }));
      },
      removePack: (packId) => set((state) => {
        if (!state.installedPacks[packId]) return state;
        const installedPacks = { ...state.installedPacks };
        delete installedPacks[packId];
        return {
          installedPacks,
          activePackId: state.activePackId === packId ? BUILTIN_RUNE_CURSOR_PACK_ID : state.activePackId,
        };
      }),
      setActivePack: (packId) => {
        if (packId === BUILTIN_RUNE_CURSOR_PACK_ID) {
          get().resetToBundledCursor();
          return true;
        }
        if (!get().installedPacks[packId]) return false;
        set({ activePackId: packId });
        return true;
      },
      resetToBundledCursor: () => set({ activePackId: BUILTIN_RUNE_CURSOR_PACK_ID }),
    }),
    {
      name: RUNE_CURSOR_STORAGE_KEY,
      version: 1,
      partialize: ({ installedPacks, activePackId }) => ({ installedPacks, activePackId }),
    },
  ),
);

if (import.meta.env.DEV && typeof window !== 'undefined') {
  const runtime = window as typeof window & { __runeCursorStore?: typeof useRuneCursorStore };
  runtime.__runeCursorStore ??= useRuneCursorStore;
}

export function selectResolvedCursorPack(state: Pick<RuneCursorState, 'activePackId' | 'installedPacks'>): CursorPack | null {
  if (state.activePackId === BUILTIN_RUNE_CURSOR_PACK_ID) return null;
  const pack = state.installedPacks[state.activePackId];
  return pack && isValidCursorPack(pack) ? pack : null;
}
